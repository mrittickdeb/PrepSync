import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/error';
import { comparePassword, compareToken, hashPassword } from '../lib/hash';
import { generateUniquePrepId, parsePrepIdInput } from '../lib/prepId';
import User from '../models/User';
import Session from '../models/Session';

// ===== GET /users/me =====
export async function getMe(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) {
      throw ApiError.unauthorized();
    }
    res.json((user as any).toJSON());
  } catch (error) {
    next(error);
  }
}

// ===== PATCH /users/me =====
export async function updateMe(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) {
      throw ApiError.unauthorized();
    }

    const allowedFields = [
      'name',
      'prepId',
      'avatarUrl',
      'bio',
      'githubUrl',
      'linkedinUrl',
      'goal',
      'targetDomains',
      'weeklyGoal',
    ];
    const updates = Object.keys(req.body);
    const invalidFields = updates.filter((f) => !allowedFields.includes(f));

    if (invalidFields.length > 0) {
      throw ApiError.badRequest(`Cannot update: ${invalidFields.join(', ')}`);
    }

    for (const field of updates) {
      if (field === 'prepId') {
        const rawPrepId = String(req.body.prepId || '');
        const parsed = parsePrepIdInput(rawPrepId);
        if (!parsed) {
          throw ApiError.badRequest(
            'PrepSync ID must be 3-20 lowercase letters/numbers/underscores, optionally followed by #4-digits (e.g. alex_dev#4821)',
          );
        }
        const existingTag = String((user as any).prepId || '').split('#')[1];
        const candidate = parsed.tag
          ? `${parsed.handle}#${parsed.tag}`
          : existingTag
            ? `${parsed.handle}#${existingTag}`
            : await generateUniquePrepId(User, (user as any).name, parsed.handle);

        const taken = await User.exists({
          prepId: candidate,
          _id: { $ne: (user as any)._id },
        });
        if (taken) {
          throw ApiError.badRequest(`PrepSync ID "${candidate}" is already taken`);
        }
        (user as any).prepId = candidate;
        continue;
      }
      if (allowedFields.includes(field)) {
        (user as any)[field] = req.body[field];
      }
    }

    await (user as any).save();
    res.json((user as any).toJSON());
  } catch (error) {
    next(error);
  }
}

// ===== GET /users/me/activity =====
export async function getActivity(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { timezone = 'UTC' } = req.query as { timezone?: string };

    const oneYearAgo = new Date();
    oneYearAgo.setDate(oneYearAgo.getDate() - 365);

    const userObjId = new mongoose.Types.ObjectId(String((user as any)._id));

    const activity = await Session.aggregate([
      { 
        $match: { 
          $or: [{ userId: userObjId }, { peerId: userObjId }],
          startedAt: { $gte: oneYearAgo } 
        } 
      },
      { 
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$startedAt", timezone } },
          count: { $sum: 1 }
        }
      }
    ]);

    const result: Record<string, number> = {};
    for (const item of activity) {
      result[item._id] = item.count;
    }

    res.json(result);
  } catch (error) {
    next(error);
  }
}

// ===== PATCH /users/me/password =====
export async function changePassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user as any;
    if (!user) throw ApiError.unauthorized();

    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };

    if (!newPassword || newPassword.length < 8) {
      throw ApiError.badRequest('New password must be at least 8 characters');
    }

    if (user.passwordHash) {
      if (!currentPassword) {
        throw ApiError.badRequest('Current password is required');
      }
      const valid = await comparePassword(currentPassword, user.passwordHash);
      if (!valid) {
        throw ApiError.badRequest('Current password is incorrect');
      }
    }

    user.passwordHash = await hashPassword(newPassword);
    await user.save();

    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    next(error);
  }
}

// ===== POST /users/me/revoke-sessions =====
export async function revokeOtherSessions(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user as any;
    if (!user) throw ApiError.unauthorized();

    const currentRefresh =
      req.cookies?.refreshToken ||
      req.body?.refreshToken ||
      (typeof req.headers['x-refresh-token'] === 'string' ? req.headers['x-refresh-token'] : undefined);
    if (!currentRefresh || !Array.isArray(user.refreshTokens)) {
      user.refreshTokens = [];
      await user.save();
      res.json({ message: 'All sessions revoked', activeSessions: 0 });
      return;
    }

    const kept = [];
    for (const tokenObj of user.refreshTokens) {
      if (await compareToken(currentRefresh, tokenObj.tokenHash)) {
        kept.push(tokenObj);
      }
    }

    user.refreshTokens = kept;
    await user.save();
    res.json({ message: 'Other sessions revoked', activeSessions: kept.length });
  } catch (error) {
    next(error);
  }
}

// ===== GET /users/search?q=... — Platform-wide Peer Discovery by PrepSync ID, name, or email =====
export async function searchUsers(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const currentUser = req.user as any;
    if (!currentUser) throw ApiError.unauthorized();

    const rawQ = String(req.query.q || '').trim();
    const cleanedQ = rawQ.replace(/^@+/, '');
    const limit = Math.min(parseInt(String(req.query.limit || '20'), 10) || 20, 30);

    // Ensure any legacy users created before prepId existed receive an auto-generated ID before searching
    const missingPrepIds = await User.find({
      emailVerified: true,
      $or: [{ prepId: { $exists: false } }, { prepId: null }, { prepId: '' }],
    }).limit(100);
    if (missingPrepIds.length > 0) {
      await Promise.all(missingPrepIds.map((u) => u.save()));
    }

    const filter: Record<string, any> = {
      _id: { $ne: currentUser._id },
      emailVerified: true,
    };

    if (cleanedQ.length > 0) {
      const escaped = cleanedQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const underscoreEscaped = cleanedQ
        .replace(/\s+/g, '_')
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const prepIdRegex = new RegExp(underscoreEscaped, 'i');

      const orClauses: Record<string, any>[] = [
        { prepId: regex },
        { prepId: prepIdRegex },
        { name: regex },
        { email: regex },
        { goal: regex },
      ];
      if (mongoose.Types.ObjectId.isValid(cleanedQ)) {
        orClauses.push({ _id: new mongoose.Types.ObjectId(cleanedQ) });
      }
      filter.$or = orClauses;
    }

    const users = await User.find(filter)
      .sort({ 'readinessIndex.overall': -1, streak: -1, createdAt: -1 })
      .limit(limit)
      .select('name prepId avatarUrl bio goal targetDomains streak readinessIndex.overall');

    // Backfill prepId on any legacy matched user missing one
    const results = await Promise.all(
      users.map(async (u) => {
        if (!u.prepId) {
          await u.save();
        }
        return {
          _id: u._id,
          name: u.name,
          prepId: u.prepId,
          avatarUrl: u.avatarUrl,
          bio: u.bio,
          goal: u.goal,
          targetDomains: u.targetDomains,
          streak: u.streak,
          readinessIndex: u.readinessIndex,
          isFollowing: Array.isArray(currentUser.following)
            ? currentUser.following.some((id: any) => id.toString() === u._id.toString())
            : false,
        };
      }),
    );

    res.json({ users: results });
  } catch (error) {
    next(error);
  }
}

function dedupeNetworkPeers<T extends { _id?: any }>(list: T[] = []): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const item of list) {
    const id = item?._id?.toString?.();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(item);
  }
  return unique;
}

// ===== GET /users/me/network — Populated followers & following lists =====
export async function getMyNetwork(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const currentUser = req.user as any;
    if (!currentUser) throw ApiError.unauthorized();

    const populated = await User.findById(currentUser._id)
      .populate('followers', 'name prepId avatarUrl bio goal streak readinessIndex.overall')
      .populate('following', 'name prepId avatarUrl bio goal streak readinessIndex.overall')
      .lean();

    const rawFollowers = (populated?.followers || []) as any[];
    const rawFollowing = (populated?.following || []) as any[];
    const followers = dedupeNetworkPeers(rawFollowers);
    const following = dedupeNetworkPeers(rawFollowing);

    // Self-heal any historical duplicate IDs in MongoDB arrays
    if (followers.length !== rawFollowers.length || following.length !== rawFollowing.length) {
      await User.updateOne(
        { _id: currentUser._id },
        {
          $set: {
            followers: followers.map((p) => p._id),
            following: following.map((p) => p._id),
          },
        },
      );
    }

    res.json({
      followers,
      following,
    });
  } catch (error) {
    next(error);
  }
}
