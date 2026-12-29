import { useState, useEffect, useRef } from 'preact/hooks';
import { loadAppState, saveAppState, normalizeState } from './store/db.js';
import { createDemoState, createEmptyState } from './store/defaults.js';
import { exportBackupJson } from './store/export.js';
import { Icon } from './components/Icons.jsx';
import { PinGate } from './components/PinGate.jsx';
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
  { id: 'debt', label: 'Utang', icon: 'debt' },
  { id: 'target', label: 'Target', icon: 'target' }
];

export function App() {
  const [state, setState] = useState(null);
  const [tab, setTab] = useState('home');
  const [unlocked, setUnlocked] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const importRef = useRef(null);

  useEffect(() => {
    loadAppState().then((loaded) => {
      setState(loaded);
      if (!loaded.settings.pinEnabled) {
        setUnlocked(true);
      }
    });
  }, []);

  useEffect(() => {
    if (!state) return;
    document.documentElement.setAttribute('data-theme', state.settings.theme || 'dark');
    saveAppState(state);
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
    setState((prev) => (prev ? updater(prev) : prev));
  };

  const replaceState = (next) => {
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
        <div class="card list">
          <button
            type="button"
            class="btn primary full"
            onClick={() => replaceState({ ...createEmptyState('2027-01'), onboarded: true })}
          >
            Mulai dari Kosong
          </button>
          <button
            type="button"
            class="btn green full"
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
                const parsed = JSON.parse(await file.text());
                replaceState({ ...parsed, onboarded: true });
                notify('Data pribadi berhasil di-import');
              } catch {
                notify('File JSON tidak valid');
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
        <div class="brand" style="cursor:pointer" onClick={() => setTab('home')}>
          <div class="brand-dot">F</div>
          <span>FinPlan</span>
        </div>
        <div class="topbar-actions">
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
            onClick={() => setTab(tab === 'settings' ? 'home' : 'settings')}
          >
            <Icon name="settings" size={18} />
          </button>
        </div>
      </header>

      <main class="main-content">
        {backupOverdue && tab === 'home' && (
          <div class="banner-warn">
            <span>Belum backup 7 hari terakhir. Simpan cadangan ke perangkatmu.</span>
            <button
              type="button"
              class="btn sm"
              onClick={() => {
                exportBackupJson(state);
                updateState((p) => ({
                  ...p,
                  settings: { ...p.settings, lastBackupAt: new Date().toISOString() }
                }));
                notify('Backup JSON tersimpan');
              }}
            >
              Backup
            </button>
          </div>
        )}

        <div key={tab} class="page-view">
          {tab === 'home' && <HomePage state={state} onUpdate={updateState} onNavigate={setTab} notify={notify} />}
          {tab === 'monthly' && <MonthlyPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'pockets' && <PocketsPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'debt' && <DebtPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'target' && <TargetPage state={state} onUpdate={updateState} notify={notify} />}
          {tab === 'settings' && (
            <SettingsPage state={state} onUpdate={updateState} onReplaceState={replaceState} notify={notify} />
          )}
        </div>
      </main>

      <nav class="bottom-nav">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            class={`nav-item ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <Icon name={t.icon} size={20} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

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
