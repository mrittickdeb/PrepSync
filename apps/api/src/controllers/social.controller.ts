import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { User, Post, Comment, Video, Community } from '../models';
import { notifyUser } from '../lib/notify';

const AUTHOR_PUBLIC_FIELDS = 'name prepId avatarUrl bio githubUrl linkedinUrl readinessIndex goal targetDomains streak followers following';
const COMMENT_AUTHOR_FIELDS = 'name prepId avatarUrl readinessIndex streak';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function populatePostQuery(query: mongoose.Query<any, any>) {
  return query
    .populate('author', AUTHOR_PUBLIC_FIELDS)
    .populate({
      path: 'quotedPost',
      populate: { path: 'author', select: AUTHOR_PUBLIC_FIELDS },
    });
}

async function toggleUserArrayField(
  postId: string,
  userId: string,
  field: 'likes' | 'bookmarks' | 'reposts',
): Promise<{ post: any; added: boolean } | null> {
  const userIdObj = new mongoose.Types.ObjectId(userId);

  let post = await Post.findOneAndUpdate(
    { _id: postId, [field]: userIdObj },
    { $pull: { [field]: userIdObj } },
    { new: true },
  );

  if (post) {
    return { post, added: false };
  }

  post = await Post.findByIdAndUpdate(
    postId,
    { $addToSet: { [field]: userIdObj } },
    { new: true },
  );

  return post ? { post, added: true } : null;
}

function computeEngagementScore(post: any): number {
  const ageHours = Math.max(0, (Date.now() - new Date(post.createdAt).getTime()) / (1000 * 60 * 60));
  const engagement =
    (post.likes?.length || 0) * 2 +
    (post.reposts?.length || 0) * 3 +
    (post.commentsCount || 0) * 2 +
    (post.codeSnippet?.code ? 1.5 : 0) +
    1;
  return engagement / Math.pow(ageHours + 2, 1.15);
}

// ─── Create Post (supports text, media, poll, code snippet, quote repost) ───
export const createPost = async (req: Request, res: Response) => {
  try {
    const authorId = (req.user as any)?._id;
    const {
      content,
      attachments = [],
      postType = 'text',
      poll,
      codeSnippet,
      category = 'General',
      quotedPostId,
    } = req.body;

    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Post content is required' });
    }

    const postData: Record<string, any> = {
      author: authorId,
      content: String(content).trim(),
      attachments: Array.isArray(attachments) ? attachments.slice(0, 4) : [],
      category: category || 'General',
      postType,
    };

    if (quotedPostId && mongoose.Types.ObjectId.isValid(quotedPostId)) {
      const targetPost = await Post.findById(quotedPostId);
      if (!targetPost) {
        return res.status(404).json({ message: 'Quoted post not found' });
      }
      postData.quotedPost = targetPost._id;
      await Post.findByIdAndUpdate(targetPost._id, { $addToSet: { reposts: new mongoose.Types.ObjectId(authorId) } });
    }

    if (poll && Array.isArray(poll.options) && poll.options.length >= 2) {
      postData.postType = 'poll';
      postData.poll = {
        options: poll.options.slice(0, 4).map((opt: string) => ({ text: String(opt).trim(), votes: [] })),
        expiresAt: poll.expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000),
      };
    } else if (codeSnippet && codeSnippet.code && String(codeSnippet.code).trim()) {
      postData.postType = 'code';
      postData.codeSnippet = {
        language: String(codeSnippet.language || 'typescript').slice(0, 30),
        code: String(codeSnippet.code).slice(0, 4000),
        title: codeSnippet.title ? String(codeSnippet.title).trim().slice(0, 120) : undefined,
      };
    } else if (postData.attachments.length > 0) {
      postData.postType = 'media';
    }

    const post = new Post(postData);
    await post.save();
    const populatedPost = await populatePostQuery(Post.findById(post._id));

    return res.status(201).json(populatedPost);
  } catch (error) {
    console.error('Error creating post:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Get Feed (For You / Following / Bookmarks / Top, with search & category filters) ───
export const getFeed = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const {
      tab = 'foryou',
      category,
      q,
      page = '1',
      limit = '20',
      paginated,
    } = req.query as Record<string, string | undefined>;

    const currentUser = await User.findById(userId);
    if (!currentUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    const pageNum = Math.max(1, parseInt(page || '1', 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit || '20', 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter: Record<string, any> = { community: { $exists: false } };

    if (tab === 'following') {
      filter.author = { $in: [...currentUser.following, currentUser._id] };
    } else if (tab === 'bookmarks') {
      filter.bookmarks = currentUser._id;
    }

    if (category && category !== 'All') {
      filter.category = category;
    }

    if (q && q.trim()) {
      const safe = escapeRegex(q.trim());
      const regex = new RegExp(safe, 'i');
      const matchingUsers = await User.find({ name: regex }).select('_id').limit(25);
      const matchingAuthorIds = matchingUsers.map((u) => u._id);

      const searchConditions: any[] = [
        { content: regex },
        { hashtags: regex },
        { 'codeSnippet.title': regex },
      ];
      if (matchingAuthorIds.length > 0) {
        searchConditions.push({ author: { $in: matchingAuthorIds } });
      }
      if (filter.author) {
        filter.$and = [{ author: filter.author }, { $or: searchConditions }];
        delete filter.author;
      } else {
        filter.$or = searchConditions;
      }
    }

    let posts: any[] = [];
    let hasMore = false;

    if (tab === 'foryou' && !q?.trim()) {
      // Rank recent window by engagement + recency
      const windowLimit = Math.max(120, skip + limitNum + 1);
      const candidates = await populatePostQuery(
        Post.find(filter).sort({ createdAt: -1 }).limit(windowLimit),
      );
      const ranked = candidates.sort((a: any, b: any) => computeEngagementScore(b) - computeEngagementScore(a));
      hasMore = ranked.length > skip + limitNum;
      posts = ranked.slice(skip, skip + limitNum);
    } else if (tab === 'top') {
      const candidates = await populatePostQuery(
        Post.find(filter).sort({ createdAt: -1 }).limit(150),
      );
      const ranked = candidates.sort((a: any, b: any) => {
        const scoreA = (a.likes?.length || 0) * 2 + (a.reposts?.length || 0) * 3 + (a.commentsCount || 0) * 2;
        const scoreB = (b.likes?.length || 0) * 2 + (b.reposts?.length || 0) * 3 + (b.commentsCount || 0) * 2;
        return scoreB - scoreA || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      hasMore = ranked.length > skip + limitNum;
      posts = ranked.slice(skip, skip + limitNum);
    } else {
      const results = await populatePostQuery(
        Post.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limitNum + 1),
      );
      hasMore = results.length > limitNum;
      posts = results.slice(0, limitNum);
    }

    const postIds = posts.map((p) => p._id);
    if (postIds.length > 0) {
      await Post.updateMany({ _id: { $in: postIds } }, { $inc: { impressions: 1 } });
    }

    if (paginated === 'true') {
      return res.status(200).json({ posts, hasMore, page: pageNum });
    }
    return res.status(200).json(posts);
  } catch (error) {
    console.error('Error fetching feed:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Get Single Post (for deep links ?post=id) ───
export const getPostById = async (req: Request, res: Response) => {
  try {
    const { postId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({ message: 'Invalid post ID' });
    }

    const post = await populatePostQuery(Post.findById(postId));
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    await Post.findByIdAndUpdate(postId, { $inc: { impressions: 1 } });
    return res.status(200).json(post);
  } catch (error) {
    console.error('Error fetching post:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Edit Post ───
export const updatePost = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { postId } = req.params;
    const { content, category } = req.body;

    const post = await Post.findById(postId);
    if (!post) return res.status(404).json({ message: 'Post not found' });
    if (post.author.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'You can only edit your own posts' });
    }

    if (content !== undefined) {
      if (!String(content).trim()) {
        return res.status(400).json({ message: 'Post content cannot be empty' });
      }
      post.content = String(content).trim();
      post.isEdited = true;
    }
    if (category !== undefined) {
      post.category = String(category);
    }

    await post.save();
    const populated = await populatePostQuery(Post.findById(post._id));
    return res.status(200).json(populated);
  } catch (error) {
    console.error('Error updating post:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Pin / Unpin Post ───
export const togglePinPost = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { postId } = req.params;

    const post = await Post.findById(postId);
    if (!post) return res.status(404).json({ message: 'Post not found' });

    let canPin = post.author.toString() === userId.toString();
    if (!canPin && post.community) {
      const comm = await Community.findById(post.community).select('creator');
      if (comm && comm.creator.toString() === userId.toString()) {
        canPin = true;
      }
    }
    if (!canPin) {
      return res.status(403).json({ message: 'You can only pin your own posts' });
    }

    const nextPinned = !post.isPinned;
    if (nextPinned) {
      if (post.community) {
        await Post.updateMany({ community: post.community, _id: { $ne: post._id } }, { isPinned: false });
      } else {
        await Post.updateMany({ author: userId, community: { $exists: false }, _id: { $ne: post._id } }, { isPinned: false });
      }
    }
    post.isPinned = nextPinned;
    await post.save();

    return res.status(200).json({ isPinned: post.isPinned });
  } catch (error) {
    console.error('Error pinning post:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Toggle Like / Bookmark / Repost ───
export const toggleLikePost = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const result = await toggleUserArrayField(req.params.postId, userId, 'likes');
    if (!result) return res.status(404).json({ message: 'Post not found' });

    if (result.added) {
      const actorName = (req.user as any)?.name || 'Someone';
      await notifyUser({
        userId: result.post.author.toString(),
        actorId: userId.toString(),
        type: 'info',
        title: `${actorName} liked your post`,
        body: result.post.content.slice(0, 100),
        link: `/community/feed?post=${result.post._id}`,
      });
    }

    return res.status(200).json({
      likes: result.post.likes,
      likesCount: result.post.likes.length,
      isLiked: result.added,
    });
  } catch (error) {
    console.error('Error toggling post like:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleBookmark = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const result = await toggleUserArrayField(req.params.postId, userId, 'bookmarks');
    if (!result) return res.status(404).json({ message: 'Post not found' });

    return res.status(200).json({
      bookmarks: result.post.bookmarks,
      isBookmarked: result.added,
    });
  } catch (error) {
    console.error('Error toggling bookmark:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleRepost = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const result = await toggleUserArrayField(req.params.postId, userId, 'reposts');
    if (!result) return res.status(404).json({ message: 'Post not found' });

    return res.status(200).json({
      reposts: result.post.reposts,
      repostsCount: result.post.reposts.length,
      isReposted: result.added,
    });
  } catch (error) {
    console.error('Error toggling repost:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Get Bookmarked Posts ───
export const getBookmarkedPosts = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const posts = await populatePostQuery(
      Post.find({ bookmarks: userId }).sort({ createdAt: -1 }),
    );
    return res.status(200).json(posts);
  } catch (error) {
    console.error('Error fetching bookmarks:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Delete Post ───
export const deletePost = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { postId } = req.params;

    const post = await Post.findById(postId);
    if (!post) return res.status(404).json({ message: 'Post not found' });
    if (post.author.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'You can only delete your own posts' });
    }

    await Comment.deleteMany({ post: postId });
    await Post.findByIdAndDelete(postId);
    if (post.community) {
      await Community.findByIdAndUpdate(post.community, { $inc: { postsCount: -1 } });
    }
    return res.status(200).json({ message: 'Post deleted' });
  } catch (error) {
    console.error('Error deleting post:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Get User Posts (profile view) ───
export const getUserPosts = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const posts = await populatePostQuery(
      Post.find({ author: userId, community: { $exists: false } }).sort({ isPinned: -1, createdAt: -1 }),
    );
    return res.status(200).json(posts);
  } catch (error) {
    console.error('Error fetching user posts:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Vote on Poll ───
export const votePoll = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { postId } = req.params;
    const { optionIndex } = req.body;

    const post = await Post.findById(postId);
    if (!post || !post.poll) {
      return res.status(404).json({ message: 'Poll not found' });
    }

    if (post.poll.expiresAt && new Date() > post.poll.expiresAt) {
      return res.status(400).json({ message: 'This poll has expired' });
    }

    if (optionIndex < 0 || optionIndex >= post.poll.options.length) {
      return res.status(400).json({ message: 'Invalid poll option' });
    }

    const userIdStr = userId.toString();
    const wasSelected = post.poll.options[optionIndex].votes.some(
      (v) => v.toString() === userIdStr,
    );

    // Clear any existing vote by this user (enables switching or clicking same option to unselect)
    post.poll.options.forEach((opt) => {
      opt.votes = opt.votes.filter((v) => v.toString() !== userIdStr);
    });

    if (!wasSelected) {
      post.poll.options[optionIndex].votes.push(new mongoose.Types.ObjectId(userId));
    }

    post.markModified('poll');
    await post.save();

    return res.status(200).json({ poll: post.poll });
  } catch (error) {
    console.error('Error voting on poll:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Trending Hashtags ───
export const getTrendingHashtags = async (_req: Request, res: Response) => {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const trending = await Post.aggregate([
      { $match: { createdAt: { $gte: sevenDaysAgo }, hashtags: { $exists: true, $ne: [] } } },
      { $unwind: '$hashtags' },
      { $group: { _id: '$hashtags', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    return res.status(200).json(trending);
  } catch (error) {
    console.error('Error fetching trending hashtags:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Posts by Hashtag ───
export const getPostsByHashtag = async (req: Request, res: Response) => {
  try {
    const { tag } = req.params;
    const posts = await populatePostQuery(
      Post.find({ hashtags: tag.toLowerCase(), community: { $exists: false } })
        .sort({ createdAt: -1 })
        .limit(50),
    );
    return res.status(200).json(posts);
  } catch (error) {
    console.error('Error fetching posts by hashtag:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Comments ───
export const getComments = async (req: Request, res: Response) => {
  try {
    const { postId } = req.params;
    const comments = await Comment.find({ post: postId })
      .sort({ createdAt: 1 })
      .populate('author', COMMENT_AUTHOR_FIELDS);
    return res.status(200).json(comments);
  } catch (error) {
    console.error('Error fetching comments:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const addComment = async (req: Request, res: Response) => {
  try {
    const authorId = (req.user as any)?._id;
    const { postId } = req.params;
    const { content, parentCommentId } = req.body;

    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Comment content is required' });
    }

    const comment = new Comment({
      post: postId,
      author: authorId,
      content: String(content).trim(),
      parentComment: parentCommentId && mongoose.Types.ObjectId.isValid(parentCommentId) ? parentCommentId : undefined,
    });

    await comment.save();
    const updatedPost = await Post.findByIdAndUpdate(postId, { $inc: { commentsCount: 1 } });

    const actorName = (req.user as any)?.name || 'Someone';
    if (parentCommentId && mongoose.Types.ObjectId.isValid(parentCommentId)) {
      const parent = await Comment.findById(parentCommentId).select('author');
      if (parent) {
        await notifyUser({
          userId: parent.author.toString(),
          actorId: authorId.toString(),
          type: 'reply',
          title: `${actorName} replied to your comment`,
          body: String(content).trim(),
          link: `/community/feed?post=${postId}`,
        });
      }
    } else if (updatedPost) {
      await notifyUser({
        userId: updatedPost.author.toString(),
        actorId: authorId.toString(),
        type: 'reply',
        title: `${actorName} replied to your post`,
        body: String(content).trim(),
        link: `/community/feed?post=${postId}`,
      });
    }

    const populatedComment = await Comment.findById(comment._id).populate('author', COMMENT_AUTHOR_FIELDS);
    return res.status(201).json(populatedComment);
  } catch (error) {
    console.error('Error adding comment:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleLikeComment = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { commentId } = req.params;
    const userIdObj = new mongoose.Types.ObjectId(userId);

    let comment = await Comment.findOneAndUpdate(
      { _id: commentId, likes: userIdObj },
      { $pull: { likes: userIdObj } },
      { new: true },
    );

    let isLiked = false;
    if (!comment) {
      comment = await Comment.findByIdAndUpdate(
        commentId,
        { $addToSet: { likes: userIdObj } },
        { new: true },
      );
      isLiked = true;
    }

    if (!comment) return res.status(404).json({ message: 'Comment not found' });

    return res.status(200).json({
      likes: comment.likes,
      likesCount: comment.likes.length,
      isLiked,
    });
  } catch (error) {
    console.error('Error liking comment:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteComment = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { commentId } = req.params;

    const comment = await Comment.findById(commentId);
    if (!comment) return res.status(404).json({ message: 'Comment not found' });
    if (comment.author.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'You can only delete your own replies' });
    }

    const childCount = await Comment.countDocuments({ parentComment: comment._id });
    await Comment.deleteMany({ $or: [{ _id: comment._id }, { parentComment: comment._id }] });

    if (comment.post) {
      await Post.findByIdAndUpdate(comment.post, { $inc: { commentsCount: -(1 + childCount) } });
    } else if (comment.video) {
      await Video.findByIdAndUpdate(comment.video, { $inc: { commentsCount: -(1 + childCount) } });
    }

    return res.status(200).json({ message: 'Reply deleted', deletedCount: 1 + childCount });
  } catch (error) {
    console.error('Error deleting comment:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Follow / Unfollow ───
export const toggleFollow = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { targetUserId } = req.body;

    if (userId.toString() === targetUserId.toString()) {
      return res.status(400).json({ message: 'You cannot follow yourself' });
    }

    const currentUser = await User.findById(userId);
    const targetUser = await User.findById(targetUserId);

    if (!currentUser || !targetUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    const targetUserObjId = new mongoose.Types.ObjectId(targetUserId);
    const currentUserObjId = new mongoose.Types.ObjectId(userId);

    const alreadyFollowing = currentUser.following.some(
      (id) => id.toString() === targetUserId.toString(),
    );

    let isFollowing = false;
    let updatedMe: any;
    let updatedTarget: any;

    if (alreadyFollowing) {
      [updatedMe, updatedTarget] = await Promise.all([
        User.findByIdAndUpdate(
          userId,
          { $pull: { following: targetUserObjId } },
          { new: true },
        ),
        User.findByIdAndUpdate(
          targetUserId,
          { $pull: { followers: currentUserObjId } },
          { new: true },
        ),
      ]);
    } else {
      [updatedMe, updatedTarget] = await Promise.all([
        User.findByIdAndUpdate(
          userId,
          { $addToSet: { following: targetUserObjId } },
          { new: true },
        ),
        User.findByIdAndUpdate(
          targetUserId,
          { $addToSet: { followers: currentUserObjId } },
          { new: true },
        ),
      ]);
      isFollowing = true;
    }

    if (isFollowing) {
      await notifyUser({
        userId: targetUser._id.toString(),
        actorId: userId.toString(),
        type: 'info',
        title: `${currentUser.name} followed you`,
        body: 'Check out their profile and posts in the Community Hub.',
        link: '/community/feed',
      });
    }

    const uniqueFollowingCount = new Set(
      (updatedMe?.following || []).map((id: any) => id.toString()),
    ).size;
    const uniqueFollowersCount = new Set(
      (updatedTarget?.followers || []).map((id: any) => id.toString()),
    ).size;

    return res.status(200).json({
      isFollowing,
      followingCount: uniqueFollowingCount,
      followersCount: uniqueFollowersCount,
    });
  } catch (error) {
    console.error('Error toggling follow:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Follow Suggestions ───
export const getFollowSuggestions = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const currentUser = await User.findById(userId);

    if (!currentUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    const excludedIds = [...currentUser.following, currentUser._id];

    const suggestions = await User.find({ _id: { $nin: excludedIds } })
      .sort({ 'readinessIndex.overall': -1, streak: -1 })
      .select(AUTHOR_PUBLIC_FIELDS)
      .limit(5);

    return res.status(200).json(suggestions);
  } catch (error) {
    console.error('Error getting follow suggestions:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ─── Peer Public Profile ───
export const getPeerProfile = async (req: Request, res: Response) => {
  try {
    const viewerId = (req.user as any)?._id?.toString();
    const { userId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const user = await User.findById(userId).select(AUTHOR_PUBLIC_FIELDS + ' createdAt');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [postsCount, videosCount] = await Promise.all([
      Post.countDocuments({ author: userId, community: { $exists: false } }),
      Video.countDocuments({ author: userId }),
    ]);

    const isFollowing = viewerId ? user.followers.some((id) => id.toString() === viewerId) : false;

    return res.status(200).json({
      _id: user._id,
      name: user.name,
      prepId: user.prepId,
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      githubUrl: user.githubUrl,
      linkedinUrl: user.linkedinUrl,
      goal: user.goal,
      targetDomains: user.targetDomains,
      streak: user.streak,
      readinessIndex: user.readinessIndex,
      followersCount: user.followers.length,
      followingCount: user.following.length,
      postsCount,
      videosCount,
      isFollowing,
      joinedAt: user.createdAt,
    });
  } catch (error) {
    console.error('Error fetching peer profile:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
