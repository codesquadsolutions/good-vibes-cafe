import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { canAccessMenu, type AdminMenuKey } from '../lib/adminAccess';
import { prisma } from '../lib/prisma';

export interface AdminTokenPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
  menuAccess?: AdminMenuKey[];
}

export interface AuthedRequest extends Request<Record<string, string>> {
  admin?: AdminTokenPayload;
}

const DEV_SECRET = 'good-vibes-dev-secret-change-me';
const KNOWN_WEAK_SECRETS = new Set([DEV_SECRET, 'change-this-to-a-long-random-secret-in-production']);

const getSecret = () => process.env.JWT_SECRET || DEV_SECRET;

/** Anyone who knows the signing secret can forge an owner login, so production refuses weak ones. */
export function jwtSecretProblem(): string | null {
  const secret = process.env.JWT_SECRET || '';
  if (!secret) return 'JWT_SECRET is not set';
  if (KNOWN_WEAK_SECRETS.has(secret)) return 'JWT_SECRET is still the example value';
  if (secret.length < 32) return 'JWT_SECRET must be at least 32 characters';
  return null;
}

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

/** Restrict a route to users who can open the given admin tab. */
export function requireMenuAccess(menu: AdminMenuKey) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const admin = req.admin;
    if (!admin) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const row = await prisma.adminUser.findUnique({ where: { id: admin.sub } });
      if (!row) {
        return res.status(401).json({ error: 'Admin account no longer exists' });
      }
      if (!canAccessMenu(row.role, row.menuAccess, menu)) {
        return res.status(403).json({ error: 'You do not have access to this section' });
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/** Restrict a route to OWNER or users with the users menu permission. */
export async function requireUserManager(req: AuthedRequest, res: Response, next: NextFunction) {
  const admin = req.admin;
  if (!admin) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const row = await prisma.adminUser.findUnique({ where: { id: admin.sub } });
    if (!row) {
      return res.status(401).json({ error: 'Admin account no longer exists' });
    }
    if (!canAccessMenu(row.role, row.menuAccess, 'users')) {
      return res.status(403).json({ error: 'User management access required' });
    }
    req.admin = {
      ...admin,
      role: row.role,
      name: row.name,
      email: row.email,
      menuAccess: undefined,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}
