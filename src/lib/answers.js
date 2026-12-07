// Shared Questions & Dual Storage (Firebase Firestore + localStorage fallback)
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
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
    placeholder: "Shh... tell me your little secret...",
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

const LOCAL_KEY = 'ozonz_secret_answers_v1';
const COLLECTION_NAME = 'secret_answers';

export function isCloudConfigured() {
  return Boolean(db);
}

function readLocalAnswers() {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalAnswers(list) {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export async function submitSecretAnswers({ name = '', q1 = '', q2 = '', q3 = '', q4 = '', q5 = '' }) {
  const createdAtIso = new Date().toISOString();
  const payload = {
    name: String(name).trim().slice(0, 80),
    q1: String(q1).trim().slice(0, 2000),
    q2: String(q2).trim().slice(0, 500),
    q3: String(q3).trim().slice(0, 2000),
    q4: String(q4).trim().slice(0, 2000),
    q5: String(q5).trim().slice(0, 1000),
    createdAtIso,
    userAgent: (navigator.userAgent || '').slice(0, 240),
  };

  let savedToCloud = false;
  let cloudError = null;
  let docId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (db) {
    try {
      const ref = await addDoc(collection(db, COLLECTION_NAME), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      docId = ref.id;
      savedToCloud = true;
    } catch (err) {
      cloudError = err?.message || 'Firestore write failed';
    }
  }

  const entry = {
    id: docId,
    ...payload,
    source: savedToCloud ? 'cloud' : 'local',
  };

  // Always keep a local mirror for offline / local dev preview
  const existing = readLocalAnswers();
  writeLocalAnswers([entry, ...existing].slice(0, 200));

  return { ok: true, savedToCloud, cloudError, entry };
}

function mergeAnswers(cloudItems, localItems) {
  const seenKeys = new Set();
  const merged = [];

  for (const item of cloudItems) {
    const dedupeKey = item.id || item.createdAtIso;
    seenKeys.add(dedupeKey);
    if (item.createdAtIso) seenKeys.add(item.createdAtIso);
    merged.push(item);
  }

  for (const item of localItems) {
    if (seenKeys.has(item.id) || (item.createdAtIso && seenKeys.has(item.createdAtIso))) {
      continue;
    }
    merged.push({ ...item, source: 'local' });
  }

  merged.sort((a, b) => {
    const ta = new Date(a.createdAtIso || 0).getTime();
    const tb = new Date(b.createdAtIso || 0).getTime();
    return tb - ta;
  });

  return merged;
}

export function subscribeSecretAnswers(onUpdate) {
  let cloudItems = [];
  let cloudError = null;

  const emit = () => {
    const localItems = readLocalAnswers();
    const items = mergeAnswers(cloudItems, localItems);
    onUpdate({
      items,
      cloudConfigured: Boolean(db),
      cloudConnected: Boolean(db) && !cloudError,
      cloudError,
    });
  };

  const onStorage = (e) => {
    if (!e.key || e.key === LOCAL_KEY) emit();
  };
  window.addEventListener('storage', onStorage);

  // Initial local emit so UI never flickers blank
  emit();

  let unsubFirestore = null;
  if (db) {
    try {
      const q = query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'));
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          cloudError = null;
          cloudItems = snap.docs.map((d) => {
            const data = d.data();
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
          });
          emit();
        },
        (err) => {
          cloudError = err?.message || 'Firestore read permission denied';
          emit();
        }
      );
    } catch (err) {
      cloudError = err?.message || 'Firestore connection error';
      emit();
    }
  }

  return () => {
    window.removeEventListener('storage', onStorage);
    if (unsubFirestore) unsubFirestore();
  };
}

export async function deleteSecretAnswer(item) {
  // Remove from localStorage mirror
  const local = readLocalAnswers().filter(
    (x) => x.id !== item.id && x.createdAtIso !== item.createdAtIso
  );
  writeLocalAnswers(local);

  // Remove from Firestore if cloud document
  if (db && item.source === 'cloud' && item.id) {
    await deleteDoc(doc(db, COLLECTION_NAME, item.id));
  }
}
