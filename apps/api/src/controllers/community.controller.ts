import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { Community, Post } from '../models';

const AUTHOR_PUBLIC_FIELDS = 'name avatarUrl readinessIndex goal targetDomains streak followers following';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const createCommunity = async (req: Request, res: Response) => {
  try {
    const creatorId = (req.user as any)?._id;
    const {
      name,
      description,
      category = 'General',
      tags = [],
      rules = [],
      accentColor = '#00D4FF',
    } = req.body;

    if (!name || !description) {
      return res.status(400).json({ message: 'Name and description are required' });
    }

    const trimmedName = String(name).trim();
    const existing = await Community.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
    });
    if (existing) {
      return res.status(400).json({ message: 'Community with this name already exists' });
    }

    const cleanTags = Array.isArray(tags)
      ? tags.map((t: string) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 5)
      : [];
    const cleanRules = Array.isArray(rules)
      ? rules.map((r: string) => String(r).trim()).filter(Boolean).slice(0, 8)
      : [];

    const community = new Community({
      name: trimmedName,
      description: String(description).trim(),
      category: category || 'General',
      tags: cleanTags,
      rules: cleanRules,
      accentColor: accentColor || '#00D4FF',
      creator: creatorId,
      members: [creatorId],
      lastActivityAt: new Date(),
    });

    await community.save();
    const populated = await Community.findById(community._id).populate('creator', 'name avatarUrl');
    return res.status(201).json(populated);
  } catch (error) {
    console.error('Error creating community:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const listCommunities = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { search, category, filter = 'all', sort = 'active' } = req.query as Record<
      string,
      string | undefined
    >;

    const query: Record<string, any> = {};

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: regex }, { description: regex }, { tags: regex }];
    }

    if (category && category !== 'All') {
      query.category = category;
    }

    if (filter === 'joined' && userId) {
      query.members = userId;
    }

    let list = await Community.find(query)
      .sort(sort === 'newest' ? { createdAt: -1 } : { lastActivityAt: -1, createdAt: -1 })
      .populate('creator', 'name avatarUrl');

    if (sort === 'members') {
      list = list.sort((a, b) => (b.members?.length || 0) - (a.members?.length || 0));
    }

    return res.status(200).json(list);
  } catch (error) {
    console.error('Error listing communities:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getCommunityDetails = async (req: Request, res: Response) => {
  try {
    const { communityId } = req.params;
    const community = await Community.findById(communityId)
      .populate('creator', 'name prepId avatarUrl readinessIndex')
      .populate('members', 'name prepId avatarUrl readinessIndex streak goal targetDomains');

    if (!community) {
      return res.status(404).json({ message: 'Community not found' });
    }

    return res.status(200).json(community);
  } catch (error) {
    console.error('Error fetching community details:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateCommunity = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { communityId } = req.params;
    const { description, category, tags, rules, accentColor } = req.body;

    const community = await Community.findById(communityId);
    if (!community) {
      return res.status(404).json({ message: 'Community not found' });
    }

    if (community.creator.toString() !== userId.toString()) {
      return res.status(403).json({ message: 'Only the community creator can edit settings' });
    }

    if (description !== undefined && String(description).trim()) {
      community.description = String(description).trim().slice(0, 500);
    }
    if (category !== undefined) {
      community.category = String(category);
    }
    if (Array.isArray(tags)) {
      community.tags = tags.map((t: string) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 5);
    }
    if (Array.isArray(rules)) {
      community.rules = rules.map((r: string) => String(r).trim()).filter(Boolean).slice(0, 8);
    }
    if (accentColor !== undefined) {
      community.accentColor = String(accentColor);
    }

    await community.save();
    const populated = await Community.findById(community._id)
      .populate('creator', 'name avatarUrl readinessIndex')
      .populate('members', 'name avatarUrl readinessIndex streak goal targetDomains');

    return res.status(200).json(populated);
  } catch (error) {
    console.error('Error updating community:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const toggleJoinCommunity = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { communityId } = req.params;

    const community = await Community.findById(communityId);
    if (!community) {
      return res.status(404).json({ message: 'Community not found' });
    }

    const userIdObj = new mongoose.Types.ObjectId(userId);
    const memberIndex = community.members.findIndex((id) => id.toString() === userId.toString());

    let isJoined = false;
    if (memberIndex > -1) {
      community.members.splice(memberIndex, 1);
    } else {
      community.members.push(userIdObj);
      isJoined = true;
    }

    await community.save();
    const populatedMembers = await Community.findById(community._id)
      .populate('members', 'name avatarUrl readinessIndex streak goal targetDomains')
      .select('members');

    return res.status(200).json({
      isJoined,
      members: populatedMembers?.members || community.members,
      membersCount: community.members.length,
    });
  } catch (error) {
    console.error('Error toggling join community:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getCommunityPosts = async (req: Request, res: Response) => {
  try {
    const { communityId } = req.params;
    const { sort = 'latest', tab = 'all', q } = req.query as Record<string, string | undefined>;

    const filter: Record<string, any> = { community: communityId };

    if (tab === 'media') {
      filter.$or = [
        { postType: { $in: ['media', 'code'] } },
        { 'attachments.0': { $exists: true } },
        { 'codeSnippet.code': { $exists: true, $ne: '' } },
      ];
    }

    if (q && q.trim()) {
      const regex = new RegExp(escapeRegex(q.trim()), 'i');
      const searchCond = [{ content: regex }, { hashtags: regex }, { 'codeSnippet.title': regex }];
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchCond }];
        delete filter.$or;
      } else {
        filter.$or = searchCond;
      }
    }

    let posts = await Post.find(filter)
      .sort({ isPinned: -1, createdAt: -1 })
      .populate('author', AUTHOR_PUBLIC_FIELDS)
      .populate({
        path: 'quotedPost',
        populate: { path: 'author', select: AUTHOR_PUBLIC_FIELDS },
      })
      .limit(100);

    if (sort === 'top') {
      posts = posts.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        const scoreA = (a.likes?.length || 0) * 2 + (a.reposts?.length || 0) * 3 + (a.commentsCount || 0) * 2;
        const scoreB = (b.likes?.length || 0) * 2 + (b.reposts?.length || 0) * 3 + (b.commentsCount || 0) * 2;
        return scoreB - scoreA || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    }

    return res.status(200).json(posts);
  } catch (error) {
    console.error('Error fetching community posts:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const createCommunityPost = async (req: Request, res: Response) => {
  try {
    const authorId = (req.user as any)?._id;
    const { communityId } = req.params;
    const {
      content,
      attachments = [],
      poll,
      codeSnippet,
      category,
      quotedPostId,
    } = req.body;

    if (!content || !String(content).trim()) {
      return res.status(400).json({ message: 'Content is required' });
    }

    const community = await Community.findById(communityId);
    if (!community) {
      return res.status(404).json({ message: 'Community not found' });
    }

    const isMember = community.members.some((id) => id.toString() === authorId.toString());
    if (!isMember) {
      return res.status(403).json({ message: 'You must join this community to post' });
    }

    const postData: Record<string, any> = {
      author: authorId,
      content: String(content).trim(),
      attachments: Array.isArray(attachments) ? attachments.slice(0, 4) : [],
      community: communityId,
      category: category || community.category || 'General',
      postType: 'text',
    };

    if (quotedPostId && mongoose.Types.ObjectId.isValid(quotedPostId)) {
      postData.quotedPost = quotedPostId;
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

    await Community.findByIdAndUpdate(communityId, {
      $inc: { postsCount: 1 },
      lastActivityAt: new Date(),
    });

    const populatedPost = await Post.findById(post._id)
      .populate('author', AUTHOR_PUBLIC_FIELDS)
      .populate({
        path: 'quotedPost',
        populate: { path: 'author', select: AUTHOR_PUBLIC_FIELDS },
      });

    return res.status(201).json(populatedPost);
  } catch (error) {
    console.error('Error creating community post:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
