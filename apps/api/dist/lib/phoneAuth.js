"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyPhoneToken = verifyPhoneToken;
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
let cached = null;
/** Verifying ID tokens only needs the project id; no service account. */
function firebaseAuth() {
    if (cached)
        return cached;
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    if (!projectId)
        return null;
    const app = (0, app_1.getApps)()[0] || (0, app_1.initializeApp)({ projectId });
    cached = (0, auth_1.getAuth)(app);
    return cached;
}
/** 10-digit Indian mobile proven by a Firebase phone-auth ID token in `Authorization: Bearer …`. */
async function verifyPhoneToken(authorization) {
    const auth = firebaseAuth();
    if (!auth) {
        return { ok: false, status: 503, error: 'Phone verification is not set up yet. Please order at the counter.', otpRequired: false };
    }
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    if (!token) {
        return { ok: false, status: 401, error: 'Verify your phone number to continue', otpRequired: true };
    }
    try {
        const decoded = await auth.verifyIdToken(token);
        const phone = String(decoded.phone_number || '').replace(/^\+91/, '');
        if (!/^\d{10}$/.test(phone)) {
            return { ok: false, status: 401, error: 'Verify an Indian mobile number to continue', otpRequired: true };
        }
        return { ok: true, phone };
    }
    catch {
        return { ok: false, status: 401, error: 'Phone verification expired. Verify again.', otpRequired: true };
    }
}
