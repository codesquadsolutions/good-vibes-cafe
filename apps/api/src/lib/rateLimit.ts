import { Request, Response, NextFunction } from 'express';

type Bucket = { count: number; resetAt: number };

/**
 * Fixed-window, in-memory limiter (one API process). Customers on the cafe Wi-Fi share one public IP,
 * so order limits must stay well above a busy hour's worth of orders.
 */
export function rateLimit(opts: {
  windowMs: number;
  max: number;
  message: string;
  key?: (req: Request) => string;
}) {
  const buckets = new Map<string, Bucket>();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }, opts.windowMs);
  sweep.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}|${opts.key ? opts.key(req) : ''}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > opts.max) {
      res.set('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: opts.message });
    }
    return next();
  };
}
