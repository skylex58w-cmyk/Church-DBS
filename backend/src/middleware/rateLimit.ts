import { NextFunction, Request, Response } from 'express';

interface FailureLimiterOptions {
  windowMs: number;
  maxFailures: number;
  key: (req: Request) => string;
  resetOnSuccess?: boolean;
}

const MAX_TRACKED_KEYS = 10000;

/**
 * Per-process failed-attempt limiter. Production deployments with multiple API
 * instances should enforce a shared limit at the reverse proxy or in shared storage.
 */
export function failureRateLimit(options: FailureLimiterOptions) {
  const entries = new Map<string, { count: number; resetAt: number }>();

  function sweep(now: number) {
    for (const [key, entry] of entries) {
      if (entry.resetAt <= now) entries.delete(key);
    }
  }

  const timer = setInterval(() => sweep(Date.now()), options.windowMs);
  timer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = options.key(req).slice(0, 400);
    const now = Date.now();
    const entry = entries.get(key);

    if (entry && entry.resetAt > now && entry.count >= options.maxFailures) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return res.status(429).json({
        success: false,
        error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many failed attempts. Try again later.' },
      });
    }

    res.on('finish', () => {
      const finishedAt = Date.now();
      if (res.statusCode === 401) {
        const current = entries.get(key);
        if (!current || current.resetAt <= finishedAt) {
          if (entries.size >= MAX_TRACKED_KEYS) {
            sweep(finishedAt);
            if (entries.size >= MAX_TRACKED_KEYS) {
              let oldestKey: string | undefined;
              let oldestResetAt = Number.POSITIVE_INFINITY;
              for (const [candidate, tracked] of entries) {
                if (tracked.resetAt < oldestResetAt) {
                  oldestKey = candidate;
                  oldestResetAt = tracked.resetAt;
                }
              }
              if (oldestKey !== undefined) entries.delete(oldestKey);
            }
          }
          entries.set(key, { count: 1, resetAt: finishedAt + options.windowMs });
        } else {
          current.count += 1;
        }
      } else if (options.resetOnSuccess && res.statusCode < 400) {
        entries.delete(key);
      }
    });

    return next();
  };
}
