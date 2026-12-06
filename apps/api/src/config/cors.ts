import { env } from './env';

const allowedOrigin = env.CLIENT_URL.endsWith('/')
  ? env.CLIENT_URL.slice(0, -1)
  : env.CLIENT_URL;

const extraOrigins = (process.env.MOBILE_ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const staticAllowedOrigins = new Set([allowedOrigin, `${allowedOrigin}/`, ...extraOrigins]);

/** Shared CORS origin predicate supporting Web, Expo LAN dev URLs, and native mobile clients. */
export function corsOriginChecker(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  if (!origin || staticAllowedOrigins.has(origin)) {
    callback(null, true);
    return;
  }

  if (
    env.NODE_ENV !== 'production' &&
    /^(exp:\/\/|prepsync:\/\/|https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$)/.test(
      origin,
    )
  ) {
    callback(null, true);
    return;
  }

  callback(new Error(`Origin not allowed by CORS: ${origin}`));
}
