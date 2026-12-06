import Redis from 'ioredis';
import { env } from './env';

let redis: Redis | null = null;
let loggedInitialError = false;

export function connectRedis(): Redis | null {
  if (redis) return redis;
  if (!env.REDIS_URL) {
    console.warn('[Redis] REDIS_URL not set — running without Redis cache.');
    return null;
  }

  const useTls = env.REDIS_URL.startsWith('rediss://');

  redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    connectTimeout: 5000,
    ...(useTls ? { tls: { rejectUnauthorized: false } } : {}),
    retryStrategy(times: number) {
      if (times > 3 && env.NODE_ENV === 'development') {
        console.warn('[Redis] Connection failed — running without Redis.');
        return null; // stop retrying
      }
      return Math.min(times * 200, 2000);
    },
    lazyConnect: true,
  });

  redis.on('connect', () => {
    loggedInitialError = false;
    console.log('[Redis] Connected successfully');
  });

  redis.on('error', (error: Error) => {
    if (!loggedInitialError || env.NODE_ENV !== 'development') {
      loggedInitialError = true;
      console.error('[Redis] Connection error:', error.message);
    }
  });

  redis.connect().catch((error: Error) => {
    if (env.NODE_ENV === 'development') {
      console.warn(`[Redis] Not available (${error.message}) — running without Redis cache.`);
    } else {
      console.error('[Redis] Initial connection failed:', error.message);
    }
  });

  return redis;
}

export function getRedis(): Redis | null {
  return redis;
}

export function isRedisConnected(): boolean {
  return redis?.status === 'ready';
}
