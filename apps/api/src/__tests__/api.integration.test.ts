import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';

// Set required env vars before importing app/env
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/prepsync-test';
process.env.REDIS_URL = 'redis://127.0.0.1:6379';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-minimum-32-chars-long';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-minimum-32-chars-long';
process.env.CLIENT_URL = 'http://localhost:5173';

vi.mock('../lib/email', () => ({
  sendVerificationOTP: vi.fn().mockResolvedValue(undefined),
  sendResendVerificationOTP: vi.fn().mockResolvedValue(undefined),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  sendMagicLinkEmail: vi.fn().mockResolvedValue(undefined),
}));

import app from '../app';
import { User } from '../models';

let mongod: MongoMemoryServer;

describe('PrepSync API Integration', () => {
  let accessToken = '';
  let userId = '';
  let peerId = '';
  const testEmail = 'e2e-user@prepsync.dev';
  const initialPassword = 'Password123!';
  const updatedPassword = 'NewPassword456!';

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await mongoose.connect(uri);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('GET /health reports database connectivity', async () => {
    const res = await request(app).get('/health');
    expect([200, 503]).toContain(res.status);
    expect(res.body.status).toBe('ok');
    expect(res.body.mongodb).toBe('connected');
  });

  it('registers, verifies, logs in, and completes onboarding', async () => {
    const regRes = await request(app).post('/auth/register').send({
      name: 'PrepSync Tester',
      email: testEmail,
      password: initialPassword,
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.userId).toBeTruthy();
    userId = regRes.body.userId;

    // Mark email verified in test DB
    await User.findByIdAndUpdate(userId, { emailVerified: true });

    const loginRes = await request(app).post('/auth/login').send({
      email: testEmail,
      password: initialPassword,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.accessToken).toBeTruthy();
    accessToken = loginRes.body.accessToken;

    const onboardRes = await request(app)
      .post('/auth/onboarding')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        goal: 'placement',
        targetDomains: ['dsa', 'systemDesign'],
        weeklyGoal: 5,
      });
    expect(onboardRes.status).toBe(200);
    expect(onboardRes.body.user.onboardingComplete).toBe(true);
  });

  it('gets profile, changes password, and revokes sessions', async () => {
    const meRes = await request(app)
      .get('/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.email).toBe(testEmail);

    const badPassRes = await request(app)
      .patch('/users/me/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: 'WrongPassword123!',
        newPassword: updatedPassword,
      });
    expect(badPassRes.status).toBe(400);

    const goodPassRes = await request(app)
      .patch('/users/me/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        currentPassword: initialPassword,
        newPassword: updatedPassword,
      });
    expect(goodPassRes.status).toBe(200);

    const reloginRes = await request(app).post('/auth/login').send({
      email: testEmail,
      password: updatedPassword,
    });
    expect(reloginRes.status).toBe(200);
    accessToken = reloginRes.body.accessToken;

    const revokeRes = await request(app)
      .post('/users/me/revoke-sessions')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(revokeRes.status).toBe(200);
  });

  it('creates and ends a peer room and lists sessions', async () => {
    const roomRes = await request(app)
      .post('/rooms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({});
    expect(roomRes.status).toBe(201);
    expect(roomRes.body.inviteCode).toHaveLength(6);

    const lookupRes = await request(app).get(`/rooms/${roomRes.body.inviteCode}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.inviteCode).toBe(roomRes.body.inviteCode);

    // Partner joins as guest (initially candidate while host is interviewer)
    const joinRes = await request(app)
      .post(`/rooms/${roomRes.body.roomId}/join`)
      .send({ displayName: 'Guest Partner' });
    expect(joinRes.status).toBe(200);
    expect(joinRes.body.participants).toHaveLength(2);
    expect(joinRes.body.participants[0].role).toBe('interviewer');
    expect(joinRes.body.participants[1].role).toBe('candidate');

    // One click swaps roles so host becomes candidate and partner becomes interviewer
    const swapRes = await request(app)
      .patch(`/rooms/${roomRes.body.roomId}/role`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(swapRes.status).toBe(200);
    expect(swapRes.body.participants[0].role).toBe('candidate');
    expect(swapRes.body.participants[1].role).toBe('interviewer');

    const endRes = await request(app)
      .patch(`/rooms/${roomRes.body.roomId}/end`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(endRes.status).toBe(200);

    const sessionsRes = await request(app)
      .get('/sessions?type=peer')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(sessionsRes.status).toBe(200);
    expect(Array.isArray(sessionsRes.body.sessions)).toBe(true);
    expect(sessionsRes.body.sessions.some((s: any) => s.type === 'peer' && s.status === 'completed')).toBe(true);
  });

  it('creates and lists DM threads with a peer', async () => {
    const peer = await User.create({
      name: 'Peer User',
      email: 'peer-e2e@prepsync.dev',
      passwordHash: 'hashed',
      emailVerified: true,
      onboardingComplete: true,
    });
    peerId = String(peer._id);

    const createDmRes = await request(app)
      .post('/dms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ recipientId: peerId });
    expect([200, 201]).toContain(createDmRes.status);
    expect(createDmRes.body.threadId).toBeTruthy();

    const listDmRes = await request(app)
      .get('/dms')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listDmRes.status).toBe(200);
    expect(Array.isArray(listDmRes.body.threads)).toBe(true);
    expect(listDmRes.body.threads[0]?.partner?.prepId).toMatch(/^peer_user#\d{4}$/);

    // Search peer by Discord-style prepId and start DM via recipientPrepId
    const searchRes = await request(app)
      .get('/users/search')
      .query({ q: peer.prepId })
      .set('Authorization', `Bearer ${accessToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.users.some((u: any) => u.prepId === peer.prepId)).toBe(true);

    const dmByTagRes = await request(app)
      .post('/dms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ recipientPrepId: peer.prepId });
    expect(dmByTagRes.status).toBe(200);
    expect(dmByTagRes.body.threadId).toBe(createDmRes.body.threadId);

    // Allow customizing handle#tag
    const updateTagRes = await request(app)
      .patch('/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ prepId: 'e2e_tester#9001' });
    expect(updateTagRes.status).toBe(200);
    expect(updateTagRes.body.prepId).toBe('e2e_tester#9001');
  });

  it('supports mobile token login, refresh rotation, and logout via JSON body', async () => {
    const mobileLogin = await request(app)
      .post('/auth/login')
      .set('x-client-type', 'mobile')
      .send({ email: testEmail, password: updatedPassword });
    expect(mobileLogin.status).toBe(200);
    expect(mobileLogin.body.accessToken).toBeTruthy();
    expect(mobileLogin.body.refreshToken).toBeTruthy();

    const mobileRefresh = await request(app)
      .post('/auth/refresh')
      .set('x-client-type', 'mobile')
      .send({ refreshToken: mobileLogin.body.refreshToken });
    expect(mobileRefresh.status).toBe(200);
    expect(mobileRefresh.body.accessToken).toBeTruthy();
    expect(mobileRefresh.body.refreshToken).toBeTruthy();
    expect(mobileRefresh.body.refreshToken).not.toBe(mobileLogin.body.refreshToken);

    const mobileRevoke = await request(app)
      .post('/users/me/revoke-sessions')
      .set('Authorization', `Bearer ${mobileRefresh.body.accessToken}`)
      .send({ refreshToken: mobileRefresh.body.refreshToken });
    expect(mobileRevoke.status).toBe(200);
    expect(mobileRevoke.body.activeSessions).toBe(1);

    const mobileLogout = await request(app)
      .post('/auth/logout')
      .send({ refreshToken: mobileRefresh.body.refreshToken });
    expect(mobileLogout.status).toBe(200);

    const reuseRefresh = await request(app)
      .post('/auth/refresh')
      .set('x-client-type', 'mobile')
      .send({ refreshToken: mobileRefresh.body.refreshToken });
    expect(reuseRefresh.status).toBe(401);
  });

  it('supports DM document, video, audio, and voice attachments', async () => {
    const { User } = await import('../models');
    const peer = await User.findOne({ email: 'peer-e2e@prepsync.dev' });
    expect(peer).toBeTruthy();

    const dmRes = await request(app)
      .post('/dms')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ recipientId: peer!._id.toString() });
    expect(dmRes.status).toBe(200);
    const threadId = dmRes.body.threadId;

    const docRes = await request(app)
      .post(`/dms/${threadId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'file',
        content: 'notes.docx',
        attachments: [
          {
            type: 'document',
            url: 'https://example.com/notes.docx',
            filename: 'notes.docx',
            filesize: 2048,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
        ],
      });
    expect(docRes.status).toBe(201);
    expect(docRes.body.attachments[0]?.type).toBe('document');

    const videoRes = await request(app)
      .post(`/dms/${threadId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'file',
        attachments: [
          {
            type: 'video',
            url: 'https://example.com/clip.mp4',
            filename: 'clip.mp4',
            filesize: 4096,
            mimeType: 'video/mp4',
            duration: 12,
          },
        ],
      });
    expect(videoRes.status).toBe(201);
    expect(videoRes.body.attachments[0]?.type).toBe('video');

    const voiceRes = await request(app)
      .post(`/dms/${threadId}/messages`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        type: 'voice',
        attachments: [
          {
            type: 'voice',
            url: 'https://example.com/voice.webm',
            filename: 'Voice message',
            filesize: 1500,
            mimeType: 'audio/webm',
            duration: 5,
          },
        ],
      });
    expect(voiceRes.status).toBe(201);
    expect(voiceRes.body.type).toBe('voice');
  });

  it('deduplicates follow and follower lists atomically in GET /users/me/network', async () => {
    const { User } = await import('../models');
    const me = await User.findOne({ email: testEmail });
    const peer = await User.findOne({ email: 'peer-e2e@prepsync.dev' });
    expect(me).toBeTruthy();
    expect(peer).toBeTruthy();

    // Seed historical duplicate IDs directly in MongoDB to verify self-healing
    await User.updateOne(
      { _id: me!._id },
      { $set: { following: [peer!._id, peer!._id], followers: [peer!._id, peer!._id] } },
    );

    const netRes = await request(app)
      .get('/users/me/network')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(netRes.status).toBe(200);
    expect(netRes.body.following).toHaveLength(1);
    expect(netRes.body.followers).toHaveLength(1);

    // Toggle unfollow cleans completely even with prior state
    const unfollowRes = await request(app)
      .post('/users/follow')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ targetUserId: peer!._id.toString() });
    expect(unfollowRes.status).toBe(200);
    expect(unfollowRes.body.isFollowing).toBe(false);
    expect(unfollowRes.body.followingCount).toBe(0);

    // Re-follow stays strictly unique
    const followRes = await request(app)
      .post('/users/follow')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ targetUserId: peer!._id.toString() });
    expect(followRes.status).toBe(200);
    expect(followRes.body.isFollowing).toBe(true);
    expect(followRes.body.followingCount).toBe(1);
    expect(followRes.body.followersCount).toBe(1);
  });

  it('creates micro-drill AI sessions, handles active conflicts, and ends cleanly', async () => {
    const firstRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        domain: 'dsa',
        difficulty: 'medium',
        durationMinutes: 10,
        mode: 'drill',
        stack: 'typescript',
      });
    expect(firstRes.status).toBe(201);
    expect(firstRes.body.sessionId).toBeTruthy();
    expect(firstRes.body.mode).toBe('drill');
    expect(firstRes.body.stack).toBe('typescript');

    // Second creation without replaceActive returns 409 + activeSessionId
    const conflictRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        domain: 'backend',
        difficulty: 'easy',
        durationMinutes: 5,
        mode: 'ticket',
        stack: 'express',
      });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.code).toBe('ACTIVE_SESSION_EXISTS');
    expect(conflictRes.body.activeSessionId).toBe(firstRes.body.sessionId);

    // Replacing active session succeeds
    const replacedRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        domain: 'backend',
        difficulty: 'easy',
        durationMinutes: 5,
        mode: 'ticket',
        stack: 'express',
        replaceActive: true,
      });
    expect(replacedRes.status).toBe(201);
    expect(replacedRes.body.mode).toBe('ticket');

    const endRes = await request(app)
      .patch(`/sessions/${replacedRes.body.sessionId}/end`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(endRes.status).toBe(200);
    expect(endRes.body.status).toBe('completed');
    expect(endRes.body.evaluationReport.overallScore).toBeGreaterThanOrEqual(0);
    expect(endRes.body.streak).toBeGreaterThanOrEqual(1);
  });
});
