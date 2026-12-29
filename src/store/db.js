import { createEmptyState, SCHEMA_VERSION } from './defaults.js';
import { addMonths } from '../engine/format.js';

const DB_NAME = 'finplan_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'main';
const FALLBACK_KEY = 'finplan_state_fallback_v1';

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

function migrateSalaryLines(rawSettings, fallbackMonth) {
  if (Array.isArray(rawSettings?.salaryLines) && rawSettings.salaryLines.length > 0) {
    return rawSettings.salaryLines;
  }
  const base = Number(rawSettings?.baseSalary) || 0;
  const nextSal = Number(rawSettings?.newSalary) || 0;
  const changeYm = rawSettings?.salaryChangeMonth || '';
  const startYm = rawSettings?.salaryStartMonth || fallbackMonth || '2027-01';
  const lines = [];
  if (base > 0) {
    lines.push({
      id: 'sal-1',
      startMonth: startYm,
      endMonth: changeYm && nextSal > 0 ? addMonths(changeYm, -1) : '',
      amount: base,
      note: 'Gaji Pokok'
    });
  }
  if (nextSal > 0 && changeYm) {
    lines.push({
      id: 'sal-2',
      startMonth: changeYm,
      endMonth: '',
      amount: nextSal,
      note: 'Penyesuaian Gaji'
    });
  }
  return lines;
}

export function normalizeState(raw) {
  const empty = createEmptyState(raw?.activeMonth || '2027-01');
  if (!raw || typeof raw !== 'object') return empty;
  const mergedSettings = {
    ...empty.settings,
    ...(raw.settings || {})
  };
  mergedSettings.salaryLines = migrateSalaryLines(mergedSettings, raw?.activeMonth || empty.activeMonth);
  return {
    ...empty,
    ...raw,
    schemaVersion: SCHEMA_VERSION,
    settings: mergedSettings,
    categories: Array.isArray(raw.categories) && raw.categories.length ? raw.categories : empty.categories,
    presets: Array.isArray(raw.presets) ? raw.presets : empty.presets,
    recurring: Array.isArray(raw.recurring) ? raw.recurring : empty.recurring,
    debts: Array.isArray(raw.debts) ? raw.debts : empty.debts,
    months: raw.months && typeof raw.months === 'object' ? raw.months : {},
    transactions: Array.isArray(raw.transactions) ? raw.transactions : [],
    pockets: Array.isArray(raw.pockets) && raw.pockets.length ? raw.pockets : empty.pockets,
    goals: Array.isArray(raw.goals) && raw.goals.length ? raw.goals : empty.goals,
    tripBudget: {
      ...empty.tripBudget,
      ...(raw.tripBudget || {}),
      items: Array.isArray(raw.tripBudget?.items) ? raw.tripBudget.items : empty.tripBudget.items
    },
    ticketWatchlist: Array.isArray(raw.ticketWatchlist) ? raw.ticketWatchlist : []
  };
}

export async function loadAppState() {
  try {
    const db = await openDatabase();
    const data = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (data) return normalizeState(data);
  } catch {
  }
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) return normalizeState(JSON.parse(raw));
  } catch {
  }
  return createEmptyState();
}

export async function saveAppState(state) {
  const payload = normalizeState(state);
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
  } catch {
  }
  try {
    const db = await openDatabase();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(payload, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
  }
}

export async function ensurePersistentStorage() {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) {
      return 'unsupported';
    }
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return 'granted';
    const granted = await navigator.storage.persist();
    return granted ? 'granted' : 'denied';
  } catch {
    return 'unsupported';
  }
}

export async function hashPin(pin) {
  const text = `finplan-pin:${String(pin)}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}
