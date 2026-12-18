import type { Request, Response, NextFunction } from 'express';
import type { AuthenticatedRequest } from './telegramAuth.ts';

interface BucketEntry {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyBy?: 'ip' | 'user';
  message?: string;
}) {
  const buckets = new Map<string, BucketEntry>();

  // Periodic cleanup to prevent unbounded memory growth
  setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, entry] of buckets.entries()) {
      entry.timestamps = entry.timestamps.filter((t) => t > cutoff);
      if (entry.timestamps.length === 0) {
        buckets.delete(key);
      }
    }
  }, Math.max(options.windowMs, 30_000)).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    const key =
      options.keyBy === 'user' && authReq.auth?.telegramId
        ? `u:${authReq.auth.telegramId}`
        : `ip:${req.ip || 'unknown'}`;

    const now = Date.now();
    const cutoff = now - options.windowMs;
    const entry = buckets.get(key) ?? { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    if (entry.timestamps.length >= options.maxRequests) {
      res.status(429).json({
        error: options.message || 'Rate limit exceeded. Please slow down.',
      });
      return;
    }

    entry.timestamps.push(now);
    buckets.set(key, entry);
    next();
  };
}
