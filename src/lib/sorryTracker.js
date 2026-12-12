// Per-device interaction & unlock tracking for sorry.html (Firestore collection: sorry_devices)
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase';

const COLLECTION_NAME = 'sorry_devices';
const DEVICE_ID_KEY = 'ozonz_device_id_v1';

export function getOrCreateDeviceId() {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const id = `dev_${rand}`;
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function getDeviceLabel(ua = navigator.userAgent || '') {
  let os = 'Unknown OS';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) {
    const m = ua.match(/Android[^;]*;\s*([^)]+)\)/i);
    const model = m?.[1]?.replace(/\s*Build\/.*$/i, '').trim();
    os = model && model.length <= 28 ? `Android (${model})` : 'Android';
  } else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Line\//i.test(ua)) browser = 'LINE In-App';
  else if (/FBAN|FBAV/i.test(ua)) browser = 'Facebook In-App';
  else if (/Instagram/i.test(ua)) browser = 'Instagram In-App';
  else if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`;
}

function sanitizeCountMap(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof k === 'string' && k.length <= 32) {
      const n = Math.max(0, Math.floor(Number(v) || 0));
      if (n > 0) out[k] = n;
    }
  }
  return out;
}

/**
 * Sync this device's unlocked interaction modes & tap stats to Firestore.
 */
export async function syncDeviceSorryActivity({
  ownedPoses = ['normal'],
  activePose = 'normal',
  poseCounts = {},
  partCounts = {},
  totalHits = 0,
  score = 0,
  affectionLevel = 1,
  tapLevel = 1,
  critLevel = 0,
  autoPatLevel = 0,
}) {
  if (!db) return;
  try {
    const deviceId = getOrCreateDeviceId();
    const ua = (navigator.userAgent || '').slice(0, 500);
    const screenSize =
      typeof window !== 'undefined' && window.screen
        ? `${window.screen.width}x${window.screen.height}`
        : '';
    const payload = {
      deviceId,
      deviceLabel: getDeviceLabel(ua).slice(0, 120),
      userAgent: ua,
      screenSize: screenSize.slice(0, 32),
      language: (navigator.language || '').slice(0, 32),
      ownedPoses: Array.isArray(ownedPoses) ? ownedPoses.slice(0, 20) : ['normal'],
      activePose: String(activePose || 'normal').slice(0, 32),
      poseCounts: sanitizeCountMap(poseCounts),
      partCounts: sanitizeCountMap(partCounts),
      totalHits: Math.max(0, Math.floor(Number(totalHits) || 0)),
      score: Math.max(0, Math.floor(Number(score) || 0)),
      affectionLevel: Math.max(1, Math.min(100, Math.floor(Number(affectionLevel) || 1))),
      tapLevel: Math.max(1, Math.min(100, Math.floor(Number(tapLevel) || 1))),
      critLevel: Math.max(0, Math.min(20, Math.floor(Number(critLevel) || 0))),
      autoPatLevel: Math.max(0, Math.min(20, Math.floor(Number(autoPatLevel) || 0))),
      lastUpdatedIso: new Date().toISOString(),
      lastUpdated: serverTimestamp(),
    };
    await setDoc(doc(db, COLLECTION_NAME, deviceId), payload, { merge: true });
  } catch (err) {
    console.warn('Sorry device sync failed:', err?.message || err);
  }
}

function mapDeviceDoc(d) {
  const data = d.data() || {};
  const lastUpdatedIso =
    data.lastUpdatedIso ||
    (data.lastUpdated?.toDate ? data.lastUpdated.toDate().toISOString() : new Date().toISOString());
  return {
    id: d.id,
    deviceId: data.deviceId || d.id,
    deviceLabel: data.deviceLabel || getDeviceLabel(data.userAgent || ''),
    userAgent: data.userAgent || '',
    screenSize: data.screenSize || '',
    language: data.language || '',
    ownedPoses: Array.isArray(data.ownedPoses) ? data.ownedPoses : ['normal'],
    activePose: data.activePose || 'normal',
    poseCounts: data.poseCounts && typeof data.poseCounts === 'object' ? data.poseCounts : {},
    partCounts: data.partCounts && typeof data.partCounts === 'object' ? data.partCounts : {},
    totalHits: Number(data.totalHits) || 0,
    score: Number(data.score) || 0,
    affectionLevel: Number(data.affectionLevel) || 1,
    tapLevel: Number(data.tapLevel) || 1,
    critLevel: Number(data.critLevel) || 0,
    autoPatLevel: Number(data.autoPatLevel) || 0,
    lastUpdatedIso,
  };
}

function sortRecentFirst(items) {
  return items.sort((a, b) => new Date(b.lastUpdatedIso || 0) - new Date(a.lastUpdatedIso || 0));
}

export async function fetchSorryDevices() {
  if (!db) throw new Error('Firebase Firestore is not initialized');
  const snap = await getDocs(collection(db, COLLECTION_NAME));
  return sortRecentFirst(snap.docs.map(mapDeviceDoc));
}

export function subscribeSorryDevices(onUpdate) {
  if (!db) {
    onUpdate({ items: [], loading: false, error: 'Firebase Firestore is not configured.' });
    return () => {};
  }
  onUpdate({ items: [], loading: true, error: null });
  return onSnapshot(
    collection(db, COLLECTION_NAME),
    (snap) => {
      onUpdate({
        items: sortRecentFirst(snap.docs.map(mapDeviceDoc)),
        loading: false,
        error: null,
      });
    },
    (err) => {
      onUpdate({
        items: [],
        loading: false,
        error: err?.message || 'Firestore permission denied',
      });
    }
  );
}

export async function deleteSorryDevice(item) {
  if (!db || !item?.id) return;
  await deleteDoc(doc(db, COLLECTION_NAME, item.id));
}
