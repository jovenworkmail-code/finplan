import { computeMonthSummary } from './engine/cashflow.js';
import { todayIso } from './engine/format.js';
import { useState, useEffect, useRef } from 'preact/hooks';
import { FALLBACK_KEY, loadAppState, saveAppState, parseBackup, normalizeState, saveRecoverySnapshot, ensurePersistentStorage } from './store/db.js';
import { createDemoState, createEmptyState } from './store/defaults.js';
import { shareOrBackupJson } from './store/export.js';
import { Icon } from './components/Icons.jsx';
import { PinGate } from './components/PinGate.jsx';
import { HelpModal } from './components/HelpModal.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { MonthlyPage } from './pages/MonthlyPage.jsx';
import { PocketsPage } from './pages/PocketsPage.jsx';
import { DebtPage } from './pages/DebtPage.jsx';
import { TargetPage } from './pages/TargetPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

const TABS = [
  { id: 'home', label: 'Beranda', icon: 'home' },
  { id: 'monthly', label: 'Bulanan', icon: 'calendar' },
  { id: 'pockets', label: 'Kantong', icon: 'wallet' },
  { id: 'debt', label: 'Tagihan', icon: 'debt' },
  { id: 'target', label: 'Tabungan', icon: 'target' }
];

export function App() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState('home');
  const [tabDir, setTabDir] = useState('fade');
  const [unlocked, setUnlocked] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [storageStatus, setStorageStatus] = useState('checking');
  const [updateReady, setUpdateReady] = useState(false);
  const [importError, setImportError] = useState('');
  const [saveStatus, setSaveStatus] = useState('saved');
  const externalChange = useRef(false);
  const loadedState = useRef(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const importRef = useRef(null);
  const swipeRef = useRef(null);

  const navigateTab = (nextTab) => {
    if (nextTab === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const fromIdx = TABS.findIndex((t) => t.id === tab);
    const toIdx = TABS.findIndex((t) => t.id === nextTab);
    if (fromIdx >= 0 && toIdx >= 0) {
      setTabDir(toIdx > fromIdx ? 'right' : 'left');
    } else {
      setTabDir('fade');
    }
    setTab(nextTab);
  };

  const handleTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    const target = e.target;
    if (target && target.closest('.table-wrap, .pill-scroll, .modal-backdrop, .check-btn, input, select, textarea')) {
      swipeRef.current = null;
      return;
    }
    const t = e.touches[0];
    swipeRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e) => {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || !e.changedTouches.length) return;
    const idx = TABS.findIndex((t) => t.id === tab);
    if (idx < 0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.time;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4 || dt > 450) return;
    if (dx < 0 && idx < TABS.length - 1) {
      navigateTab(TABS[idx + 1].id);
    } else if (dx > 0 && idx > 0) {
      navigateTab(TABS[idx - 1].id);
    }
  };

  useEffect(() => {
    loadAppState().then((loaded) => {
      loadedState.current = loaded;
      setState(loaded);
      if (!loaded.settings.pinEnabled) {
        setUnlocked(true);
      }
    });
    ensurePersistentStorage().then(setStorageStatus);
    const onSwUpdate = () => setUpdateReady(true);
    const onExternalSave = (event) => {
      if (event.key !== FALLBACK_KEY) return;
      externalChange.current = true;
      setSaveStatus('conflict');
    };
    window.addEventListener('finplan-sw-update', onSwUpdate);
    window.addEventListener('storage', onExternalSave);
    return () => {
      window.removeEventListener('finplan-sw-update', onSwUpdate);
      window.removeEventListener('storage', onExternalSave);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!state || externalChange.current) return;
    document.documentElement.setAttribute('data-theme', state.settings.theme || 'dark');
    if (state === loadedState.current) return;
    let active = true;
    setSaveStatus('saving');
    saveAppState(state).then(
      (saved) => { if (active && !externalChange.current) setSaveStatus(saved ? 'saved' : 'error'); },
      () => { if (active && !externalChange.current) setSaveStatus('error'); }
    );
    return () => { active = false; };
  }, [state]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  const notify = (msg, onUndo = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ msg, onUndo });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, onUndo ? 4500 : 2400);
  };

  const updateState = (updater) => {
    if (externalChange.current) {
      notify('Data berubah di tab lain. Muat ulang sebelum mengedit.');
      return;
    }
    setState((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      const anchor = prev.settings.payLaterCashAnchor;
      if (next === prev || !anchor || anchor.needsConfirmation || anchor !== next.settings.payLaterCashAnchor ||
        (prev.months === next.months && prev.transactions === next.transactions && prev.recurring === next.recurring &&
          prev.debts === next.debts && prev.settings === next.settings && prev.payLaterPlatforms === next.payLaterPlatforms)) return next;
      const ym = todayIso().slice(0, 7);
      const actualNet = (state) => {
        const { receivedIncome, paidBillsTotal, unplannedTotal } = computeMonthSummary(state, ym);
        return receivedIncome - paidBillsTotal - unplannedTotal;
      };
      if (actualNet(prev) === actualNet(next)) return next;
      return { ...next, settings: { ...next.settings, payLaterCashAnchor: { ...anchor, needsConfirmation: true } } };
    });
  };

  const replaceState = (next, options = {}) => {
    if (externalChange.current) throw new Error('Data berubah di tab lain. Muat ulang sebelum mengimpor.');
    if (state.onboarded && !saveRecoverySnapshot(state) && !options.recovery) {
      throw new Error('Cadangan pemulihan gagal disimpan. Buat backup sebelum mengganti data.');
    }
    setUnlocked(!next.settings?.pinEnabled);
    setState(normalizeState(next));
  };

  if (!state) {
    return (
      <div class="pin-screen">
        <div class="brand-dot" style="width:48px;height:48px;font-size:22px;border-radius:14px">F</div>
        <div class="muted">Memuat FinPlan...</div>
      </div>
    );
  }

  if (state.settings.pinEnabled && state.settings.pinHash && !unlocked) {
    return <PinGate pinHash={state.settings.pinHash} onUnlock={() => setUnlocked(true)} />;
  }

  if (!state.onboarded) {
    return (
      <div class="app-shell" style="padding:calc(24px + var(--safe-top)) 16px calc(24px + var(--safe-bottom));justify-content:center;gap:16px">
        <div class="card card-hero" style="text-align:center;padding:24px 16px">
          <div class="brand-dot" style="width:54px;height:54px;font-size:24px;border-radius:16px;margin:0 auto 12px">F</div>
          <h1 style="margin:0 0 6px;font-size:22px">Selamat datang di FinPlan</h1>
          <div class="muted" style="color:#cbd5e1">
            Atur gaji, kantong bayar, cicilan utang, dan target tabungan langsung dari HP. 100% lokal dan privat di perangkatmu.
          </div>
        </div>
        <div class="card btn-stack">
          {importError && <div role="alert" class="banner-warn">{importError}</div>}
          <button
            type="button"
            class="btn primary full"
            onClick={() => replaceState({ ...createEmptyState('2027-01'), onboarded: true })}
          >
            Mulai dari Kosong
          </button>
          <button
            type="button"
            class="btn full"
            onClick={() => replaceState(createDemoState())}
          >
            Coba Data Contoh (Demo)
          </button>
          <button
            type="button"
            class="btn full"
            onClick={() => importRef.current?.click()}
          >
            Import Backup JSON Pribadi
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            style="display:none"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const parsed = parseBackup(await file.text());
                replaceState(parsed);
                notify('Data pribadi berhasil di-import');
              } catch {
                setImportError('File backup FinPlan tidak valid atau tidak dapat dibaca.');
              } finally {
                e.target.value = '';
              }
            }}
          />
        </div>
      </div>
    );
  }

  const backupOverdue = (() => {
    if (!state.settings.lastBackupAt) return true;
    const diffDays = (Date.now() - new Date(state.settings.lastBackupAt).getTime()) / 86400000;
    return diffDays >= 7;
  })();

  return (
    <div class="app-shell">
      <header class="topbar">
        <div class="brand" style="cursor:pointer" onClick={() => navigateTab('home')}>
          <div class="brand-dot">F</div>
          <span>FinPlan</span>
        </div>
        <div class="topbar-actions">
          <button
            type="button"
            class={`icon-btn ${helpOpen ? 'active' : ''}`}
            aria-label="Panduan"
            onClick={() => setHelpOpen(true)}
          >
            <Icon name="help" size={18} />
          </button>
          <button
            type="button"
            class={`icon-btn ${state.settings.privacyMode ? 'active' : ''}`}
            aria-label="Mode Privasi"
            onClick={() =>
              updateState((prev) => ({
                ...prev,
                settings: { ...prev.settings, privacyMode: !prev.settings.privacyMode }
              }))
            }
          >
            <Icon name={state.settings.privacyMode ? 'eye-off' : 'eye'} size={18} />
          </button>
          <button
            type="button"
            class={`icon-btn ${tab === 'settings' ? 'active' : ''}`}
            aria-label="Setelan"
            onClick={() => navigateTab(tab === 'settings' ? 'home' : 'settings')}
          >
            <Icon name="settings" size={18} />
          </button>
        </div>
      </header>

      <main class="main-content" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
        {saveStatus === 'conflict' && <div class="banner-warn" role="alert">
          <span>Data diperbarui di tab lain. Muat ulang untuk membaca versi terbaru.</span>
          <button class="btn sm" onClick={() => window.location.reload()}>Muat ulang data</button>
        </div>}
        {saveStatus === 'error' && <div class="banner-warn" role="alert">
          <span>Penyimpanan gagal. Ekspor backup sebelum menutup aplikasi.</span>
          <button class="btn sm" onClick={() => shareOrBackupJson(state)}>Backup</button>
        </div>}
        {updateReady && (
          <div class="banner-warn" style="background:var(--primary-bg);color:var(--primary)">
            <span>Versi baru FinPlan sudah siap.</span>
            <button
              type="button"
              class="btn sm primary"
              disabled={saveStatus !== 'saved'}
              onClick={() => {
                if (window.__finplanUpdateSW) {
                  window.__finplanUpdateSW();
                } else {
                  window.location.reload();
                }
              }}
            >
              Muat Ulang
            </button>
          </div>
        )}

        {backupOverdue && tab === 'home' && (
          <div class="banner-warn">
            <span>Belum backup 7 hari terakhir. Simpan cadangan ke perangkatmu.</span>
            <button
              type="button"
              class="btn sm"
              onClick={async () => {
                const res = await shareOrBackupJson(state);
                if (res === 'cancelled') return;
                updateState((p) => ({
                  ...p,
                  settings: { ...p.settings, lastBackupAt: new Date().toISOString() }
                }));
                notify(res === 'shared' ? 'Backup JSON dibagikan' : 'Backup JSON tersimpan');
              }}
            >
              Backup
            </button>
          </div>
        )}

        <div key={tab} class={`page-view swipe-${tabDir}`}>
          {tab === 'home' && <HomePage state={state} onUpdate={updateState} onNavigate={navigateTab} notify={notify} />}
          {tab === 'monthly' && <MonthlyPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'pockets' && <PocketsPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'debt' && <DebtPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'target' && <TargetPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'settings' && (
            <SettingsPage state={state} onUpdate={updateState} onReplaceState={replaceState} storageStatus={storageStatus} notify={notify} />
          )}
        </div>
      </main>

      <nav class="bottom-nav">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            data-tab={t.id}
            class={`nav-item ${tab === t.id ? 'active' : ''}`}
            onClick={() => navigateTab(t.id)}
          >
            <Icon name={t.icon} size={20} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      <HelpModal open={helpOpen} activeTab={tab} onClose={() => setHelpOpen(false)} />

      {toast && (
        <div class="toast" style="display:flex;align-items:center;gap:10px">
          <span>{toast.msg}</span>
          {toast.onUndo && (
            <button
              type="button"
              style="border:none;background:var(--primary);color:#fff;font-weight:800;font-size:11px;padding:3px 9px;border-radius:999px;cursor:pointer"
              onClick={() => {
                toast.onUndo();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
