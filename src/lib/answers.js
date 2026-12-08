// Shared Questions & Online Firebase Firestore Storage (collection: secret_answers)
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';

export const SECRET_DISCLAIMER = "AI generate this question Master doesn't know";

export const SECRET_QUESTIONS = [
  {
    id: 'q1',
    number: '01',
    text: 'Describe how you love me',
    type: 'textarea',
    placeholder: 'Write anything that comes to your heart...',
  },
  {
    id: 'q2',
    number: '02',
    text: 'Do you like me back?',
    type: 'choice-or-text',
    choices: ['Yes 💖', 'So much 🥺', 'Always ✨', 'Secret 🤫'],
    placeholder: 'Or write your own answer...',
  },
  {
    id: 'q3',
    number: '03',
    text: 'Something I did that make you hard blushing',
    type: 'textarea',
    placeholder: 'Tell me that moment...',
  },
  {
    id: 'q4',
    number: '04',
    text: 'Tell me your little secret',
    type: 'textarea',
    placeholder: 'Shh... tell me your little secret...',
  },
  {
    id: 'q5',
    number: '05',
    text: 'Are you gonna be my girlfriend',
    type: 'choice-or-text',
    choices: ['Yes!! 💖', 'A thousand times yes ✨', "Thought you'd never ask 🥺", 'Tell you in person 🙈'],
    placeholder: 'Or write your own answer...',
  },
];

const COLLECTION_NAME = 'secret_answers';

export function isCloudConfigured() {
  return Boolean(db);
}

function mapDoc(d) {
  const data = d.data() || {};
  const tsIso =
    data.createdAtIso ||
    (data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString());
  return {
    id: d.id,
    name: data.name || '',
    q1: data.q1 || '',
    q2: data.q2 || '',
    q3: data.q3 || '',
    q4: data.q4 || '',
    q5: data.q5 || '',
    createdAtIso: tsIso,
    userAgent: data.userAgent || '',
    source: 'cloud',
  };
}

function sortNewestFirst(items) {
  return items.sort((a, b) => {
    const ta = new Date(a.createdAtIso || 0).getTime();
    const tb = new Date(b.createdAtIso || 0).getTime();
    return tb - ta;
  });
}

/**
 * Save a visitor's answers directly online to Firebase Firestore.
 * Throws if Firestore is unavailable or rejects the write.
 */
export async function submitSecretAnswers({ name = '', q1 = '', q2 = '', q3 = '', q4 = '', q5 = '' }) {
  if (!db) {
    throw new Error('Firebase Firestore is not initialized');
  }

  const createdAtIso = new Date().toISOString();
  const payload = {
    name: String(name).trim().slice(0, 100),
    q1: String(q1).trim().slice(0, 2000),
    q2: String(q2).trim().slice(0, 1000),
    q3: String(q3).trim().slice(0, 2000),
    q4: String(q4).trim().slice(0, 2000),
    q5: String(q5).trim().slice(0, 1000),
    createdAtIso,
    userAgent: (navigator.userAgent || '').slice(0, 500),
  };

  const ref = await addDoc(collection(db, COLLECTION_NAME), {
    ...payload,
    createdAt: serverTimestamp(),
  });

  return {
    ok: true,
    savedToCloud: true,
    entry: {
      id: ref.id,
      ...payload,
      source: 'cloud',
    },
  };
}

/**
 * One-shot fetch of all online answers from Firebase Firestore (for Refresh button).
 */
export async function fetchSecretAnswers() {
  if (!db) {
    throw new Error('Firebase Firestore is not initialized');
  }
  const snap = await getDocs(collection(db, COLLECTION_NAME));
  return sortNewestFirst(snap.docs.map(mapDoc));
}

/**
 * Real-time live subscription to all online answers in Firebase Firestore.
 */
export function subscribeSecretAnswers(onUpdate) {
  if (!db) {
    onUpdate({
      items: [],
      loading: false,
      cloudConfigured: false,
      cloudConnected: false,
      cloudError: 'Firebase Firestore is not configured.',
    });
    return () => {};
  }

  onUpdate({
    items: [],
    loading: true,
    cloudConfigured: true,
    cloudConnected: false,
    cloudError: null,
  });

  const unsub = onSnapshot(
    collection(db, COLLECTION_NAME),
    (snap) => {
      const items = sortNewestFirst(snap.docs.map(mapDoc));
      onUpdate({
        items,
        loading: false,
        cloudConfigured: true,
        cloudConnected: true,
        cloudError: null,
      });
    },
    (err) => {
      onUpdate({
        items: [],
        loading: false,
        cloudConfigured: true,
        cloudConnected: false,
        cloudError: err?.message || 'Firestore permission denied',
      });
    }
  );

  return unsub;
}

export async function deleteSecretAnswer(item) {
  if (!db || !item?.id) return;
  await deleteDoc(doc(db, COLLECTION_NAME, item.id));
}
