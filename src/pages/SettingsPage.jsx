import { useState, useRef } from 'preact/hooks';
import { createDemoState, createEmptyState } from '../store/defaults.js';
import { hashPin, normalizeState } from '../store/db.js';
import { exportBackupJson, exportYearCsv, exportYearExcel } from '../store/export.js';
import { parseYm, formatIDR } from '../engine/format.js';
import { Icon } from '../components/Icons.jsx';
import { Modal } from '../components/Modal.jsx';
import { ReportModal } from '../components/ReportModal.jsx';

export function SettingsPage({ state, onUpdate, onReplaceState, storageStatus = 'checking', notify }) {
  const fileRef = useRef(null);
  const { year } = parseYm(state.activeMonth);

  const [pinModal, setPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  const updateSettings = (patch) => {
    onUpdate((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch
      }
    }));
  };

  const handleBackup = () => {
    const now = new Date().toISOString();
    exportBackupJson(state);
    updateSettings({ lastBackupAt: now });
    notify('Backup JSON berhasil diunduh');
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const next = normalizeState({ ...parsed, onboarded: true });
      onReplaceState(next);
      notify('Data backup berhasil di-import');
    } catch {
      notify('File JSON tidak valid');
    } finally {
      e.target.value = '';
    }
  };

  const savePin = async (e) => {
    e.preventDefault();
    if (pinInput.length < 4 || pinInput !== pinConfirm) {
      notify('PIN minimal 4 digit dan harus cocok');
      return;
    }
    const h = await hashPin(pinInput);
    updateSettings({ pinEnabled: true, pinHash: h });
    setPinInput('');
    setPinConfirm('');
    setPinModal(false);
    notify('PIN kunci aplikasi diaktifkan');
  };

  const disablePin = () => {
    updateSettings({ pinEnabled: false, pinHash: '' });
    notify('PIN kunci dimatikan');
  };

  const addCategory = (e) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean) return;
    onUpdate((prev) => {
      const cur = prev.categories || [];
      if (cur.includes(clean)) return prev;
      return { ...prev, categories: [...cur, clean] };
    });
    setNewCatName('');
    notify(`Kategori "${clean}" ditambahkan`);
  };

  const removeCategory = (catName) => {
    onUpdate((prev) => ({
      ...prev,
      categories: (prev.categories || []).filter((c) => c !== catName)
    }));
  };

  const removePreset = (presetId) => {
    onUpdate((prev) => ({
      ...prev,
      presets: (prev.presets || []).filter((p) => p.id !== presetId)
    }));
  };

  return (
    <>
      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Gaji & Arus Kas Dasar</h3>
        </div>
        <div class="grid-2">
          <div class="field">
            <label>Gaji Pokok Bersih (Rp)</label>
            <input
              class="input"
              type="number"
              inputMode="numeric"
              value={state.settings.baseSalary || 0}
              onInput={(e) => updateSettings({ baseSalary: Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
          <div class="field">
            <label>Jadwal Gajian</label>
            <select
              class="select"
              value={state.settings.paydayMode || 'last_workday'}
              onChange={(e) => updateSettings({ paydayMode: e.target.value })}
            >
              <option value="last_workday">Hari kerja terakhir (Sen-Jum)</option>
              <option value="fixed">Tanggal tetap</option>
            </select>
          </div>
        </div>
        {(state.settings.paydayMode || 'last_workday') === 'fixed' && (
          <div class="field">
            <label>Tanggal Gajian Tetap (1-31)</label>
            <input
              class="input"
              type="number"
              min="1"
              max="31"
              value={state.settings.paydayDay || 31}
              onInput={(e) => updateSettings({ paydayDay: Math.max(1, Math.min(31, Number(e.target.value) || 31)) })}
            />
          </div>
        )}
        <div class="grid-2">
          <div class="field">
            <label>Gaji Baru (opsional)</label>
            <input
              class="input"
              type="number"
              inputMode="numeric"
              value={state.settings.newSalary || 0}
              onInput={(e) => updateSettings({ newSalary: Math.max(0, Number(e.target.value) || 0) })}
            />
          </div>
          <div class="field">
            <label>Mulai Bulan (YYYY-MM)</label>
            <input
              class="input"
              value={state.settings.salaryChangeMonth || ''}
              placeholder="2027-02"
              onInput={(e) => updateSettings({ salaryChangeMonth: e.target.value.trim() })}
            />
          </div>
        </div>
        <label class="row" style="font-size:13px;cursor:pointer">
          <input
            type="checkbox"
            checked={Boolean(state.settings.carryoverEnabled)}
            onChange={(e) => updateSettings({ carryoverEnabled: e.target.checked })}
          />
          Bawa sisa/minus bulan lalu ke bulan berikutnya (Carry-over)
        </label>
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Kategori Pengeluaran Lainnya</h3>
        </div>
        <div class="muted" style="margin-bottom:10px">
          Kategori ini dipakai untuk mencatat pengeluaran di luar rencana dan pos tambahan.
        </div>
        <form class="row" style="margin-bottom:10px" onSubmit={addCategory}>
          <input
            class="input"
            value={newCatName}
            onInput={(e) => setNewCatName(e.target.value)}
            placeholder="Tambah kategori (mis. Hobi, Kampus)"
          />
          <button type="submit" class="btn primary sm">Tambah</button>
        </form>
        <div class="row" style="flex-wrap:wrap;gap:6px">
          {(state.categories || []).map((cat) => (
            <span key={cat} class="pill blue" style="gap:6px">
              {cat}
              {(state.categories || []).length > 1 && (
                <button
                  type="button"
                  style="border:none;background:transparent;color:inherit;cursor:pointer;padding:0;font-weight:800"
                  onClick={() => removeCategory(cat)}
                  aria-label={`Hapus ${cat}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Kelola Tombol Preset 1-Tap</h3>
        </div>
        {(state.presets || []).length === 0 ? (
          <div class="muted">Belum ada preset. Tambah dari Beranda.</div>
        ) : (
          <div class="list">
            {(state.presets || []).map((p) => (
              <div key={p.id} class="list-item">
                <div class="item-body">
                  <div class="item-title">{p.name}</div>
                  <div class="item-sub">
                    {p.category || 'Di Luar Rencana'} {p.budgetEntryId ? '· Potong pos bulanan' : '· Di luar rencana'}
                  </div>
                </div>
                <div class="row">
                  <span class="item-amt">{formatIDR(p.amount, state.settings.privacyMode)}</span>
                  <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => removePreset(p.id)}>
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Tampilan & Privasi</h3>
        </div>
        <div class="list">
          <div class="row-between">
            <div>
              <div class="item-title">Tema Aplikasi</div>
              <div class="muted">Gelap nyaman di malam hari, terang untuk luar ruangan</div>
            </div>
            <button
              type="button"
              class="btn sm"
              onClick={() => updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })}
            >
              {state.settings.theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
            </button>
          </div>
          <div class="row-between">
            <div>
              <div class="item-title">Mode Privasi (Sensor Saldo)</div>
              <div class="muted">Sembunyikan semua nominal jadi Rp ••••••</div>
            </div>
            <button
              type="button"
              class={`btn sm ${state.settings.privacyMode ? 'primary' : ''}`}
              onClick={() => updateSettings({ privacyMode: !state.settings.privacyMode })}
            >
              {state.settings.privacyMode ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>
          <div class="row-between">
            <div>
              <div class="item-title">PIN Kunci Aplikasi</div>
              <div class="muted">Kunci lokal di perangkat saat aplikasi dibuka</div>
            </div>
            {state.settings.pinEnabled ? (
              <button type="button" class="btn sm danger" onClick={disablePin}>Matikan PIN</button>
            ) : (
              <button type="button" class="btn sm primary" onClick={() => setPinModal(true)}>Pasang PIN</button>
            )}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Backup, Import & Export</h3>
        </div>
        <div class="muted" style="margin-bottom:10px">
          Data tersimpan lokal di perangkat ini ({storageStatus === 'granted' ? 'penyimpanan permanen aktif' : 'mode standar'}). Backup terakhir: {state.settings.lastBackupAt ? state.settings.lastBackupAt.slice(0, 10) : 'Belum pernah'}.
        </div>
        <div class="grid-2" style="margin-bottom:8px">
          <button type="button" class="btn primary" onClick={handleBackup}>Backup JSON</button>
          <button type="button" class="btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
        </div>
        <button type="button" class="btn full" style="margin-bottom:8px" onClick={() => setReportOpen(true)}>
          Generate Report (PDF / Teks / Excel)
        </button>
        <div class="grid-2">
          <button type="button" class="btn" onClick={() => exportYearExcel(state, year)}>Export Excel {year}</button>
          <button type="button" class="btn" onClick={() => exportYearCsv(state, year)}>Export CSV {year}</button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          style="display:none"
          onChange={handleImportFile}
        />
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Mode Data</h3>
        </div>
        <div class="grid-2">
          <button
            type="button"
            class="btn"
            onClick={() => {
              onReplaceState(createDemoState());
              notify('Data contoh dimuat');
            }}
          >
            Muat Data Contoh
          </button>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              if (confirm('Hapus semua data di perangkat ini dan mulai dari kosong?')) {
                onReplaceState({ ...createEmptyState(state.activeMonth), onboarded: true });
                notify('Data direset ke kosong');
              }
            }}
          >
            Reset Kosong
          </button>
        </div>
      </div>

      <Modal open={pinModal} title="Pasang PIN Kunci (4-6 Digit)" onClose={() => setPinModal(false)}>
        <form onSubmit={savePin}>
          <div class="field">
            <label>PIN Baru</label>
            <input class="input" type="password" inputMode="numeric" maxLength="6" value={pinInput} onInput={(e) => setPinInput(e.target.value.replace(/\D/g, ''))} required />
          </div>
          <div class="field">
            <label>Ulangi PIN</label>
            <input class="input" type="password" inputMode="numeric" maxLength="6" value={pinConfirm} onInput={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))} required />
          </div>
          <button type="submit" class="btn primary full">Aktifkan PIN</button>
        </form>
      </Modal>
      <ReportModal
        open={reportOpen}
        state={state}
        initialScope="month"
        onClose={() => setReportOpen(false)}
        notify={notify}
      />
    </>
  );
}
