import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { writeLimiter } from '../middleware/rateLimiter';
import { getUploadSignature } from '../controllers/upload.controller';

const router = Router();

router.post('/upload/signature', requireAuth, writeLimiter, getUploadSignature);

export default router;
