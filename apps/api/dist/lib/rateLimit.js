"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rateLimit = rateLimit;
/**
 * Fixed-window, in-memory limiter (one API process). Customers on the cafe Wi-Fi share one public IP,
 * so order limits must stay well above a busy hour's worth of orders.
 */
function rateLimit(opts) {
    const buckets = new Map();
    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [k, b] of buckets)
            if (b.resetAt <= now)
                buckets.delete(k);
    }, opts.windowMs);
    sweep.unref();
    return (req, res, next) => {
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
