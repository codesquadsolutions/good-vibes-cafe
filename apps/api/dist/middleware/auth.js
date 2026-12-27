"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.jwtSecretProblem = jwtSecretProblem;
exports.signAdminToken = signAdminToken;
exports.adminAuthMiddleware = adminAuthMiddleware;
exports.requireMenuAccess = requireMenuAccess;
exports.requireUserManager = requireUserManager;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const adminAccess_1 = require("../lib/adminAccess");
const prisma_1 = require("../lib/prisma");
const DEV_SECRET = 'good-vibes-dev-secret-change-me';
const KNOWN_WEAK_SECRETS = new Set([DEV_SECRET, 'change-this-to-a-long-random-secret-in-production']);
const getSecret = () => process.env.JWT_SECRET || DEV_SECRET;
/** Anyone who knows the signing secret can forge an owner login, so production refuses weak ones. */
function jwtSecretProblem() {
    const secret = process.env.JWT_SECRET || '';
    if (!secret)
        return 'JWT_SECRET is not set';
    if (KNOWN_WEAK_SECRETS.has(secret))
        return 'JWT_SECRET is still the example value';
    if (secret.length < 32)
        return 'JWT_SECRET must be at least 32 characters';
    return null;
}
function signAdminToken(payload) {
    return jsonwebtoken_1.default.sign(payload, getSecret(), { expiresIn: '7d' });
}
function adminAuthMiddleware(req, res, next) {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    const token = header.slice(7).trim();
    try {
        const decoded = jsonwebtoken_1.default.verify(token, getSecret());
        req.admin = decoded;
        return next();
    }
    catch {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
}
/** Restrict a route to users who can open the given admin tab. */
function requireMenuAccess(menu) {
    return async (req, res, next) => {
        const admin = req.admin;
        if (!admin) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        try {
            const row = await prisma_1.prisma.adminUser.findUnique({ where: { id: admin.sub } });
            if (!row) {
                return res.status(401).json({ error: 'Admin account no longer exists' });
            }
            if (!(0, adminAccess_1.canAccessMenu)(row.role, row.menuAccess, menu)) {
                return res.status(403).json({ error: 'You do not have access to this section' });
            }
            return next();
        }
        catch (err) {
            return next(err);
        }
    };
}
/** Restrict a route to OWNER or users with the users menu permission. */
async function requireUserManager(req, res, next) {
    const admin = req.admin;
    if (!admin) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    try {
        const row = await prisma_1.prisma.adminUser.findUnique({ where: { id: admin.sub } });
        if (!row) {
            return res.status(401).json({ error: 'Admin account no longer exists' });
        }
        if (!(0, adminAccess_1.canAccessMenu)(row.role, row.menuAccess, 'users')) {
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
    }
    catch (err) {
        return next(err);
    }
}
