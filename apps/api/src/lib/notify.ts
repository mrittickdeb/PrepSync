import { Notification } from '../models';
import { getIO } from '../socket/socketHandler';

interface NotifyParams {
  userId: string;
  actorId?: string;
  type: 'dm' | 'reply' | 'mention' | 'info';
  title: string;
  body: string;
  link: string;
}

/**
 * Persist a notification and push it in real time over Socket.io when available.
 */
export async function notifyUser({
  userId,
  actorId,
  type,
  title,
  body,
  link,
}: NotifyParams): Promise<void> {
  if (!userId || (actorId && userId.toString() === actorId.toString())) {
    return;
  }

  try {
    const dbNotification = await Notification.create({
      userId,
      type,
      title: title.slice(0, 120),
      body: body.slice(0, 240),
      link,
    });

    try {
      const io = getIO();
      io.to(`user:${userId.toString()}`).emit('notification:new', dbNotification);
    } catch {
      // Socket.io may not be initialized in unit tests or CLI scripts
    }
  } catch (err) {
    console.error('[Notify] Failed to create notification:', err);
  }
}
