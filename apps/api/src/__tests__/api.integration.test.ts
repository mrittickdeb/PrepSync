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

    const endRes = await request(app)
      .patch(`/rooms/${roomRes.body.roomId}/end`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(endRes.status).toBe(200);

    const sessionsRes = await request(app)
      .get('/sessions')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(sessionsRes.status).toBe(200);
    expect(Array.isArray(sessionsRes.body.sessions)).toBe(true);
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
});
