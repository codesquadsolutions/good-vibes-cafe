"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signAdminToken = signAdminToken;
exports.adminAuthMiddleware = adminAuthMiddleware;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const getSecret = () => process.env.JWT_SECRET || 'good-vibes-dev-secret-change-me';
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
