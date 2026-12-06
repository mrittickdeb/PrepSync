import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Video, Comment, User } from '../models';
import { notifyUser } from '../lib/notify';

const AUTHOR_VIDEO_FIELDS = 'name prepId avatarUrl readinessIndex streak followers';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeChapters(chapters: any): { timeSeconds: number; label: string }[] {
  if (!Array.isArray(chapters)) return [];
  return chapters
    .map((ch) => ({
      timeSeconds: Math.max(0, Math.floor(Number(ch?.timeSeconds) || 0)),
      label: String(ch?.label || '').trim().slice(0, 80),
    }))
    .filter((ch) => ch.label.length > 0)
    .sort((a, b) => a.timeSeconds - b.timeSeconds)
    .slice(0, 20);
}

async function toggleReaction(
  videoId: string,
  userId: string,
  field: 'likes' | 'dislikes',
  oppositeField: 'likes' | 'dislikes',
) {
  const userIdObj = new mongoose.Types.ObjectId(userId);
  let video = await Video.findOneAndUpdate(
    { _id: videoId, [field]: userIdObj },
    { $pull: { [field]: userIdObj } },
    { new: true },
  );

  let active = false;
  if (!video) {
    video = await Video.findByIdAndUpdate(
      videoId,
      {
        $addToSet: { [field]: userIdObj },
        $pull: { [oppositeField]: userIdObj },
      },
      { new: true },
    );
    active = true;
  }

  return video ? { video, active } : null;
}

export const createVideo = async (req: Request, res: Response) => {
  try {
    const authorId = (req.user as any)?._id;
    const {
      title,
      description = '',
      url,
      thumbnailUrl = '',
      duration = '00:00',
      tags = [],
      category = 'General',
      chapters = [],
    } = req.body;

    if (!title || !url) {
      return res.status(400).json({ message: 'Title and video URL are required' });
    }

    const cleanTags = Array.isArray(tags)
      ? tags.map((t: string) => String(t).trim()).filter(Boolean).slice(0, 8)
      : [];

    const video = new Video({
      title: String(title).trim(),
      description: String(description).trim(),
      url,
      thumbnailUrl: thumbnailUrl || '',
      duration,
      author: authorId,
      tags: cleanTags,
      category: category || (cleanTags[0] || 'General'),
      chapters: sanitizeChapters(chapters),
    });

    await video.save();
    const populatedVideo = await Video.findById(video._id).populate('author', AUTHOR_VIDEO_FIELDS);
    return res.status(201).json(populatedVideo);
  } catch (error) {
    console.error('Error creating video:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const listVideos = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const {
      search,
      tag,
      category,
      sort = 'latest',
      tab = 'all',
    } = req.query as Record<string, string | undefined>;

    const query: Record<string, any> = {};

    if (tab === 'subscriptions' && userId) {
      const currentUser = await User.findById(userId).select('following');
      query.author = { $in: currentUser?.following || [] };
    } else if (tab === 'saved' && userId) {
      query.savedBy = userId;
    } else if (tab === 'mine' && userId) {
      query.author = userId;
    }

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      const matchingUsers = await User.find({ name: regex }).select('_id').limit(20);
      const authorIds = matchingUsers.map((u) => u._id);
      const searchConds: any[] = [{ title: regex }, { description: regex }, { tags: regex }];
      if (authorIds.length > 0) {
        searchConds.push({ author: { $in: authorIds } });
      }
      if (query.author) {
        query.$and = [{ author: query.author }, { $or: searchConds }];
        delete query.author;
      } else {
        query.$or = searchConds;
      }
    }

    if (tag && tag !== 'All') {
      query.tags = tag;
    }

    if (category && category !== 'All') {
      query.$and = [
        ...(query.$and || []),
        { $or: [{ category }, { tags: category }] },
      ];
    }

    let videos = await Video.find(query)
      .sort(sort === 'popular' ? { views: -1, createdAt: -1 } : { createdAt: -1 })
      .populate('author', AUTHOR_VIDEO_FIELDS)
      .limit(100);

    if (sort === 'trending') {
      videos = videos.sort((a, b) => {
        const scoreA = (a.likes?.length || 0) * 3 + (a.views || 0) + (a.commentsCount || 0) * 2;
        const scoreB = (b.likes?.length || 0) * 3 + (b.views || 0) + (b.commentsCount || 0) * 2;
        return scoreB - scoreA || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    return res.status(200).json(videos);
  } catch (error) {
    console.error('Error listing videos:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getVideo = async (req: Request, res: Response) => {
  try {
    const { videoId } = req.params;
    const video = await Video.findByIdAndUpdate(
      videoId,
      { $inc: { views: 1 } },
      { new: true },
    ).populate('author', AUTHOR_VIDEO_FIELDS);

    if (!video) {
      return res.status(404).json({ message: 'Video not found' });
    }

    return res.status(200).json(video);
  } catch (error) {
    console.error('Error fetching video:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateVideo = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { videoId } = req.params;
    const { title, description, category, tags, chapters } = req.body;

    const video = await Video.findById(videoId);
    if (!video) return res.status(404).json({ message: 'Video not found' });
    if (video.author.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'You can only edit your own videos' });
    }

    if (title !== undefined && String(title).trim()) {
      video.title = String(title).trim().slice(0, 100);
    }
    if (description !== undefined) {
      video.description = String(description).trim().slice(0, 2000);
    }
    if (category !== undefined) {
      video.category = String(category);
    }
    if (Array.isArray(tags)) {
      video.tags = tags.map((t: string) => String(t).trim()).filter(Boolean).slice(0, 8);
    }
    if (chapters !== undefined) {
      video.chapters = sanitizeChapters(chapters);
    }

    await video.save();
    const populated = await Video.findById(video._id).populate('author', AUTHOR_VIDEO_FIELDS);
    return res.status(200).json(populated);
  } catch (error) {
    console.error('Error updating video:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteVideo = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { videoId } = req.params;

    const video = await Video.findById(videoId);
    if (!video) return res.status(404).json({ message: 'Video not found' });
    if (video.author.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'You can only delete your own videos' });
    }

    await Comment.deleteMany({ video: videoId });
    await Video.findByIdAndDelete(videoId);
    return res.status(200).json({ message: 'Video deleted' });
  } catch (error) {
    console.error('Error deleting video:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleLikeVideo = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const result = await toggleReaction(req.params.videoId, userId, 'likes', 'dislikes');
    if (!result) return res.status(404).json({ message: 'Video not found' });

    return res.status(200).json({
      likes: result.video.likes,
      dislikes: result.video.dislikes,
      likesCount: result.video.likes.length,
      dislikesCount: result.video.dislikes.length,
      isLiked: result.active,
    });
  } catch (error) {
    console.error('Error toggling video like:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleDislikeVideo = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const result = await toggleReaction(req.params.videoId, userId, 'dislikes', 'likes');
    if (!result) return res.status(404).json({ message: 'Video not found' });

    return res.status(200).json({
      likes: result.video.likes,
      dislikes: result.video.dislikes,
      likesCount: result.video.likes.length,
      dislikesCount: result.video.dislikes.length,
      isDisliked: result.active,
    });
  } catch (error) {
    console.error('Error toggling dislike:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleSaveVideo = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { videoId } = req.params;
    const userIdObj = new mongoose.Types.ObjectId(userId);

    let video = await Video.findOneAndUpdate(
      { _id: videoId, savedBy: userIdObj },
      { $pull: { savedBy: userIdObj } },
      { new: true },
    );

    let isSaved = false;
    if (!video) {
      video = await Video.findByIdAndUpdate(
        videoId,
        { $addToSet: { savedBy: userIdObj } },
        { new: true },
      );
      isSaved = true;
    }

    if (!video) return res.status(404).json({ message: 'Video not found' });

    return res.status(200).json({
      savedBy: video.savedBy,
      isSaved,
    });
  } catch (error) {
    console.error('Error saving video:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getUserVideos = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const videos = await Video.find({ author: userId })
      .sort({ createdAt: -1 })
      .populate('author', AUTHOR_VIDEO_FIELDS);
    return res.status(200).json(videos);
  } catch (error) {
    console.error('Error fetching user videos:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getRecommendedVideos = async (req: Request, res: Response) => {
  try {
    const { videoId } = req.params;
    const video = await Video.findById(videoId);

    let recommendations: any[] = [];
    if (video && (video.tags.length > 0 || video.category)) {
      const matchOr: any[] = [];
      if (video.tags.length > 0) matchOr.push({ tags: { $in: video.tags } });
      if (video.category) matchOr.push({ category: video.category });
      recommendations = await Video.find({
        _id: { $ne: videoId },
        $or: matchOr,
      })
        .sort({ views: -1 })
        .limit(8)
        .populate('author', AUTHOR_VIDEO_FIELDS);
    }

    if (recommendations.length < 6) {
      const excludeIds = [videoId, ...recommendations.map((v) => v._id)];
      const filler = await Video.find({ _id: { $nin: excludeIds } })
        .sort({ views: -1, createdAt: -1 })
        .limit(8 - recommendations.length)
        .populate('author', AUTHOR_VIDEO_FIELDS);
      recommendations = [...recommendations, ...filler];
    }

    return res.status(200).json(recommendations);
  } catch (error) {
    console.error('Error fetching recommendations:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const subscribeToChannel = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { channelUserId } = req.params;

    if (userId.toString() === channelUserId.toString()) {
      return res.status(400).json({ message: 'You cannot subscribe to yourself' });
    }

    const currentUser = await User.findById(userId);
    const channelUser = await User.findById(channelUserId);

    if (!currentUser || !channelUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    const targetObjId = new mongoose.Types.ObjectId(channelUserId);
    const currentObjId = new mongoose.Types.ObjectId(userId);

    const followingIndex = currentUser.following.findIndex((id) => id.toString() === channelUserId.toString());

    let isSubscribed = false;
    if (followingIndex > -1) {
      currentUser.following.splice(followingIndex, 1);
      const fi = channelUser.followers.findIndex((id) => id.toString() === userId.toString());
      if (fi > -1) channelUser.followers.splice(fi, 1);
    } else {
      currentUser.following.push(targetObjId);
      channelUser.followers.push(currentObjId);
      isSubscribed = true;
    }

    await currentUser.save();
    await channelUser.save();

    if (isSubscribed) {
      await notifyUser({
        userId: channelUser._id.toString(),
        actorId: userId.toString(),
        type: 'info',
        title: `${currentUser.name} subscribed to your channel`,
        body: 'They will see your new walkthroughs in Subscriptions.',
        link: '/community/watch',
      });
    }

    return res.status(200).json({
      isSubscribed,
      subscriberCount: channelUser.followers.length,
    });
  } catch (error) {
    console.error('Error subscribing:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getVideoComments = async (req: Request, res: Response) => {
  try {
    const { videoId } = req.params;
    const comments = await Comment.find({ video: videoId })
      .sort({ createdAt: -1 })
      .populate('author', 'name avatarUrl readinessIndex streak');
    return res.status(200).json(comments);
  } catch (error) {
    console.error('Error fetching video comments:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const addVideoComment = async (req: Request, res: Response) => {
  try {
    const authorId = (req.user as any)?._id;
    const { videoId } = req.params;
    const { content, parentCommentId } = req.body;

    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Comment content is required' });
    }

    const comment = new Comment({
      video: videoId,
      author: authorId,
      content: String(content).trim(),
      parentComment: parentCommentId && mongoose.Types.ObjectId.isValid(parentCommentId) ? parentCommentId : undefined,
    });

    await comment.save();
    const updatedVideo = await Video.findByIdAndUpdate(videoId, { $inc: { commentsCount: 1 } });

    if (updatedVideo) {
      const actorName = (req.user as any)?.name || 'Someone';
      await notifyUser({
        userId: updatedVideo.author.toString(),
        actorId: authorId.toString(),
        type: 'reply',
        title: `${actorName} commented on "${updatedVideo.title}"`,
        body: String(content).trim(),
        link: `/community/watch/${videoId}`,
      });
    }

    const populatedComment = await Comment.findById(comment._id).populate(
      'author',
      'name avatarUrl readinessIndex streak',
    );
    return res.status(201).json(populatedComment);
  } catch (error) {
    console.error('Error adding video comment:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
