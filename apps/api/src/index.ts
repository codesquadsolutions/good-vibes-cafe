import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { prisma } from './lib/prisma';
import { ensureDefaultData } from './lib/bootstrap';
import publicRouter from './routes/public';
import adminRouter from './routes/admin';
import paymentsRouter from './routes/payments';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const app = express();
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

app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
  }),
);
app.use(express.json());

app.get('/health', async (_req, res) => {
  let db = 'unknown';
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
    ]);
    db = 'connected';
  } catch {
    db = 'disconnected';
  }
  res.json({
    status: 'ok',
    service: 'good-vibes-cafe-api',
    db,
  });
});

app.use('/api', publicRouter);
app.use('/api', paymentsRouter);
app.use('/api/admin', adminRouter);

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err && typeof err === 'object' && 'issues' in err) {
    return res.status(400).json({ error: 'Validation failed', details: err });
  }
  if (err instanceof Error && typeof (err as { status?: unknown }).status === 'number') {
    const status = (err as unknown as { status: number }).status;
    if (status >= 400 && status < 500) return res.status(status).json({ error: err.message });
  }
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error(err);
  res.status(500).json({ error: message });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Good Vibes Cafe API running on http://localhost:${port}`);
  ensureDefaultData().catch((err) => {
    console.warn('Bootstrap skipped (database not reachable yet):', err?.message || err);
  });
});
