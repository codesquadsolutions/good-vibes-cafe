import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AdminTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
}

export interface AuthedRequest extends Request {
  admin?: AdminTokenPayload;
}

const getSecret = () => process.env.JWT_SECRET || 'good-vibes-dev-secret-change-me';

export function signAdminToken(payload: AdminTokenPayload): string {
  return jwt.sign(payload, getSecret(), { expiresIn: '7d' });
}

export function adminAuthMiddleware(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = header.slice(7).trim();
  try {
    const decoded = jwt.verify(token, getSecret()) as AdminTokenPayload;
    req.admin = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
