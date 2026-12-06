import { Request, Response, NextFunction, Router } from 'express';
import {
  register,
  verifyEmail,
  resendVerification,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  sendMagicLink,
  verifyMagicLink,
  completeOnboarding,
  googleCallback,
} from '../controllers/auth.controller';
import passport, { isGoogleOAuthEnabled } from '../config/passport';
import { requireAuth } from '../middleware/auth';
import {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  refreshLimiter,
  resendLimiter,
} from '../middleware/rateLimiter';

const router = Router();

function requireGoogleOAuth(_req: Request, res: Response, next: NextFunction) {
  if (!isGoogleOAuthEnabled) {
    res.status(503).json({ error: 'Google OAuth is not configured on this server', code: 'OAUTH_DISABLED' });
    return;
  }
  next();
}

// Registration
router.post('/auth/register', registerLimiter, register);
router.post('/auth/verify-email', verifyEmail);
router.post('/auth/resend-verification', resendLimiter, resendVerification);

// Login
router.post('/auth/login', loginLimiter, login);
router.post('/auth/refresh', refreshLimiter, refresh);
router.post('/auth/logout', logout);

// Password reset
router.post('/auth/forgot-password', forgotPasswordLimiter, forgotPassword);
router.post('/auth/reset-password', resetPassword);

// Magic link
router.post('/auth/magic-link', sendMagicLink);
router.get('/auth/magic', verifyMagicLink);

function isAllowedMobileRedirect(uri: string): boolean {
  return /^(exp|prepsync):\/\//i.test(uri);
}

// Google OAuth
router.get('/auth/google', requireGoogleOAuth, (req: Request, res: Response, next: NextFunction) => {
  const rawRedirect = typeof req.query.redirect_uri === 'string' ? req.query.redirect_uri : '';
  const state = isAllowedMobileRedirect(rawRedirect)
    ? Buffer.from(JSON.stringify({ mobileRedirect: rawRedirect }), 'utf8').toString('base64url')
    : undefined;
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    ...(state ? { state } : {}),
  })(req, res, next);
});
router.get('/auth/google/callback', requireGoogleOAuth, passport.authenticate('google', { session: false }), googleCallback);

// Onboarding (requires auth)
router.post('/auth/onboarding', requireAuth, completeOnboarding);

export default router;
