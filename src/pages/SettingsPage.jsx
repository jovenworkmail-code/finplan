import { useState, useRef } from 'preact/hooks';
import { createDemoState, createEmptyState } from '../store/defaults.js';
import { hashPin, parseBackup, readRecoverySnapshot } from '../store/db.js';
import { shareOrBackupJson, exportYearCsv, exportYearExcel } from '../store/export.js';
import { computeMonthSummary } from '../engine/cashflow.js';
import { parseYm, formatIDR, formatCompactIDR } from '../engine/format.js';
import { Icon } from '../components/Icons.jsx';
import { BrandIcon, IconPicker } from '../components/BrandIcon.jsx';
import { Modal } from '../components/Modal.jsx';
import { ReportModal } from '../components/ReportModal.jsx';
import { ReminderModal } from '../components/ReminderModal.jsx';

export function SettingsPage({
  state,
  onUpdate,
  onReplaceState,
  storageStatus = 'checking',
  cloudUser = null,
  syncState = { status: 'idle', lastSyncedAt: '', error: '' },
  authBusy = false,
  onGoogleSignIn,
  onGoogleSignOut,
  onManualSync,
  notify
}) {
  const fileRef = useRef(null);
  const { year } = parseYm(state.activeMonth);
  const summary = computeMonthSummary(state, state.activeMonth);

  const [section, setSection] = useState('menu');
  const [pinModal, setPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);

  const [salModal, setSalModal] = useState(false);
  const [editingSalId, setEditingSalId] = useState(null);
  const [sStart, setSStart] = useState(state.activeMonth);
  const [sEnd, setSEnd] = useState('');
  const [sAmt, setSAmt] = useState('');
  const [sNote, setSNote] = useState('');

  const [recModal, setRecModal] = useState(false);
  const [editingRecId, setEditingRecId] = useState(null);
  const [rName, setRName] = useState('');
  const [rCat, setRCat] = useState('Rutin Wajib');
  const [rMode, setRMode] = useState('fixed');
  const [rAmt, setRAmt] = useState('');
  const [rDue, setRDue] = useState('10');
  const [rDueConfirmed, setRDueConfirmed] = useState(true);
  const [rStart, setRStart] = useState(state.activeMonth);
  const [rEnd, setREnd] = useState('');
  const [rIcon, setRIcon] = useState('');

  const [presetModal, setPresetModal] = useState(false);
  const [editingPresetId, setEditingPresetId] = useState(null);
  const [pName, setPName] = useState('');
  const [pAmt, setPAmt] = useState('');
  const [pCat, setPCat] = useState('Biaya Hidup');
  const [pBudgetEntry, setPBudgetEntry] = useState('');
  const [pIcon, setPIcon] = useState('');

  const allCategories = Array.from(new Set([
    'Utang & Cicilan',
    'Rutin Wajib',
    'Biaya Hidup',
    'Dana Darurat',
    ...(state.categories || [])
  ]));

  const updateSettings = (patch) => {
    onUpdate((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch
      }
    }));
  };

  const handleBackup = async () => {
    const res = await shareOrBackupJson(state);
    if (res === 'cancelled') return;
    const now = new Date().toISOString();
    updateSettings({ lastBackupAt: now });
    notify(res === 'shared' ? 'Backup JSON dibagikan' : 'Backup JSON berhasil diunduh');
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const next = parseBackup(text);
      if (!confirm(`Pulihkan backup ${next.activeMonth} dengan ${next.transactions.length} transaksi dan ${next.debts.length} catatan utang? Data aktif diganti.`)) return;
      onReplaceState(next);
      notify('Data backup berhasil di-import');
    } catch (error) {
      notify(error instanceof SyntaxError ? 'File JSON tidak valid' : error.message);
    } finally {
      e.target.value = '';
    }
  };

  const savePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pinInput) || pinInput !== pinConfirm) {
      notify('PIN harus 4 sampai 6 digit dan cocok');
      return;
    }
    let h;
    try {
      h = await hashPin(pinInput, true);
    } catch {
      notify('PIN memerlukan koneksi lokal yang aman atau HTTPS');
      return;
    }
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

  const openNewRec = () => {
    setEditingRecId(null);
    setRName('');
    setRCat('Rutin Wajib');
    setRMode('fixed');
    setRAmt('');
    setRDue('10');
    setRDueConfirmed(true);
    setRStart(state.activeMonth);
    setREnd('');
    setRIcon('');
    setRecModal(true);
  };

  const openEditRec = (r) => {
    setEditingRecId(r.id);
    setRName(r.name || '');
    setRCat(r.category || 'Rutin Wajib');
    setRMode(r.mode || 'fixed');
    setRAmt(String(r.mode === 'per_day' ? (r.dailyAmount || 0) : (r.amount || 0)));
    setRDue(String(r.dueDay || 10));
    setRDueConfirmed(typeof r.dueConfirmed === 'boolean' ? r.dueConfirmed : Boolean(r.dueDay && Number(r.dueDay) !== 1));
    setRStart(r.startMonth || state.activeMonth);
    setREnd(r.endMonth || '');
    setRIcon(r.icon || '');
    setRecModal(true);
  };

  const saveRec = (e) => {
    e.preventDefault();
    const amt = Math.max(0, Number(rAmt) || 0);
    if (!rName.trim() || amt <= 0) return;
    const base = {
      name: rName.trim(),
      category: rCat,
      mode: rMode,
      dueDay: Math.max(1, Math.min(31, Number(rDue) || 10)),
      dueConfirmed: Boolean(rDueConfirmed),
      startMonth: rStart.trim() || state.activeMonth,
      endMonth: rEnd.trim() || '',
      icon: rIcon || ''
    };
    if (rMode === 'per_day') {
      base.dailyAmount = amt;
      delete base.amount;
    } else {
      base.amount = amt;
      delete base.dailyAmount;
    }
    if (editingRecId) {
      onUpdate((prev) => ({
        ...prev,
        recurring: (prev.recurring || []).map((x) => (x.id === editingRecId ? { ...x, ...base } : x))
      }));
      notify('Pos rutin diperbarui');
    } else {
      onUpdate((prev) => ({
        ...prev,
        recurring: [...(prev.recurring || []), { id: `rec-${Date.now()}`, ...base }]
      }));
      notify('Pos rutin baru ditambahkan');
    }
    setRecModal(false);
  };

  const removeRec = (id, name) => {
    if (!confirm(`Hapus pos rutin "${name}" untuk semua bulan?`)) return;
    onUpdate((prev) => ({
      ...prev,
      recurring: (prev.recurring || []).filter((x) => x.id !== id)
    }));
    notify('Pos rutin dihapus');
  };

  const openEditPreset = (p) => {
    setEditingPresetId(p.id);
    setPName(p.name || '');
    setPAmt(String(p.amount || 0));
    setPCat(p.category || 'Biaya Hidup');
    setPBudgetEntry(p.budgetEntryId || '');
    setPIcon(p.icon || '');
    setPresetModal(true);
  };

  const openNewPreset = () => {
    setEditingPresetId(null);
    setPName('');
    setPAmt('');
    setPCat((state.categories && state.categories[0]) || 'Di Luar Rencana');
    setPBudgetEntry('');
    setPIcon('');
    setPresetModal(true);
  };

  const savePreset = (e) => {
    e.preventDefault();
    const amt = Math.max(0, Number(pAmt) || 0);
    if (!pName.trim() || amt <= 0) return;
    const payload = {
      name: pName.trim(),
      amount: amt,
      category: pCat || 'Di Luar Rencana',
      budgetEntryId: pBudgetEntry || '',
      icon: pIcon || ''
    };
    if (editingPresetId) {
      onUpdate((prev) => ({
        ...prev,
        presets: (prev.presets || []).map((x) => (x.id === editingPresetId ? { ...x, ...payload } : x))
      }));
      notify('Preset diperbarui');
    } else {
      onUpdate((prev) => ({
        ...prev,
        presets: [...(prev.presets || []), { id: `preset-${Date.now()}`, ...payload }]
      }));
      notify('Preset ditambahkan');
    }
    setPresetModal(false);
  };

  const removePreset = (presetId) => {
    onUpdate((prev) => ({
      ...prev,
      presets: (prev.presets || []).filter((p) => p.id !== presetId)
    }));
  };

  const openNewSalaryLine = () => {
    setEditingSalId(null);
    setSStart(state.activeMonth);
    setSEnd('');
    setSAmt('');
    setSNote('');
    setSalModal(true);
  };

  const openEditSalaryLine = (line) => {
    setEditingSalId(line.id);
    setSStart(line.startMonth || state.activeMonth);
    setSEnd(line.endMonth || '');
    setSAmt(String(line.amount || 0));
    setSNote(line.note || '');
    setSalModal(true);
  };

  const saveSalaryLine = (e) => {
    e.preventDefault();
    const amt = Math.max(0, Number(sAmt) || 0);
    if (!sStart.trim() || amt <= 0) return;
    const payload = {
      startMonth: sStart.trim(),
      endMonth: sEnd.trim(),
      amount: amt,
      note: sNote.trim()
    };
    const curLines = state.settings.salaryLines || [];
    const nextLines = editingSalId
      ? curLines.map((l) => (l.id === editingSalId ? { ...l, ...payload } : l))
      : [...curLines, { id: `sal-${Date.now()}`, ...payload }];
    nextLines.sort((a, b) => String(a.startMonth || '').localeCompare(String(b.startMonth || '')));
    updateSettings({ salaryLines: nextLines, salaryLinesMigrated: true });
    setSalModal(false);
    notify(editingSalId ? 'Baris gaji diperbarui' : 'Baris gaji ditambahkan');
  };

  const removeSalaryLine = (id) => {
    const nextLines = (state.settings.salaryLines || []).filter((l) => l.id !== id);
    updateSettings({ salaryLines: nextLines, salaryLinesMigrated: true });
    notify('Baris gaji dihapus');
  };

  const openSection = (id) => {
    setSection(id);
    window.scrollTo(0, 0);
  };

  const menuItems = [
    {
      id: 'salary',
      icon: 'wallet',
      title: 'Gaji & Arus Kas',
      sub: `${(state.settings.salaryLines || []).length} periode gaji · ${(state.settings.paydayMode || 'last_workday') === 'last_workday' ? 'Hari kerja terakhir' : `Tgl ${state.settings.paydayDay || 31}`}`
    },
    {
      id: 'recurring',
      icon: 'calendar',
      title: 'Pos Rutin & Preset 1-Tap',
      sub: `${(state.recurring || []).length} pos rutin · ${(state.presets || []).length} preset`
    },
    {
      id: 'categories',
      icon: 'target',
      title: 'Kategori Pengeluaran',
      sub: `${(state.categories || []).length} kategori kustom`
    },
    {
      id: 'appearance',
      icon: 'eye',
      title: 'Tampilan & Keamanan',
      sub: `${state.settings.theme === 'light' ? 'Mode terang' : 'Mode gelap'} · ${state.settings.pinEnabled ? 'PIN aktif' : 'Tanpa PIN'}`
    },
    {
      id: 'data',
      icon: 'settings',
      title: 'Sync Cloud, Laporan & Backup',
      sub: cloudUser
        ? `Google Sync: ${cloudUser.email}`
        : `Backup: ${state.settings.lastBackupAt ? state.settings.lastBackupAt.slice(0, 10) : 'Belum pernah'}`
    }
  ];

  const syncLabel = !cloudUser
    ? 'Belum terhubung'
    : syncState.status === 'synced'
      ? 'Tersinkronisasi'
      : syncState.status === 'syncing'
        ? 'Menyinkronkan...'
        : syncState.status === 'offline'
          ? 'Offline · menunggu sinyal'
          : syncState.status === 'conflict'
            ? 'Perlu pilih versi data'
            : 'Gagal sinkronisasi';

  const syncCard = (
    <div class="card pl-stack">
      <div class="row-between">
        <h3 class="section-title">Sync Akun Google</h3>
        <span class={`pl-badge ${!cloudUser ? 'muted' : syncState.status === 'synced' ? 'green' : syncState.status === 'error' ? 'red' : 'amber'}`}>
          {syncLabel}
        </span>
      </div>
      {cloudUser ? (
        <>
          <div class="sync-user-row">
            {cloudUser.photoURL ? (
              <img class="sync-avatar" src={cloudUser.photoURL} alt="" referrerPolicy="no-referrer" />
            ) : (
              <div class="sync-avatar-fallback">{(cloudUser.displayName || 'G')[0].toUpperCase()}</div>
            )}
            <div class="item-body">
              <div class="item-title">{cloudUser.displayName}</div>
              <div class="item-sub">
                {cloudUser.email}
                {syncState.lastSyncedAt ? ` · ${syncState.lastSyncedAt.slice(0, 16).replace('T', ' ')}` : ''}
              </div>
            </div>
          </div>
          {syncState.error && <div class="pl-notice">{syncState.error}</div>}
          <div class="grid-2">
            <button type="button" class="btn primary" disabled={authBusy || syncState.status === 'syncing'} onClick={onManualSync}>
              Sync Sekarang
            </button>
            <button type="button" class="btn" disabled={authBusy} onClick={onGoogleSignOut}>
              Keluar
            </button>
          </div>
        </>
      ) : (
        <>
          <div class="muted">
            Sinkronkan data otomatis antar HP dan laptop dengan akun Google. Tetap 100% bisa dipakai saat offline.
          </div>
          <button type="button" class="btn primary full" disabled={authBusy} onClick={onGoogleSignIn}>
            {authBusy ? 'Menghubungkan Google...' : 'Masuk dengan Google'}
          </button>
        </>
      )}
    </div>
  );

  const sectionTitles = {
    salary: 'Gaji & Arus Kas',
    recurring: 'Pos Rutin & Preset',
    categories: 'Kategori Pengeluaran',
    appearance: 'Tampilan & Keamanan',
    data: 'Laporan, Backup & Data'
  };

  return (
    <>
      {section === 'menu' ? (
        <>
          {syncCard}
          <div class="card">
          <div class="section-head" style="margin-bottom:8px">
            <h3 class="section-title">Setelan</h3>
            <span class="muted">Pilih menu</span>
          </div>
          <div class="list">
            {menuItems.map((m) => (
              <button
                key={m.id}
                type="button"
                class="settings-menu-row"
                onClick={() => openSection(m.id)}
              >
                <span class="settings-menu-icon">
                  <Icon name={m.icon} size={18} />
                </span>
                <div class="item-body">
                  <div class="item-title">{m.title}</div>
                  <div class="item-sub">{m.sub}</div>
                </div>
                <Icon name="chev-right" size={18} />
              </button>
            ))}
          </div>
        </div>
        </>
      ) : (
        <div key={section} class="page-view swipe-right">
          <div class="settings-back-bar">
            <button type="button" class="link-btn" style="padding-left:0" onClick={() => openSection('menu')}>
              <Icon name="chev-left" size={17} /> Setelan
            </button>
            <span class="settings-back-title">{sectionTitles[section]}</span>
          </div>

          {section === 'salary' && (
            <>
              <div class="card">
                <div class="section-head">
                  <div>
                    <h3 class="section-title">Jadwal & Riwayat Gaji</h3>
                    <div class="muted">Daftar periode gaji (tap baris untuk edit)</div>
                  </div>
                  <button type="button" class="link-btn" onClick={openNewSalaryLine}>+ Baris</button>
                </div>
                {(state.settings.salaryLines || []).length === 0 ? (
                  <div class="muted">Belum ada baris gaji. Tap + Baris untuk menambahkan.</div>
                ) : (
                  <div class="list">
                    {(state.settings.salaryLines || []).map((line) => (
                      <div key={line.id} class="list-item">
                        <div class="item-body" style="cursor:pointer" onClick={() => openEditSalaryLine(line)}>
                          <div class="item-title">
                            {line.startMonth || '-'} s/d {line.endMonth || 'Seterusnya'}
                          </div>
                          <div class="item-sub">{line.note || 'Gaji bersih bulanan'}</div>
                        </div>
                        <div class="row">
                          <span class="item-amt">{formatIDR(line.amount, state.settings.privacyMode)}</span>
                          <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => removeSalaryLine(line.id)}>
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
                  <h3 class="section-title">Jadwal Gajian & Tabungan</h3>
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label>Jadwal Gajian</label>
                    <select
                      class="select"
                      value={state.settings.paydayMode || 'last_workday'}
                      onChange={(e) => updateSettings({ paydayMode: e.target.value })}
                    >
                      <option value="last_workday">Hari kerja terakhir</option>
                      <option value="fixed">Tanggal tetap</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Mulai Tabungan</label>
                    <input
                      class="input"
                      value={state.settings.savingsStartMonth || ''}
                      placeholder="2027-02"
                      onInput={(e) => updateSettings({ savingsStartMonth: e.target.value.trim() })}
                    />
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
                <label class="row" style="font-size:13px;cursor:pointer;margin-top:4px">
                  <input
                    type="checkbox"
                    checked={Boolean(state.settings.carryoverEnabled)}
                    onChange={(e) => updateSettings({ carryoverEnabled: e.target.checked })}
                  />
                  Bawa sisa/minus bulan lalu ke bulan berikutnya (Carry-over)
                </label>
              </div>
            </>
          )}

          {section === 'recurring' && (
            <>
              <div class="card">
                <div class="section-head">
                  <div>
                    <h3 class="section-title">Pos Pengeluaran Rutin</h3>
                    <div class="muted">Tap item untuk ubah nominal, jatuh tempo, atau periode</div>
                  </div>
                  <button type="button" class="link-btn" onClick={openNewRec}>+ Rutin</button>
                </div>
                {(state.recurring || []).length === 0 ? (
                  <div class="muted">Belum ada pos rutin.</div>
                ) : (
                  <div class="list">
                    {(state.recurring || []).map((r) => (
                      <div key={r.id} class="list-item">
                        <BrandIcon name={r.name} category={r.category} icon={r.icon} size={28} />
                        <div class="item-body" style="cursor:pointer" onClick={() => openEditRec(r)}>
                          <div class="item-title">{r.name}</div>
                          <div class="item-sub">
                            {r.category} · {r.mode === 'per_day' ? `${formatIDR(r.dailyAmount || 0, state.settings.privacyMode)}/hari` : r.mode === 'periodic' ? `Tiap ${r.intervalMonths || 3} bln` : 'Tetap/bln'} · Mulai {r.startMonth || '-'}
                          </div>
                        </div>
                        <div class="row">
                          <span class="item-amt">
                            {formatCompactIDR(r.mode === 'per_day' ? (r.dailyAmount || 0) : (r.amount || 0), state.settings.privacyMode)}
                          </span>
                          <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => removeRec(r.id, r.name)}>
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
                  <div>
                    <h3 class="section-title">Tombol Preset 1-Tap</h3>
                    <div class="muted">Tap preset untuk edit nominal atau tautan pos</div>
                  </div>
                  <button type="button" class="link-btn" onClick={openNewPreset}>+ Preset</button>
                </div>
                {(state.presets || []).length === 0 ? (
                  <div class="muted">Belum ada preset.</div>
                ) : (
                  <div class="list">
                    {(state.presets || []).map((p) => (
                      <div key={p.id} class="list-item">
                        <BrandIcon name={p.name} category={p.category} icon={p.icon} size={28} />
                        <div class="item-body" style="cursor:pointer" onClick={() => openEditPreset(p)}>
                          <div class="item-title">{p.name}</div>
                          <div class="item-sub">
                            {p.category || 'Di Luar Rencana'} {p.budgetEntryId ? '· Potong pos' : '· Di luar rencana'}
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
            </>
          )}

          {section === 'categories' && (
            <div class="card">
              <div class="muted" style="margin-bottom:12px">
                Kategori ini dipakai untuk mencatat pengeluaran di luar rencana dan pos tambahan.
              </div>
              <form class="row" style="margin-bottom:12px" onSubmit={addCategory}>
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
          )}

          {section === 'appearance' && (
            <div class="card">
              <div class="list">
                <div class="list-item">
                  <div class="item-body">
                    <div class="item-title">Tema Aplikasi</div>
                    <div class="item-sub">Gelap nyaman di malam hari, terang abu lembut untuk luar ruangan</div>
                  </div>
                  <button
                    type="button"
                    class="btn sm"
                    onClick={() => updateSettings({ theme: state.settings.theme === 'dark' ? 'light' : 'dark' })}
                  >
                    {state.settings.theme === 'dark' ? 'Terang' : 'Gelap'}
                  </button>
                </div>
                <div class="list-item">
                  <div class="item-body">
                    <div class="item-title">Tampilan Pengeluaran</div>
                    <div class="item-sub">Pilih tampilan kartu 2 kolom (tap lunas) atau daftar biasa</div>
                  </div>
                  <button
                    type="button"
                    class="btn sm"
                    onClick={() => updateSettings({ expenseView: (state.settings.expenseView || 'card') === 'card' ? 'list' : 'card' })}
                  >
                    {(state.settings.expenseView || 'card') === 'card' ? 'Card' : 'List'}
                  </button>
                </div>
                <div class="list-item">
                  <div class="item-body">
                    <div class="item-title">Mode Privasi (Sensor Saldo)</div>
                    <div class="item-sub">Sembunyikan semua nominal jadi Rp ••••••</div>
                  </div>
                  <button
                    type="button"
                    class={`btn sm ${state.settings.privacyMode ? 'primary' : ''}`}
                    onClick={() => updateSettings({ privacyMode: !state.settings.privacyMode })}
                  >
                    {state.settings.privacyMode ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>
                <div class="list-item">
                  <div class="item-body">
                    <div class="item-title">PIN Kunci Aplikasi</div>
                    <div class="item-sub">Kunci lokal di perangkat saat aplikasi dibuka</div>
                  </div>
                  {state.settings.pinEnabled ? (
                    <button type="button" class="btn sm danger" onClick={disablePin}>Matikan</button>
                  ) : (
                    <button type="button" class="btn sm primary" onClick={() => setPinModal(true)}>Pasang</button>
                  )}
                </div>
              </div>
            </div>
          )}

          {section === 'data' && (
            <>
              {syncCard}
              <div class="card">
                <div class="section-head">
                  <h3 class="section-title">Backup & Laporan</h3>
                </div>
                <div class="muted" style="margin-bottom:12px">
                  Data tersimpan lokal ({storageStatus === 'granted' ? 'penyimpanan permanen aktif' : 'mode standar'}). Backup terakhir: {state.settings.lastBackupAt ? state.settings.lastBackupAt.slice(0, 10) : 'Belum pernah'}.
                </div>
                <div class="grid-2" style="margin-bottom:8px">
                  <button type="button" class="btn primary" onClick={handleBackup}>Backup / Share</button>
                  <button type="button" class="btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
                </div>
                <button type="button" class="btn full" onClick={() => {
                  try {
                    const snapshot = readRecoverySnapshot();
                    if (confirm('Pulihkan snapshot sebelum penggantian data terakhir?')) onReplaceState(snapshot, { recovery: true });
                  } catch (error) { notify(error.message); }
                }}>Pulihkan snapshot lokal</button>
                <button type="button" class="btn full" style="margin-bottom:8px" onClick={() => setReportOpen(true)}>
                  Generate Report (PDF / Teks / Excel)
                </button>
                <button type="button" class="btn full" style="margin-bottom:8px" onClick={() => setReminderOpen(true)}>
                  Reminder Google Calendar (H-7 / H-3 / H-1)
                </button>
                <div class="grid-2">
                  <button type="button" class="btn" onClick={() => exportYearExcel(state, year)}>Excel {year}</button>
                  <button type="button" class="btn" onClick={() => exportYearCsv(state, year)}>CSV {year}</button>
                </div>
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
                      try {
                        onReplaceState(createDemoState());
                        notify('Data contoh dimuat');
                      } catch (error) { notify(error.message); }
                    }}
                  >
                    Data Contoh
                  </button>
                  <button
                    type="button"
                    class="btn danger"
                    onClick={() => {
                      if (confirm('Hapus semua data di perangkat ini dan mulai dari kosong?')) {
                        try {
                          onReplaceState({ ...createEmptyState(state.activeMonth), onboarded: true });
                          notify('Data direset ke kosong');
                        } catch (error) { notify(error.message); }
                      }
                    }}
                  >
                    Reset Kosong
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        style="display:none"
        onChange={handleImportFile}
      />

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

      <Modal open={recModal} title={editingRecId ? 'Edit Pos Rutin' : 'Tambah Pos Rutin'} onClose={() => setRecModal(false)}>
        <form onSubmit={saveRec}>
          <div class="field">
            <label>Nama Pos</label>
            <input class="input" value={rName} onInput={(e) => setRName(e.target.value)} placeholder="Contoh: WiFi / UKT / Bensin" required />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Kategori</label>
              <select class="select" value={rCat} onChange={(e) => setRCat(e.target.value)}>
                {allCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div class="field">
              <label>Tipe Hitung</label>
              <select class="select" value={rMode} onChange={(e) => setRMode(e.target.value)}>
                <option value="fixed">Tetap / Bulan</option>
                <option value="per_day">Per Hari</option>
              </select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>{rMode === 'per_day' ? 'Tarif / Hari (Rp)' : 'Nominal / Bln (Rp)'}</label>
              <input class="input" type="number" inputMode="numeric" value={rAmt} onInput={(e) => setRAmt(e.target.value)} required />
            </div>
            <div class="field">
              <label>Tgl Jatuh Tempo</label>
              <input class="input" type="number" min="1" max="31" value={rDue} onInput={(e) => setRDue(e.target.value)} />
            </div>
          </div>
          {rCat !== 'Biaya Hidup' && rCat !== 'Dana Darurat' && (
            <label class="pl-check-row">
              <input type="checkbox" checked={rDueConfirmed} onChange={(e) => setRDueConfirmed(e.target.checked)} />
              Tanggal jatuh tempo sudah pasti
            </label>
          )}
          <div class="grid-2">
            <div class="field">
              <label>Mulai (YYYY-MM)</label>
              <input class="input" value={rStart} onInput={(e) => setRStart(e.target.value)} placeholder="2027-01" />
            </div>
            <div class="field">
              <label>Berakhir (opsional)</label>
              <input class="input" value={rEnd} onInput={(e) => setREnd(e.target.value)} placeholder="Kosong = terus" />
            </div>
          </div>
          <IconPicker value={rIcon} onChange={setRIcon} name={rName} category={rCat} />
          <button type="submit" class="btn primary full">Simpan Pos Rutin</button>
        </form>
      </Modal>

      <Modal open={presetModal} title={editingPresetId ? 'Edit Preset 1-Tap' : 'Tambah Preset 1-Tap'} onClose={() => setPresetModal(false)}>
        <form onSubmit={savePreset}>
          <div class="field">
            <label>Nama Preset</label>
            <input class="input" value={pName} onInput={(e) => setPName(e.target.value)} placeholder="Contoh: Bensin / Kopi" required />
          </div>
          <div class="field">
            <label>Nominal (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={pAmt} onInput={(e) => setPAmt(e.target.value)} required />
          </div>
          <div class="field">
            <label>Kategori</label>
            <select class="select" value={pCat} onChange={(e) => setPCat(e.target.value)}>
              {allCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div class="field">
            <label>Sifat Preset</label>
            <select class="select" value={pBudgetEntry} onChange={(e) => setPBudgetEntry(e.target.value)}>
              <option value="">Di luar rencana</option>
              {summary.expenses.map((exp) => (
                <option key={exp.id} value={exp.id}>Potong pos: {exp.name}</option>
              ))}
            </select>
          </div>
          <IconPicker value={pIcon} onChange={setPIcon} name={pName} category={pCat} />
          <button type="submit" class="btn primary full">Simpan Preset</button>
        </form>
      </Modal>

      <Modal open={salModal} title={editingSalId ? 'Edit Baris Gaji' : 'Tambah Baris Gaji'} onClose={() => setSalModal(false)}>
        <form onSubmit={saveSalaryLine}>
          <div class="grid-2">
            <div class="field">
              <label>Mulai Bulan (YYYY-MM)</label>
              <input class="input" value={sStart} onInput={(e) => setSStart(e.target.value)} placeholder="2027-01" required />
            </div>
            <div class="field">
              <label>Berakhir (opsional)</label>
              <input class="input" value={sEnd} onInput={(e) => setSEnd(e.target.value)} placeholder="Kosong = terus" />
            </div>
          </div>
          <div class="field">
            <label>Nominal Gaji Bersih (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={sAmt} onInput={(e) => setSAmt(e.target.value)} placeholder="6100000" required />
          </div>
          <div class="field">
            <label>Catatan (opsional)</label>
            <input class="input" value={sNote} onInput={(e) => setSNote(e.target.value)} placeholder="Contoh: Gaji Awal / Naik Gaji" />
          </div>
          <button type="submit" class="btn primary full">Simpan Baris Gaji</button>
        </form>
      </Modal>

      <ReportModal
        open={reportOpen}
        state={state}
        initialScope="month"
        onClose={() => setReportOpen(false)}
        notify={notify}
      />

      <ReminderModal
        open={reminderOpen}
        state={state}
        onClose={() => setReminderOpen(false)}
        notify={notify}
      />
    </>
  );
}
