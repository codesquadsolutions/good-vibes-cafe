/* ------------------------------------------------------------------
   Good Vibes Cafe - phone OTP via Firebase Auth (loaded on demand)
------------------------------------------------------------------- */
(function () {
  'use strict';

  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1/';
  const CONFIG = {
    apiKey: 'AIzaSyBMJOcTdC7gcEpeDvnOudFJ0kzOJnsH5n8',
    authDomain: 'good-vibes-cafe-mys.firebaseapp.com',
    projectId: 'good-vibes-cafe-mys',
    appId: '1:115423204636:web:7dcd4715e1838e6e3796d9',
    messagingSenderId: '115423204636',
  };

  let ready = null;
  let verifier = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('Could not load phone verification. Check your connection.'));
      document.head.appendChild(s);
    });
  }

  /** Resolves with firebase.auth() once the SDK is loaded and the saved login is restored. */
  function load() {
    if (!ready) {
      ready = loadScript(SDK + 'firebase-app-compat.js')
        .then(() => loadScript(SDK + 'firebase-auth-compat.js'))
        .then(() => {
          const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG);
          const auth = app.auth();
          auth.languageCode = 'en';
          return new Promise((resolve) => {
            const off = auth.onAuthStateChanged(() => { off(); resolve(auth); });
          });
        })
        .catch((err) => { ready = null; throw err; });
    }
    return ready;
  }

  const e164 = (phone10) => '+91' + phone10;

  /** ID token when this browser is already signed in with that number, else null. */
  async function verifiedToken(phone10) {
    const auth = await load();
    const user = auth.currentUser;
    if (!user || user.phoneNumber !== e164(phone10)) return null;
    try {
      return await user.getIdToken();
    } catch (e) {
      return null;
    }
  }

  function resetVerifier() {
    if (verifier) { try { verifier.clear(); } catch (e) { /* ignore */ } }
    verifier = null;
    const old = document.getElementById('otp-recaptcha');
    if (old) old.remove();
  }

  /** Sends the SMS. Resolves with a confirmation to pass to confirm(). */
  async function send(phone10) {
    const auth = await load();
    resetVerifier();
    // Lives outside the overlays, which get torn down on every sheet change
    const box = document.createElement('div');
    box.id = 'otp-recaptcha';
    document.body.appendChild(box);
    verifier = new firebase.auth.RecaptchaVerifier(box, { size: 'invisible' });
    try {
      return await auth.signInWithPhoneNumber(e164(phone10), verifier);
    } catch (err) {
      resetVerifier();
      throw err;
    }
  }

  async function confirm(confirmation, code) {
    const cred = await confirmation.confirm(code);
    resetVerifier();
    return cred.user.getIdToken();
  }

  async function signOut() {
    if (!ready) return;
    try { (await ready).signOut(); } catch (e) { /* ignore */ }
  }

  const MESSAGES = {
    'auth/invalid-verification-code': "That code isn't right. Check the SMS and try again.",
    'auth/code-expired': 'That code has expired. Tap resend for a new one.',
    'auth/invalid-phone-number': 'Enter a valid 10-digit phone number',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/quota-exceeded': "We can't send codes right now. Please order at the counter.",
    'auth/captcha-check-failed': 'Security check failed. Please try again.',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
  };

  function message(err) {
    return (err && MESSAGES[err.code]) || (err && err.message) || 'Phone verification failed. Try again.';
  }

  window.GVC_OTP = { load, verifiedToken, send, confirm, signOut, message };
})();
