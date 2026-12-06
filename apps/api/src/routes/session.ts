import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { aiLimiter } from '../middleware/rateLimiter';
import {
  createSession,
  sendMessage,
  endSession,
  getSession,
  listSessions,
  transcribeAudio,
} from '../controllers/session.controller';

const router = Router();

router.post('/sessions/transcribe', requireAuth, aiLimiter, transcribeAudio);
router.post('/sessions', requireAuth, aiLimiter, createSession);
router.get('/sessions', requireAuth, listSessions);
router.get('/sessions/:id', requireAuth, getSession);
router.post('/sessions/:id/message', requireAuth, aiLimiter, sendMessage);
router.patch('/sessions/:id/end', requireAuth, aiLimiter, endSession);

export default router;
