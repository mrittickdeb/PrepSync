import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  getMe,
  updateMe,
  getActivity,
  changePassword,
  revokeOtherSessions,
} from '../controllers/user.controller';

const router: Router = Router();

router.get('/users/me', requireAuth, getMe);
router.patch('/users/me', requireAuth, updateMe);
router.patch('/users/me/password', requireAuth, changePassword);
router.post('/users/me/revoke-sessions', requireAuth, revokeOtherSessions);
router.get('/users/me/activity', requireAuth, getActivity);

export default router;
