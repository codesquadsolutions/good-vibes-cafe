"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
const prisma_1 = require("./lib/prisma");
const bootstrap_1 = require("./lib/bootstrap");
const public_1 = __importDefault(require("./routes/public"));
const admin_1 = __importDefault(require("./routes/admin"));
const payments_1 = __importDefault(require("./routes/payments"));
const auth_1 = require("./middleware/auth");
const rateLimit_1 = require("./lib/rateLimit");
dotenv_1.default.config({ path: path_1.default.resolve(__dirname, '../../../.env') });
dotenv_1.default.config();
const secretProblem = (0, auth_1.jwtSecretProblem)();
if (secretProblem && process.env.NODE_ENV !== 'development') {
    console.error(`Refusing to start: ${secretProblem}. Set a long random JWT_SECRET in .env (openssl rand -hex 32).`);
    process.exit(1);
}
const app = (0, express_1.default)();
// Behind Traefik: req.ip should be the client, not the proxy (used by rate limits).
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
const port = Number(process.env.API_PORT) || 4100;
const defaultCorsOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5180',
    'http://127.0.0.1:5180',
    'http://localhost:5181',
    'http://127.0.0.1:5181',
    'http://localhost:5182',
    'http://127.0.0.1:5182',
    'http://localhost:5183',
    'http://127.0.0.1:5183',
];
const extraCorsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',')
        .map((o) => o.trim())
        .filter(Boolean)
    : [];
const corsOrigins = [...new Set([...defaultCorsOrigins, ...extraCorsOrigins])];
app.use((0, cors_1.default)({
    origin: corsOrigins,
    credentials: true,
}));
app.use(express_1.default.json());
app.get('/health', async (_req, res) => {
    let db = 'unknown';
    try {
        await Promise.race([
            prisma_1.prisma.$queryRaw `SELECT 1`,
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
        ]);
        db = 'connected';
    }
    catch {
        db = 'disconnected';
    }
    res.json({
        status: 'ok',
        service: 'good-vibes-cafe-api',
        db,
    });
});
const MINUTE = 60_000;
app.post('/api/admin/login', (0, rateLimit_1.rateLimit)({
    windowMs: 15 * MINUTE,
    max: 10,
    message: 'Too many login attempts. Try again in 15 minutes.',
    key: (req) => String(req.body?.email || '').toLowerCase().trim(),
}));
const orderLimit = (0, rateLimit_1.rateLimit)({
    windowMs: 10 * MINUTE,
    max: 60,
    message: 'Too many orders from this network. Please wait a few minutes or ask the staff.',
});
app.post('/api/orders', orderLimit);
app.post('/api/create-order', orderLimit);
app.post('/api/verify-payment', (0, rateLimit_1.rateLimit)({ windowMs: 10 * MINUTE, max: 60, message: 'Too many payment checks. Please wait a minute.' }));
app.post('/api/waiter-calls', (0, rateLimit_1.rateLimit)({ windowMs: 10 * MINUTE, max: 60, message: 'Too many staff calls. Please wait a few minutes.' }));
app.use('/api', public_1.default);
app.use('/api', payments_1.default);
app.use('/api/admin', admin_1.default);
app.use((err, _req, res, _next) => {
    if (err && typeof err === 'object' && 'issues' in err) {
        return res.status(400).json({ error: 'Validation failed', details: err });
    }
    if (err instanceof Error && typeof err.status === 'number') {
        const status = err.status;
        if (status >= 400 && status < 500)
            return res.status(status).json({ error: err.message });
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error(err);
    res.status(500).json({ error: message });
});
app.listen(port, '0.0.0.0', () => {
    console.log(`Good Vibes Cafe API running on http://localhost:${port}`);
    (0, bootstrap_1.ensureDefaultData)().catch((err) => {
        console.warn('Bootstrap skipped (database not reachable yet):', err?.message || err);
    });
});
