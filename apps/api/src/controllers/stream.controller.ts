import { Request, Response } from 'express';
import { LiveStream, User } from '../models';
import { notifyUser } from '../lib/notify';

const HOST_STREAM_FIELDS = 'name prepId avatarUrl readinessIndex streak followers';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const goLive = async (req: Request, res: Response) => {
  try {
    const hostId = (req.user as any)?._id;
    const { title, description = '', category = 'General', tags = [] } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'Title is required' });
    }

    const existingStream = await LiveStream.findOne({ host: hostId, status: 'live' });
    if (existingStream) {
      return res.status(400).json({
        message: 'You already have an active stream. End it before starting a new one.',
        existingStreamId: existingStream._id,
      });
    }

    const cleanTags = Array.isArray(tags)
      ? tags.map((t: string) => String(t).trim().replace(/^#/, '').toLowerCase()).filter(Boolean).slice(0, 6)
      : [];

    const roomName = `stream-${hostId}-${Date.now()}`;

    const stream = new LiveStream({
      title: String(title).trim(),
      description: String(description).trim(),
      host: hostId,
      roomName,
      category: category || 'General',
      tags: cleanTags,
      viewers: 1,
      peakViewers: 1,
    });

    await stream.save();
    const populated = await LiveStream.findById(stream._id).populate('host', HOST_STREAM_FIELDS);

    // Notify followers asynchronously without blocking Go Live response
    User.findById(hostId)
      .select('name followers')
      .then((hostDoc) => {
        if (!hostDoc?.followers?.length) return;
        const hostName = hostDoc.name || 'A peer you follow';
        return Promise.all(
          hostDoc.followers.slice(0, 100).map((followerId) =>
            notifyUser({
              userId: followerId.toString(),
              actorId: hostId.toString(),
              type: 'info',
              title: `${hostName} is live now!`,
              body: stream.title,
              link: `/community/live/${stream._id}`,
            }),
          ),
        );
      })
      .catch(() => {});

    return res.status(201).json(populated);
  } catch (error) {
    console.error('Error going live:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const listActiveStreams = async (req: Request, res: Response) => {
  try {
    const { search, category, status = 'live' } = req.query as Record<string, string | undefined>;
    const query: Record<string, any> = {
      status: status === 'ended' ? 'ended' : 'live',
    };

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      const matchingUsers = await User.find({ name: regex }).select('_id').limit(20);
      const hostIds = matchingUsers.map((u) => u._id);
      const searchConds: any[] = [{ title: regex }, { description: regex }, { tags: regex }];
      if (hostIds.length > 0) searchConds.push({ host: { $in: hostIds } });
      query.$or = searchConds;
    }

    if (category && category !== 'All') {
      query.category = category;
    }

    const streams = await LiveStream.find(query)
      .sort(status === 'ended' ? { endedAt: -1, createdAt: -1 } : { viewers: -1, createdAt: -1 })
      .populate('host', HOST_STREAM_FIELDS)
      .limit(40);

    return res.status(200).json(streams);
  } catch (error) {
    console.error('Error listing streams:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const getStream = async (req: Request, res: Response) => {
  try {
    const { streamId } = req.params;
    const stream = await LiveStream.findById(streamId).populate('host', HOST_STREAM_FIELDS);

    if (!stream) {
      return res.status(404).json({ message: 'Stream not found' });
    }

    return res.status(200).json(stream);
  } catch (error) {
    console.error('Error fetching stream:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const syncStreamViewers = async (req: Request, res: Response) => {
  try {
    const { streamId } = req.params;
    const { viewers } = req.body as { viewers?: number };

    const stream = await LiveStream.findById(streamId);
    if (!stream) return res.status(404).json({ message: 'Stream not found' });

    const count = Math.max(0, Math.floor(Number(viewers) || 0));
    stream.viewers = count;
    if (count > (stream.peakViewers || 0)) {
      stream.peakViewers = count;
    }
    await stream.save();

    return res.status(200).json({ viewers: stream.viewers, peakViewers: stream.peakViewers });
  } catch (error) {
    console.error('Error syncing viewers:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const pinStreamMessage = async (req: Request, res: Response) => {
  try {
    const hostId = (req.user as any)?._id;
    const { streamId } = req.params;
    const { message = '' } = req.body as { message?: string };

    const stream = await LiveStream.findById(streamId);
    if (!stream) return res.status(404).json({ message: 'Stream not found' });
    if (stream.host.toString() !== hostId.toString()) {
      return res.status(403).json({ message: 'Only the host can pin messages' });
    }

    stream.pinnedMessage = String(message).trim().slice(0, 300);
    await stream.save();

    return res.status(200).json({ pinnedMessage: stream.pinnedMessage });
  } catch (error) {
    console.error('Error pinning stream message:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const endStream = async (req: Request, res: Response) => {
  try {
    const hostId = (req.user as any)?._id;
    const { streamId } = req.params;

    const stream = await LiveStream.findById(streamId);
    if (!stream) {
      return res.status(404).json({ message: 'Stream not found' });
    }

    if (stream.host.toString() !== hostId.toString()) {
      return res.status(403).json({ message: 'Only the host can end this stream' });
    }

    stream.status = 'ended';
    stream.viewers = 0;
    stream.endedAt = new Date();
    await stream.save();

    return res.status(200).json({ message: 'Stream ended', stream });
  } catch (error) {
    console.error('Error ending stream:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
