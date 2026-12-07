import { Request, Response, NextFunction } from 'express';
import { DMThread, DMMessage } from '../models/DM';
import { User, Notification } from '../models';
import { ApiError } from '../middleware/error';

// ===== GET /dms — List user's DM threads =====
export async function listThreads(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const threads = await DMThread.find({ participants: user._id })
      .sort({ lastMessageAt: -1 })
      .populate('participants', 'name prepId avatarUrl readinessIndex.overall')
      .lean();

    const result = threads.map((thread) => {
      const other = thread.participants.find(
        (p: any) => p._id.toString() !== user._id.toString(),
      );
      return {
        threadId: thread._id,
        partner: other
          ? {
              _id: (other as any)._id,
              name: (other as any).name,
              prepId: (other as any).prepId,
              avatarUrl: (other as any).avatarUrl,
            }
          : null,
        lastMessageAt: thread.lastMessageAt,
        lastMessagePreview: thread.lastMessagePreview,
      };
    });

    res.json({ threads: result });
  } catch (error) {
    next(error);
  }
}

// ===== POST /dms — Start a new DM thread =====
export async function createThread(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { recipientId, recipientPrepId, prepId } = req.body as {
      recipientId?: string;
      recipientPrepId?: string;
      prepId?: string;
    };

    const lookupTag = (recipientPrepId || prepId)?.trim().toLowerCase().replace(/^@+/, '');
    let recipient: any = null;

    if (recipientId) {
      recipient = await User.findById(recipientId);
    } else if (lookupTag) {
      recipient = await User.findOne({ prepId: lookupTag });
    } else {
      throw ApiError.badRequest('recipientId or recipientPrepId is required');
    }

    if (!recipient) throw ApiError.notFound('User not found with that ID');
    if (recipient._id.toString() === user._id.toString()) {
      throw ApiError.badRequest('You cannot start a DM with yourself');
    }
    if (!recipient.prepId) {
      await recipient.save();
    }

    // Check if thread already exists between these two users
    const existing = await DMThread.findOne({
      participants: { $all: [user._id, recipient._id] },
    });

    const partnerInfo = {
      _id: recipient._id,
      name: recipient.name,
      prepId: recipient.prepId,
      avatarUrl: recipient.avatarUrl,
    };

    if (existing) {
      res.json({ threadId: existing._id, existing: true, partner: partnerInfo });
      return;
    }

    const thread = await DMThread.create({
      participants: [user._id, recipient._id],
    });

    res.status(201).json({ threadId: thread._id, existing: false, partner: partnerInfo });
  } catch (error) {
    next(error);
  }
}

// ===== GET /dms/:threadId/messages — Paginated messages =====
export async function getMessages(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { threadId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);

    // Verify user is participant
    const thread = await DMThread.findById(threadId);
    if (!thread) throw ApiError.notFound('Thread not found');
    if (!thread.participants.some((p) => p.toString() === user._id.toString())) {
      throw ApiError.forbidden('You are not a participant of this conversation');
    }

    const [messages, total] = await Promise.all([
      DMMessage.find({ threadId })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('senderId', 'name prepId avatarUrl')
        .lean(),
      DMMessage.countDocuments({ threadId }),
    ]);

    // Mark messages as read
    await DMMessage.updateMany(
      { threadId, readBy: { $ne: user._id } },
      { $addToSet: { readBy: user._id } },
    );

    res.json({
      messages: messages.reverse(),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    next(error);
  }
}

// ===== POST /dms/:threadId/messages — Send a DM =====
export async function sendMessage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { threadId } = req.params;
    const { content, type = 'text', attachments, replyTo } = req.body as {
      content?: string;
      type?: 'text' | 'file' | 'voice';
      attachments?: {
        url: string;
        filename: string;
        filesize: number;
        type: 'image' | 'video' | 'audio' | 'document' | 'pdf' | 'voice';
        mimeType?: string;
        duration?: number;
      }[];
      replyTo?: {
        messageId: string;
        senderName: string;
        content: string;
      };
    };

    if (type === 'text' && (!content || !content.trim())) {
      throw ApiError.badRequest('Message content is required');
    }

    if ((type === 'file' || type === 'voice') && (!attachments || attachments.length === 0)) {
      throw ApiError.badRequest('Attachments are required for file/voice messages');
    }

    // Verify user is participant
    const thread = await DMThread.findById(threadId);
    if (!thread) throw ApiError.notFound('Thread not found');
    if (!thread.participants.some((p) => p.toString() === user._id.toString())) {
      throw ApiError.forbidden('You are not a participant of this conversation');
    }

    const message = await DMMessage.create({
      threadId,
      senderId: user._id,
      content: content?.trim(),
      type,
      attachments,
      readBy: [user._id],
      replyTo,
    });

    const firstAttType = attachments?.[0]?.type;
    const fallbackPreview =
      type === 'voice' || firstAttType === 'voice'
        ? '🎤 Voice message'
        : firstAttType === 'audio'
          ? '🎵 Audio'
          : firstAttType === 'video'
            ? '🎬 Video'
            : firstAttType === 'image'
              ? '📷 Photo'
              : '📎 File';

    // Update thread with last message info
    thread.lastMessageAt = new Date();
    thread.lastMessagePreview = content?.trim().slice(0, 80) || fallbackPreview;
    await thread.save();

    const populated = await message.populate('senderId', 'name prepId avatarUrl');

    try {
      const { getIO } = require('../socket/socketHandler');
      
      // Broadcast message to DM thread room
      getIO().to(`dm:${threadId}`).emit('dm:message', populated);

      // Create in-app notification for the recipient
      const recipientId = thread.participants.find((p) => p.toString() !== user._id.toString());
      if (recipientId) {
        const senderName = user.name || 'Someone';
        const dbNotification = await Notification.create({
          userId: recipientId,
          type: 'dm',
          title: `New message from ${senderName}`,
          body: content?.trim().slice(0, 80) || (type === 'file' ? '📎 File' : ''),
          link: `/dms/${threadId}`,
        });

        // Emit real-time notification to the recipient
        getIO().to(`user:${recipientId}`).emit('notification:new', dbNotification);
      }
    } catch (e) {
      // ignore socket emit error
    }

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
}

// ===== POST /dms/:threadId/messages/:msgId/react — Toggle emoji reaction =====
export async function toggleReaction(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { threadId, msgId } = req.params;
    const { emoji } = req.body as { emoji?: string };
    if (!emoji || !emoji.trim()) {
      throw ApiError.badRequest('Emoji is required');
    }

    const msg = await DMMessage.findOne({ _id: msgId, threadId });
    if (!msg) throw ApiError.notFound('Message not found');

    const reactions = msg.reactions || [];
    const uid = user._id.toString();
    const existingIdx = reactions.findIndex((r) => r.emoji === emoji);

    if (existingIdx >= 0) {
      const hasReacted = reactions[existingIdx].users.some((u) => u.toString() === uid);
      if (hasReacted) {
        reactions[existingIdx].users = reactions[existingIdx].users.filter(
          (u) => u.toString() !== uid,
        );
        if (reactions[existingIdx].users.length === 0) {
          reactions.splice(existingIdx, 1);
        }
      } else {
        reactions[existingIdx].users.push(user._id as any);
      }
    } else {
      reactions.push({ emoji, users: [user._id as any] });
    }

    msg.reactions = reactions;
    await msg.save();

    try {
      const { getIO } = require('../socket/socketHandler');
      getIO().to(`dm:${threadId}`).emit('dm:reaction', {
        messageId: msg._id,
        reactions: msg.reactions,
      });
    } catch {
      // Ignore socket emit error
    }

    res.json({ messageId: msg._id, reactions: msg.reactions });
  } catch (error) {
    next(error);
  }
}
