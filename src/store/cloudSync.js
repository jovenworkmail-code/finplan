import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from 'firebase/auth';
import { doc, getDoc, getFirestore, onSnapshot, setDoc } from 'firebase/firestore';
import { normalizeState, parseBackup } from './db.js';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBeo3-Jn2dkA4DPxGAKRtQbpJ9EtBWN0z8',
  authDomain: 'finplan-app-7d89f.firebaseapp.com',
  projectId: 'finplan-app-7d89f',
  storageBucket: 'finplan-app-7d89f.firebasestorage.app',
  messagingSenderId: '597580071930',
  appId: '1:597580071930:web:3da6bc0eba06970d1e9a43'
};

const DEVICE_KEY = 'finplan_device_id_v1';
const META_PREFIX = 'finplan_sync_meta_v1:';

let cachedServices = null;

function getServices() {
  if (cachedServices) return cachedServices;
  const app = getApps().length ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
  const auth = getAuth(app);
  const db = getFirestore(app);
  cachedServices = { app, auth, db };
  return cachedServices;
}

export function getDeviceId() {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing) return existing;
    const next = `dev-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    localStorage.setItem(DEVICE_KEY, next);
    return next;
  } catch {
    return `dev-${Date.now()}`;
  }
}

export function readSyncMeta(uid) {
  if (!uid) return { lastSyncedRevision: 0, hasPendingLocal: false, lastSyncedAt: '' };
  try {
    const parsed = JSON.parse(localStorage.getItem(`${META_PREFIX}${uid}`));
    return {
      lastSyncedRevision: Number(parsed?.lastSyncedRevision) || 0,
      hasPendingLocal: Boolean(parsed?.hasPendingLocal),
      lastSyncedAt: typeof parsed?.lastSyncedAt === 'string' ? parsed.lastSyncedAt : ''
    };
  } catch {
    return { lastSyncedRevision: 0, hasPendingLocal: false, lastSyncedAt: '' };
  }
}

export function writeSyncMeta(uid, patch) {
  if (!uid) return;
  const prev = readSyncMeta(uid);
  const next = { ...prev, ...patch };
  try {
    localStorage.setItem(`${META_PREFIX}${uid}`, JSON.stringify(next));
  } catch {
  }
  return next;
}

export function canonicalStateJson(state) {
  const normalized = normalizeState(state);
  const clean = { ...normalized };
  delete clean.storageRevision;
  return JSON.stringify(clean);
}

export function decideSyncAction({ localState, remoteDoc, lastSyncedRevision = 0, hasPendingLocal = false }) {
  if (!remoteDoc || !remoteDoc.payloadJson) {
    if (localState?.onboarded) {
      return { action: 'push', reason: 'cloud_empty' };
    }
    return { action: 'noop', reason: 'both_empty' };
  }
  let remoteState;
  try {
    remoteState = parseBackup(remoteDoc.payloadJson);
  } catch {
    return { action: 'invalid_remote', reason: 'corrupt_payload' };
  }
  const remoteRevision = Number(remoteDoc.revision) || 1;
  const remoteUpdatedAt = remoteDoc.updatedAt || '';
  if (!localState?.onboarded) {
    return { action: 'pull', remoteState, revision: remoteRevision, updatedAt: remoteUpdatedAt, reason: 'local_empty' };
  }
  if (canonicalStateJson(localState) === canonicalStateJson(remoteState)) {
    return { action: 'synced', revision: remoteRevision, updatedAt: remoteUpdatedAt };
  }
  if (lastSyncedRevision <= 0) {
    return {
      action: 'conflict',
      remoteState,
      revision: remoteRevision,
      updatedAt: remoteUpdatedAt,
      reason: 'initial_divergence'
    };
  }
  if (remoteRevision > lastSyncedRevision && !hasPendingLocal) {
    return { action: 'pull', remoteState, revision: remoteRevision, updatedAt: remoteUpdatedAt, reason: 'remote_newer' };
  }
  if (remoteRevision <= lastSyncedRevision && hasPendingLocal) {
    return { action: 'push', reason: 'local_newer' };
  }
  if (remoteRevision > lastSyncedRevision && hasPendingLocal) {
    return {
      action: 'conflict',
      remoteState,
      revision: remoteRevision,
      updatedAt: remoteUpdatedAt,
      reason: 'both_changed'
    };
  }
  return { action: 'synced', revision: remoteRevision, updatedAt: remoteUpdatedAt };
}

export function subscribeAuth(callback) {
  const { auth } = getServices();
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  getRedirectResult(auth).catch(() => {});
  return onAuthStateChanged(auth, (user) => {
    callback(
      user
        ? {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email || 'Akun Google',
            photoURL: user.photoURL || ''
          }
        : null
    );
  });
}

export async function signInWithGoogle() {
  const { auth } = getServices();
  await setPersistence(auth, browserLocalPersistence).catch(() => {});
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const res = await signInWithPopup(auth, provider);
    return res.user;
  } catch (err) {
    const code = err?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signOutGoogle() {
  const { auth } = getServices();
  await signOut(auth);
}

function userDocRef(uid) {
  const { db } = getServices();
  return doc(db, 'users', uid, 'finplan', 'main');
}

export async function fetchCloudDoc(uid) {
  const snap = await getDoc(userDocRef(uid));
  return snap.exists() ? snap.data() : null;
}

export function subscribeCloudDoc(uid, onDoc, onError) {
  return onSnapshot(
    userDocRef(uid),
    (snap) => onDoc(snap.exists() ? snap.data() : null),
    (err) => onError?.(err)
  );
}

export async function writeCloudState(uid, state, nextRevision) {
  const updatedAt = new Date().toISOString();
  const payload = {
    schemaVersion: state.schemaVersion || 2,
    payloadJson: canonicalStateJson(state),
    revision: nextRevision,
    updatedAt,
    deviceId: getDeviceId()
  };
  await setDoc(userDocRef(uid), payload);
  writeSyncMeta(uid, {
    lastSyncedRevision: nextRevision,
    hasPendingLocal: false,
    lastSyncedAt: updatedAt
  });
  return payload;
}
