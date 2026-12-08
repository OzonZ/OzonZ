import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  addDoc,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';

// ── Firebase config (public client SDK identifiers for ozonz-b4c0e) ───────────
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAudPLQB4FouYT3iAH6kfP-dVt08jvlyvM',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'ozonz-b4c0e.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'ozonz-b4c0e',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'ozonz-b4c0e.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '90642507957',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:90642507957:web:11d14c25380d151747f6fc',
};

let app = null;
let db = null;

if (firebaseConfig.apiKey && !firebaseConfig.apiKey.includes('placeholder')) {
  try {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
  } catch (err) {
    console.warn('Firebase init skipped or failed:', err.message);
  }
}

export { db };

// ── Visit logging ─────────────────────────────────────────────────────────────
/**
 * Log a page visit to Firestore visits collection.
 * Called once on page load.
 */
export async function logVisit() {
  if (!db) return;
  try {
    await addDoc(collection(db, 'visits'), {
      timestamp: serverTimestamp(),
      userAgent: navigator.userAgent,
      referrer: document.referrer || 'direct',
      language: navigator.language,
      screenSize: `${window.screen.width}x${window.screen.height}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  } catch (err) {
    // Silent fail — don't break the experience
    console.warn('Visit log failed:', err.message);
  }
}

// ── Voucher redemption tracking ───────────────────────────────────────────────
const REDEMPTION_DOC_ID = 'voucher-state';

/**
 * Get current redemption state from Firestore.
 * Returns an object: { pass_01: true/false, pass_02: number, ... }
 */
export async function getRedemptions() {
  if (!db) return {};
  try {
    const ref = doc(db, 'redemptions', REDEMPTION_DOC_ID);
    const snap = await getDoc(ref);
    if (snap.exists()) return snap.data();
    return {};
  } catch (err) {
    console.warn('Redemptions fetch failed:', err.message);
    return {};
  }
}

/**
 * Record a voucher as redeemed.
 * @param {string} voucherId - e.g. 'pass_01'
 * @param {any} value - true for used, or remaining count
 */
export async function redeemVoucher(voucherId, value) {
  if (!db) return;
  try {
    const ref = doc(db, 'redemptions', REDEMPTION_DOC_ID);
    await setDoc(ref, {
      [voucherId]: value,
      lastUpdated: serverTimestamp(),
    }, { merge: true });
  } catch (err) {
    console.warn('Redemption write failed:', err.message);
  }
}
