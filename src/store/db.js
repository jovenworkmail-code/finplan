import { billDate, validAmount, validMonth, validPlatformId } from '../engine/paylater.js';
import { createEmptyState, SCHEMA_VERSION } from './defaults.js';
import { addMonths } from '../engine/format.js';

const DB_NAME = 'finplan_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'main';
export const FALLBACK_KEY = 'finplan_state_fallback_v1';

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
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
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
  if (!mergedSettings.salaryLinesMigrated) {
    mergedSettings.salaryLines = migrateSalaryLines(mergedSettings, raw?.activeMonth || empty.activeMonth);
    mergedSettings.salaryLinesMigrated = true;
  }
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

const SNAPSHOT_KEY = 'finplan_before_import';
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function recordList(items, check = () => true) {
  return Array.isArray(items) && items.every((item) => plain(item) && check(item));
}

export function parseBackup(text) {
  if (typeof text !== 'string' || text.length > 20_000_000) throw new Error('Ukuran backup melebihi batas');
  const raw = JSON.parse(text);
  const fail = () => { throw new Error('Struktur backup FinPlan tidak valid'); };
  if (!plain(raw) || ![1, SCHEMA_VERSION].includes(raw.schemaVersion) ||
      !validMonth(raw.activeMonth) || !plain(raw.settings) || !plain(raw.months) ||
      !Array.isArray(raw.transactions) || !Array.isArray(raw.debts) || !Array.isArray(raw.recurring)) fail();
  if (raw.settings.pinEnabled && (typeof raw.settings.pinHash !== 'string' || !/^[a-f0-9]{1,64}$/.test(raw.settings.pinHash))) fail();
  for (const key of ['payLaterLimit', 'payLaterCashFloor', 'payLaterProtected']) {
    if (raw.settings[key] != null && !validAmount(raw.settings[key])) fail();
  }
  for (const list of ['debts', 'recurring', 'pockets', 'presets', 'goals', 'ticketWatchlist']) {
    if (raw[list] != null && !recordList(raw[list], (r) => typeof r.id === 'string')) fail();
  }
  if (raw.categories != null && (!Array.isArray(raw.categories) || raw.categories.some((c) => typeof c !== 'string'))) fail();
  if (raw.settings.salaryLines != null && !recordList(raw.settings.salaryLines, (r) =>
    (!r.startMonth || validMonth(r.startMonth)) && (!r.endMonth || validMonth(r.endMonth)) && validAmount(r.amount))) fail();
  if (!recordList(raw.transactions, (r) =>
    typeof r.id === 'string' &&
    typeof r.date === 'string' &&
    validMonth(r.date.slice(0, 7)) &&
    validAmount(r.amount) &&
    (r.status == null || ['paid', 'planned', 'cancelled'].includes(r.status))
  )) fail();
  if (raw.goals?.some((g) => g.scenarios != null && !recordList(g.scenarios, (r) => typeof r.rate === 'number'))) fail();
  if (raw.tripBudget != null && (!plain(raw.tripBudget) || (raw.tripBudget.items != null && !recordList(raw.tripBudget.items)))) fail();
  const anchor = raw.settings.payLaterCashAnchor;
  if (anchor != null && (!plain(anchor) || !validAmount(anchor.amount) || typeof anchor.date !== 'string' ||
      !validMonth(anchor.date.slice(0, 7)) || anchor.date !== billDate(anchor.date.slice(0, 7), anchor.date.slice(-2)))) fail();
  const platforms = raw.payLaterPlatforms || [];
  if (!recordList(platforms, (p) => validPlatformId(p.id) && typeof p.name === 'string' &&
      p.name.trim() && (!p.startMonth || validMonth(p.startMonth)) && (!p.endMonth || validMonth(p.endMonth)) &&
      (p.dueDay == null || Number.isInteger(p.dueDay) && p.dueDay >= 1 && p.dueDay <= 31) &&
      (p.legacyLinks == null || recordList(p.legacyLinks, (l) => ['debt', 'rec', 'custom'].includes(l.source) &&
        typeof l.id === 'string' && validMonth(l.from))))) fail();
  const ids = new Set(platforms.map((p) => p.id));
  if (ids.size !== platforms.length) fail();
  for (const [ym, month] of Object.entries(raw.months)) {
    if (!validMonth(ym) || !plain(month)) fail();
    for (const key of ['extraIncomes', 'customItems']) {
      if (month[key] != null && !recordList(month[key])) fail();
    }
    for (const key of ['itemStates', 'incomeStates', 'pocketTransfers', 'actualBalances', 'payLaterBills']) {
      if (month[key] != null && !plain(month[key])) fail();
    }
    if (month.payLaterReserve != null && !validAmount(month.payLaterReserve)) fail();
    for (const [id, bill] of Object.entries(month.payLaterBills || {})) {
      if (!ids.has(id) || !plain(bill) || !validAmount(bill.totalIdr) ||
        (bill.dueDate && (typeof bill.dueDate !== 'string' || bill.dueDate !== billDate(ym, bill.dueDate.slice(-2))))) fail();
      const status = month.itemStates?.[`paylater:${id}`];
      if (status && (!plain(status) || !validAmount(status.paidAmountIdr || 0) ||
        (status.paidAmountIdr || 0) > bill.totalIdr ||
        (status.payments && !recordList(status.payments, (p) => validAmount(p.amount) &&
          typeof p.date === 'string' && validMonth(p.date.slice(0, 7)))))) fail();
    }
  }
  if (raw.lastBackupAt != null && typeof raw.lastBackupAt !== 'string') fail();
  if (raw.settings.lastBackupAt != null && typeof raw.settings.lastBackupAt !== 'string') fail();
  return normalizeState({ ...raw, onboarded: true, storageRevision: 0 });
}

async function readIndexedState() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE_NAME).objectStore(STORE_NAME).get(STATE_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

function readFallback() {
  try {
    return JSON.parse(localStorage.getItem(FALLBACK_KEY));
  } catch {
    return null;
  }
}

export async function loadAppState() {
  const indexed = await readIndexedState().catch(() => null);
  const fallback = readFallback();
  const selected = (fallback?.storageRevision || 0) > (indexed?.storageRevision || 0) ? fallback : indexed || fallback;
  lastRevision = selected?.storageRevision || 0;
  return selected ? normalizeState(selected) : createEmptyState();
}

export function saveRecoverySnapshot(state) {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function readRecoverySnapshot() {
  const text = localStorage.getItem(SNAPSHOT_KEY);
  if (!text) throw new Error('Snapshot pemulihan belum tersedia');
  return parseBackup(text);
}

let saveQueue = Promise.resolve();
let lastRevision = 0;

export function saveAppState(state) {
  const save = saveQueue.then(async () => {
    const fallbackRevision = readFallback()?.storageRevision || 0;
    if (fallbackRevision > Math.max(lastRevision, state.storageRevision || 0)) return false;
    lastRevision = Math.max(Date.now(), lastRevision + 1, (state.storageRevision || 0) + 1);
    const payload = { ...normalizeState(state), storageRevision: lastRevision };
    let fallbackSaved = false;
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
      fallbackSaved = true;
    } catch {
    }
    try {
      const db = await openDatabase();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.oncomplete = resolve;
          tx.onerror = tx.onabort = () => reject(tx.error);
          tx.objectStore(STORE_NAME).put(payload, STATE_KEY);
        });
        return true;
      } finally {
        db.close();
      }
    } catch {
      return fallbackSaved;
    }
  });
  saveQueue = save.catch(() => {});
  return save;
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

export async function hashPin(pin, requireCrypto = false) {
  const text = `finplan-pin:${String(pin)}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  if (requireCrypto) throw new Error('Web Crypto tidak tersedia');
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}
