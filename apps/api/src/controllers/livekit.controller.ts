import { Request, Response, NextFunction } from 'express';
import { AccessToken } from 'livekit-server-sdk';
import { ApiError } from '../middleware/error';
import { LiveStream } from '../models';

const LIVEKIT_API_KEY = process.env.LIVEKIT_API_KEY || 'devkey';
const LIVEKIT_API_SECRET = process.env.LIVEKIT_API_SECRET || 'secret';

export async function getLiveKitToken(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { roomName } = req.params;
    if (!roomName) throw ApiError.badRequest('Room name is required');

    let canPublish = true;
    if (roomName.startsWith('stream-')) {
      const stream = await LiveStream.findOne({ roomName }).select('host');
      canPublish = Boolean(stream && stream.host.toString() === user._id.toString());
    }

    const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
      identity: user._id.toString(),
      name: user.name,
    });

    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish,
      canPublishData: true,
      canSubscribe: true,
    });

    const token = await at.toJwt();
    res.json({ token, canPublish });
  } catch (error) {
    next(error);
  }
}
