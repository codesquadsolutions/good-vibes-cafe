import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

let cached: Auth | null = null;

/** Verifying ID tokens only needs the project id; no service account. */
function firebaseAuth(): Auth | null {
  if (cached) return cached;
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) return null;
  const app = getApps()[0] || initializeApp({ projectId });
  cached = getAuth(app);
  return cached;
}

export type PhoneCheck =
  | { ok: true; phone: string }
  | { ok: false; status: number; error: string; otpRequired: boolean };

/** 10-digit Indian mobile proven by a Firebase phone-auth ID token in `Authorization: Bearer …`. */
export async function verifyPhoneToken(authorization: string | undefined): Promise<PhoneCheck> {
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
  } catch {
    return { ok: false, status: 401, error: 'Phone verification expired. Verify again.', otpRequired: true };
  }
}
