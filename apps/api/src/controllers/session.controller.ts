import { Request, Response, NextFunction } from 'express';
import Session from '../models/Session';
import Room from '../models/Room';
import { User } from '../models';
import { ApiError } from '../middleware/error';
import {
  generateQuestion,
  generateFollowUp,
  generateEvaluation,
  generateSummary,
  transcribeAudioBuffer,
} from '../services/ai.service';
import type { Domain, Difficulty, InterviewMode, SprintMeta } from '@prepsync/shared';

// ===== POST /sessions — Create a new AI interview session =====
export async function createSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const {
      domain,
      difficulty,
      durationMinutes,
      mode = 'standard',
      stack = 'general',
      focusTopic,
      sprintMeta,
      replaceActive = false,
    } = req.body as {
      domain: Domain;
      difficulty: Difficulty;
      durationMinutes: number;
      mode?: InterviewMode;
      stack?: string;
      focusTopic?: string;
      sprintMeta?: SprintMeta;
      replaceActive?: boolean;
    };

    if (!domain || !difficulty || !durationMinutes) {
      throw ApiError.badRequest('domain, difficulty, and durationMinutes are required');
    }

    // Close expired active AI sessions, or discard active AI session when user chooses to replace it
    const activeSessions = await Session.find({
      userId: user._id,
      type: 'ai',
      status: 'active',
    });

    const now = Date.now();
    let blockingActiveId: string | null = null;

    for (const s of activeSessions) {
      const expiresAt = new Date(s.startedAt).getTime() + (s.durationMinutes || 40) * 60_000;
      if (replaceActive || expiresAt <= now) {
        s.status = 'abandoned';
        s.endedAt = new Date();
        await s.save();
      } else if (!blockingActiveId) {
        blockingActiveId = String(s._id);
      }
    }

    if (blockingActiveId) {
      res.status(409).json({
        error: 'You already have an active AI interview session.',
        code: 'ACTIVE_SESSION_EXISTS',
        activeSessionId: blockingActiveId,
      });
      return;
    }

    // Generate the opening question
    const question = await generateQuestion(domain, difficulty, {
      mode,
      stack,
      focusTopic,
    });

    // Create session with the first transcript entry
    const session = await Session.create({
      type: 'ai',
      userId: user._id,
      domain,
      difficulty,
      mode,
      stack,
      sprintMeta,
      durationMinutes,
      startedAt: new Date(),
      status: 'active',
      transcript: [
        {
          role: 'ai',
          content: question,
          timestamp: new Date(),
          type: 'text',
        },
      ],
    });

    res.status(201).json({
      sessionId: session._id,
      question,
      domain,
      difficulty,
      mode: session.mode,
      stack: session.stack,
      sprintMeta: session.sprintMeta,
      durationMinutes,
      startedAt: session.startedAt,
    });
  } catch (error) {
    next(error);
  }
}

// ===== POST /sessions/:id/message — Send user message + get AI follow-up =====
export async function sendMessage(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { id } = req.params;
    const { content, type = 'text' } = req.body as {
      content: string;
      type?: 'text' | 'code';
    };

    if (!content) {
      throw ApiError.badRequest('content is required');
    }

    const session = await Session.findOne({ _id: id, userId: user._id });
    if (!session) throw ApiError.notFound('Session not found');
    if (session.status !== 'active') {
      throw ApiError.badRequest('Session is no longer active');
    }

    // Add the user's message
    session.transcript.push({
      role: 'user',
      content,
      timestamp: new Date(),
      type: type as 'text' | 'code' | 'whiteboard_snapshot',
    });

    // Decide: follow-up or wrap up based on time / transcript length
    const userMessages = session.transcript.filter((t) => t.role === 'user').length;
    const elapsed = (Date.now() - session.startedAt.getTime()) / 60000; // in minutes
    const timeRemaining = session.durationMinutes - elapsed;
    const maxTurns = session.durationMinutes <= 15 ? 3 : 4;
    const minRemaining = session.durationMinutes <= 10 ? 1 : 3;

    let aiResponse: string;

    if (userMessages >= maxTurns || timeRemaining < minRemaining) {
      // Enough rounds — acknowledge and prepare for wrap-up
      aiResponse =
        "Thank you for your responses. That's a comprehensive answer. Feel free to end the session when ready, and I'll generate your evaluation report.";
    } else {
      // Generate follow-up
      const transcriptForAI = session.transcript.map((t) => ({
        role: t.role as 'ai' | 'user' | 'system',
        content: t.content,
        timestamp: t.timestamp.toISOString(),
        type: t.type as 'text' | 'code' | 'whiteboard_snapshot',
      }));
      aiResponse = await generateFollowUp(session.domain as Domain, transcriptForAI, {
        mode: session.mode as InterviewMode,
        stack: session.stack,
      });
    }

    // Add AI response
    session.transcript.push({
      role: 'ai',
      content: aiResponse,
      timestamp: new Date(),
      type: 'text',
    });

    await session.save();

    res.json({
      aiResponse,
      transcriptLength: session.transcript.length,
      timeRemainingMinutes: Math.max(0, Math.round(timeRemaining)),
    });
  } catch (error) {
    next(error);
  }
}

// ===== PATCH /sessions/:id/end — End session + trigger evaluation =====
export async function endSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { id } = req.params;

    const session = await Session.findOne({ _id: id, userId: user._id });
    if (!session) throw ApiError.notFound('Session not found');
    if (session.status !== 'active') {
      throw ApiError.badRequest('Session is already ended');
    }

    session.endedAt = new Date();
    session.status = 'completed';

    // Generate evaluation report
    const transcriptForEval = session.transcript.map((t) => ({
      role: t.role as 'ai' | 'user' | 'system',
      content: t.content,
      timestamp: t.timestamp.toISOString(),
      type: t.type as 'text' | 'code' | 'whiteboard_snapshot',
    }));

    const evaluation = await generateEvaluation(
      transcriptForEval,
      session.domain as Domain,
      session.difficulty as Difficulty,
    );

    session.evaluationReport = {
      ...evaluation,
      generatedAt: new Date(),
    };

    await session.save();

    // Update user's practice streak & readiness index synchronously before returning
    const updatedUser = await updateReadinessIndex(
      user._id.toString(),
      session.domain as Domain,
      evaluation.overallScore,
    ).catch((err) => {
      console.error('Failed to update readiness index & streak:', err);
      return null;
    });

    // Generate summary asynchronously (don't block response)
    generateSummary(transcriptForEval)
      .then(async (summary) => {
        session.summary = { ...summary, generatedAt: new Date() };
        await session.save();
      })
      .catch((err) => console.error('Failed to generate summary:', err));

    res.json({
      sessionId: session._id,
      status: 'completed',
      mode: session.mode,
      stack: session.stack,
      sprintMeta: session.sprintMeta,
      evaluationReport: session.evaluationReport,
      streak: updatedUser?.streak,
      readinessIndex: updatedUser?.readinessIndex,
    });
  } catch (error) {
    next(error);
  }
}

// ===== GET /sessions/:id — Get a session with report =====
export async function getSession(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { id } = req.params;
    const session = await Session.findOne({
      _id: id,
      $or: [{ userId: user._id }, { peerId: user._id }],
    });
    if (!session) throw ApiError.notFound('Session not found');

    res.json(session);
  } catch (error) {
    next(error);
  }
}

// ===== GET /sessions — List user sessions (paginated) =====
export async function listSessions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 50);
    const domain = req.query.domain as string | undefined;
    const type = req.query.type as string | undefined;

    // Backfill any historical ended peer rooms that don't have a Session record yet
    if (!type || type === 'peer') {
      const endedRooms = await Room.find({
        status: 'ended',
        'participants.userId': user._id,
      }).lean();

      if (endedRooms.length > 0) {
        const roomIds = endedRooms.map((r) => r._id);
        const existing = await Session.find({ roomId: { $in: roomIds } })
          .select('roomId')
          .lean();
        const existingSet = new Set(existing.map((s) => String(s.roomId)));

        const missing = endedRooms.filter((r) => !existingSet.has(String(r._id)));
        await Promise.all(
          missing.map(async (r) => {
            const started = r.createdAt ? new Date(r.createdAt) : new Date();
            const ended = r.endedAt ? new Date(r.endedAt) : started;
            const elapsedMins = Math.round((ended.getTime() - started.getTime()) / 60000);
            const partner = r.participants.find(
              (p) => p.userId && p.userId.toString() !== r.createdBy.toString(),
            );
            await Session.findOneAndUpdate(
              { roomId: r._id },
              {
                $setOnInsert: {
                  type: 'peer',
                  roomId: r._id,
                  userId: r.createdBy,
                  peerId: partner?.userId,
                  domain: 'dsa',
                  difficulty: 'medium',
                  durationMinutes: Math.max(5, Math.min(120, elapsedMins || 20)),
                  startedAt: started,
                  endedAt: ended,
                  status: 'completed',
                },
              },
              { upsert: true },
            );
          }),
        );
      }
    }

    const filter: Record<string, unknown> = {
      $or: [{ userId: user._id }, { peerId: user._id }],
    };
    if (domain) filter.domain = domain;
    if (type) filter.type = type;

    const [sessions, total] = await Promise.all([
      Session.find(filter)
        .sort({ startedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-transcript') // Omit transcript in list view
        .lean(),
      Session.countDocuments(filter),
    ]);

    res.json({
      sessions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
}

// ===== Helper: update user readiness index =====
async function updateReadinessIndex(
  userId: string,
  domain: Domain,
  latestScore: number,
): Promise<{ streak: number; readinessIndex: any } | null> {
  const user = await User.findById(userId);
  if (!user) return null;

  if (latestScore > 0) {
    // Weighted moving average — 70% old, 30% new
    const currentDomainScore = user.readinessIndex?.[domain] || 50;
    const newDomainScore = Math.round(currentDomainScore * 0.7 + latestScore * 0.3);

    if (!user.readinessIndex) {
      (user as any).readinessIndex = {
        overall: 50,
        dsa: 50,
        systemDesign: 50,
        backend: 50,
        conceptual: 50,
        behavioural: 50,
        lastUpdated: new Date(),
      };
    }

    (user.readinessIndex as any)[domain] = newDomainScore;

    // Recalculate overall as average
    const domains: Domain[] = ['dsa', 'systemDesign', 'backend', 'conceptual', 'behavioural'];
    const avg = domains.reduce((sum, d) => sum + ((user.readinessIndex as any)[d] || 50), 0) / domains.length;
    (user.readinessIndex as any).overall = Math.round(avg);
    (user.readinessIndex as any).lastUpdated = new Date();
  }

  // Update streak for any completed session today (even if score === 0)
  const now = new Date();
  const today = now.toDateString();
  const lastActive = user.lastActiveDate ? new Date(user.lastActiveDate).toDateString() : '';
  if (lastActive !== today || (user.streak || 0) === 0) {
    const yesterday = new Date(now.getTime() - 86400000).toDateString();
    user.streak = lastActive === yesterday ? (user.streak || 0) + 1 : 1;
    user.lastActiveDate = now;
  }

  await user.save();
  return {
    streak: user.streak,
    readinessIndex: user.readinessIndex,
  };
}

// ===== POST /sessions/transcribe — Speech-to-text for mobile mic =====
export async function transcribeAudio(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) throw ApiError.unauthorized();

    const { audioBase64, filename = 'voice.m4a', mimeType = 'audio/mp4' } = req.body as {
      audioBase64?: string;
      filename?: string;
      mimeType?: string;
    };

    if (!audioBase64) {
      throw ApiError.badRequest('audioBase64 is required');
    }

    const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
      throw ApiError.badRequest('Audio clip must be between 1 byte and 8 MB');
    }

    const text = await transcribeAudioBuffer(buffer, filename, mimeType);
    res.json({ text });
  } catch (error) {
    next(error);
  }
}
