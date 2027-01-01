import { computeMonthSummary } from '../engine/cashflow.js';
import { payLaterBudget } from '../engine/paylater.js';
import { useState } from 'preact/hooks';
import { computePockets } from '../engine/pockets.js';
import { addMonths, formatIDR, formatPercent, monthLabel } from '../engine/format.js';
import { Icon } from '../components/Icons.jsx';
import { Modal } from '../components/Modal.jsx';
import { useDragTick } from '../components/useDragTick.js';

export function PocketsPage({ state, onUpdate, notify }) {
  const ym = state.activeMonth;
  const hidden = state.settings.privacyMode;
  const data = computePockets(state, ym);
  const bills = payLaterBudget(state, computeMonthSummary(state, ym));

  const POCKET_COLORS = ['#14b8a6', '#f59e0b', '#38bdf8', '#a78bfa', '#f472b6'];

  const [editModal, setEditModal] = useState(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editAmt, setEditAmt] = useState('');
  const [editScope, setEditScope] = useState('all');
  const [editDeduct, setEditDeduct] = useState(true);
  const [editColor, setEditColor] = useState('#14b8a6');
  const [addModal, setAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAmt, setNewAmt] = useState('');
  const [newScope, setNewScope] = useState('month_only');
  const [newDeduct, setNewDeduct] = useState(true);
  const [newColor, setNewColor] = useState('#f59e0b');
  const [advanceModal, setAdvanceModal] = useState(false);
  const [advanceInput, setAdvanceInput] = useState('');
  const [reconOpen, setReconOpen] = useState(false);

  const actualBalances = (state.months?.[ym]?.actualBalances) || {};

  const setActualPocketBalance = (pocketId, rawVal) => {
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const cur = m.actualBalances || {};
      const nextMap = { ...cur };
      if (rawVal === '') {
        delete nextMap[pocketId];
      } else {
        nextMap[pocketId] = Math.max(0, Number(rawVal) || 0);
      }
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            actualBalances: nextMap
          }
        }
      };
    });
  };

  const saveAdvance = (e) => {
    e.preventDefault();
    const val = Math.max(0, Number(advanceInput) || 0);
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            discretionaryAdvance: val
          }
        }
      };
    });
    setAdvanceModal(false);
    notify(val > 0 ? `Tarik duluan ${formatIDR(val, hidden)} aktif (potong bulan depan)` : 'Tarik duluan dibatalkan');
  };

  const setTransfer = (pocketId, value) => {
    const pocket = data.pockets.find((p) => p.id === pocketId);
    if (value && (!pocket || pocket.amount > data.mainPocketRemaining || data.totalReceivedIncome <= 0)) {
      notify('Dana diterima belum cukup untuk transfer');
      return;
    }
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const cur = Boolean(m.pocketTransfers?.[pocketId]);
      if (cur === Boolean(value)) return prev;
      const current = computePockets(prev, ym);
      const amount = current.pockets.find((p) => p.id === pocketId)?.amount;
      if (value && (amount == null || amount > current.mainPocketRemaining || current.totalReceivedIncome <= 0)) return prev;
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            pocketTransfers: { ...(m.pocketTransfers || {}), [pocketId]: Boolean(value) },
            pocketTransferAmounts: { ...(m.pocketTransferAmounts || {}), [pocketId]: value ? amount : null }
          }
        }
      };
    });
  };

  const pocketDrag = useDragTick('pockets-transfer', setTransfer);

  const updateDiscretionary = (field, val) => {
    onUpdate((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        [field]: val
      }
    }));
  };

  const saveEditPocket = (e) => {
    e.preventDefault();
    if (!editModal || !editName.trim()) return;
    onUpdate((prev) => ({
      ...prev,
      pockets: prev.pockets.map((p) => {
        if (p.id !== editModal.id) return p;
        const base = {
          ...p,
          name: editName.trim(),
          type: editType.trim() || p.type,
          note: editNote.trim(),
          color: editColor || p.color
        };
        if (p.role === 'custom') {
          base.fixedAmount = Math.max(0, Number(editAmt) || 0);
          base.targetMonth = editScope === 'month_only' ? ym : '';
          base.deductFromSavings = Boolean(editDeduct);
        }
        return base;
      })
    }));
    setEditModal(null);
    notify('Kantong diperbarui');
  };

  const addCustomPocket = (e) => {
    e.preventDefault();
    const amt = Number(newAmt) || 0;
    if (!newName.trim() || amt <= 0) return;
    const isMonthOnly = newScope === 'month_only';
    onUpdate((prev) => ({
      ...prev,
      pockets: [
        ...prev.pockets,
        {
          id: `pkt-${Date.now()}`,
          name: newName.trim(),
          type: 'Kantong Penyisihan',
          role: 'custom',
          fixedAmount: amt,
          targetMonth: isMonthOnly ? ym : '',
          deductFromSavings: Boolean(newDeduct),
          color: newColor || '#f59e0b',
          note: isMonthOnly ? `Khusus ${monthLabel(ym)}` : 'Penyisihan rutin bulanan'
        }
      ]
    }));
    setNewName('');
    setNewAmt('');
    setNewScope('month_only');
    setNewDeduct(true);
    setAddModal(false);
    notify('Kantong baru ditambahkan');
  };

  const removeCustomPocket = (id) => {
    onUpdate((prev) => ({
      ...prev,
      pockets: prev.pockets.filter((p) => p.id !== id)
    }));
  };

  const copyAmount = async (amount, name) => {
    const raw = String(Math.round(amount || 0));
    try {
      await navigator.clipboard.writeText(raw);
      notify(`Disalin ${formatIDR(amount, hidden)} (${name})`);
    } catch {
      notify(`Nominal ${name}: ${raw}`);
    }
  };

  const activePockets = data.pockets.filter((p) => p.amount > 0);
  const donePockets = activePockets.filter((p) => p.transferred).length;
  const transferPct = activePockets.length > 0 ? Math.round((donePockets / activePockets.length) * 100) : 100;

  return (
    <>
      <div class="month-bar">
        <button
          type="button"
          class="icon-btn"
          onClick={() => onUpdate((p) => ({ ...p, activeMonth: addMonths(p.activeMonth, -1) }))}
        >
          <Icon name="chev-left" size={18} />
        </button>
        <div class="month-bar-label">Kantong · {monthLabel(ym)}</div>
        <button
          type="button"
          class="icon-btn"
          onClick={() => onUpdate((p) => ({ ...p, activeMonth: addMonths(p.activeMonth, 1) }))}
        >
          <Icon name="chev-right" size={18} />
        </button>
      </div>

      {state.payLaterPlatforms?.length > 0 && <div class="card pl-stack">
        <div class="row-between"><strong>Cadangan PayLater</strong><b>{formatIDR(bills.reserve, hidden)}</b></div>
        <div class="muted">Belum dicadangkan {formatIDR(bills.uncovered, hidden)} · Ubah di Tagihan → PayLater.</div>
      </div>}
      <div class="card card-hero hero-pocket">
        <div class="row-between">
          <span class="hero-label">Sisa di Kantong Utama</span>
          <span class={`pill ${data.totalReceivedIncome === 0 ? 'amber' : data.allTransferred ? 'green' : 'purple'}`}>
            {data.totalReceivedIncome === 0
              ? 'Menunggu Pemasukan'
              : data.allTransferred
                ? 'Semua Ditransfer'
                : 'Belum Selesai'}
          </span>
        </div>
        <div class="hero-amount">{formatIDR(data.mainPocketRemaining, hidden)}</div>
        <div class="hero-sub">
          <span class="pill blue">Diterima: {formatIDR(data.totalReceivedIncome, hidden)}</span>
          {data.pendingIncome > 0 && (
            <span class="pill">Rencana: {formatIDR(data.totalIncome, hidden)}</span>
          )}
          <span class="pill green">Sudah pindah: {formatIDR(data.totalTransferred, hidden)}</span>
          {data.unallocated > 0 && (
            <span class="pill purple">Buffer kas: {formatIDR(data.unallocated, hidden)}</span>
          )}
        </div>
        <div class="progress-track">
          <div class="progress-fill" style={`width:${transferPct}%`} />
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <div>
            <h3 class="section-title">Transfer Hari Gajian</h3>
            <div class="muted">{donePockets}/{activePockets.length} selesai · tap ikon salin untuk Bank Jago</div>
          </div>
          <button type="button" class="link-btn" onClick={() => setAddModal(true)}>+ Kantong</button>
        </div>
        <div class="list">
          {data.pockets.map((p) => (
            <div
              key={p.id}
              class={`list-item pocket-item ${p.transferred ? 'paid' : ''}`}
              style={`--pocket-c:${p.color || '#38bdf8'}`}
              {...pocketDrag.bindRow(p.id)}
            >
              <div class="pocket-bar" style={`background:${p.color || '#38bdf8'}`} />
              <button
                type="button"
                class={`check-btn ${p.transferred ? 'checked' : ''}`}
                aria-label={`Transfer ${p.name}`}
                aria-pressed={p.transferred}
                {...pocketDrag.bindCheck(p.id, p.transferred)}
              >
                {p.transferred && <Icon name="check" size={14} />}
              </button>
              <div
                class="item-body"
                style="cursor:pointer"
                onClick={() => {
                  setEditModal(p);
                  setEditName(p.name);
                  setEditType(p.type || '');
                  setEditNote(p.note || '');
                  setEditAmt(String(p.fixedAmount || p.amount || 0));
                  setEditScope(p.targetMonth ? 'month_only' : 'all');
                  setEditDeduct(Boolean(p.deductFromSavings));
                  setEditColor(p.color || '#14b8a6');
                }}
              >
                <div class="item-title">{p.name}</div>
                <div class="item-sub">{p.type} · {p.note}</div>
                {p.role === 'savings' && p.extra && p.amount > 0 && (
                  <div class="item-sub" style="color:var(--green);margin-top:4px">
                    PU ({Math.round(p.extra.mmPct * 100)}%): {formatIDR(p.extra.mmAmount, hidden)} · Saham ({Math.round(p.extra.eqPct * 100)}%): {formatIDR(p.extra.eqAmount, hidden)}
                  </div>
                )}
                {p.role === 'discretionary' && p.extra && (p.extra.spent > 0 || p.extra.advance > 0 || p.extra.repayment > 0) && (
                  <div class="item-sub" style="color:var(--amber);margin-top:4px">
                    {p.extra.spent > 0 ? `Di luar rencana: ${formatIDR(p.extra.spent, hidden)} · Sisa ${formatIDR(p.extra.remaining, hidden)}` : ''}
                    {p.extra.advance > 0 ? `${p.extra.spent > 0 ? ' · ' : ''}Tarik duluan +${formatIDR(p.extra.advance, hidden)}` : ''}
                    {p.extra.repayment > 0 ? `${p.extra.spent > 0 || p.extra.advance > 0 ? ' · ' : ''}Potongan bulan lalu -${formatIDR(p.extra.repayment, hidden)}` : ''}
                  </div>
                )}
              </div>
              <div class="row">
                <div class="item-right">
                  <div class="item-amt">{formatIDR(p.amount, hidden)}</div>
                </div>
                {p.amount > 0 && (
                  <button
                    type="button"
                    class="icon-btn"
                    style="width:28px;height:28px"
                    aria-label={`Salin nominal ${p.name}`}
                    onClick={() => copyAmount(p.amount, p.name)}
                  >
                    <Icon name="copy" size={14} />
                  </button>
                )}
                {p.role === 'custom' && (
                  <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => removeCustomPocket(p.id)}>
                    <Icon name="trash" size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <div>
            <h3 class="section-title">Aturan Uang Bebas Pakai</h3>
            <div class="muted">{formatPercent(state.settings.discretionaryPct, 0)} sisa bersih · potong Di Luar Rencana dulu</div>
          </div>
          {!data.beforeSavingsStart && (
            <button
              type="button"
              class="link-btn"
              onClick={() => {
                setAdvanceInput(data.discretionaryAdvance ? String(data.discretionaryAdvance) : '');
                setAdvanceModal(true);
              }}
            >
              Tarik Duluan
            </button>
          )}
        </div>
        {(data.discretionaryAdvance > 0 || data.advanceRepayment > 0) && (
          <div class="row" style="flex-wrap:wrap;gap:6px;margin-bottom:12px">
            {data.discretionaryAdvance > 0 && (
              <span class="pill amber">
                Tarik duluan: +{formatIDR(data.discretionaryAdvance, hidden)} (potong bulan depan)
              </span>
            )}
            {data.advanceRepayment > 0 && (
              <span class="pill green">
                Kembali ke Tabungan: -{formatIDR(data.advanceRepayment, hidden)}
              </span>
            )}
          </div>
        )}
        <div class="grid-2">
          <div class="field" style="margin-bottom:0">
            <label>Persentase (%)</label>
            <input
              class="input"
              type="number"
              min="0"
              max="100"
              value={Math.round((state.settings.discretionaryPct || 0) * 100)}
              onInput={(e) => updateDiscretionary('discretionaryPct', Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100)}
            />
          </div>
          <div class="field" style="margin-bottom:0">
            <label>Batas Maks / Bln (Rp)</label>
            <input
              class="input"
              type="number"
              inputMode="numeric"
              value={state.settings.discretionaryMax || 0}
              onInput={(e) => updateDiscretionary('discretionaryMax', Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        </div>
      </div>

      <div class="card">
        <button type="button" class="collapse-btn" onClick={() => setReconOpen((v) => !v)}>
          <div>
            <h3 class="section-title">Cocokkan Saldo Bank Jago</h3>
            <div class="muted">Cek selisih saldo asli di kantong vs catatan bulan ini</div>
          </div>
          <Icon name={reconOpen ? 'chev-up' : 'chev-down'} size={18} />
        </button>
        {reconOpen && (
          <div style="margin-top:12px">
            <div class="list">
              {activePockets.map((p) => {
                const expected = p.role === 'discretionary' && p.extra ? p.extra.remaining : p.amount;
                const hasVal = Object.prototype.hasOwnProperty.call(actualBalances, p.id);
                const actualVal = hasVal ? actualBalances[p.id] : '';
                const diff = hasVal ? actualVal - expected : null;
                return (
                  <div key={p.id} class="recon-row">
                    <div class="row-between" style="margin-bottom:6px">
                      <div>
                        <div class="item-title">{p.name}</div>
                        <div class="item-sub">Seharusnya: {formatIDR(expected, hidden)}</div>
                      </div>
                      {diff !== null && (
                        <span class={`pill ${diff === 0 ? 'green' : diff < 0 ? 'red' : 'amber'}`}>
                          {diff === 0 ? 'Cocok' : `${diff > 0 ? '+' : ''}${formatIDR(diff, hidden)}`}
                        </span>
                      )}
                    </div>
                    <input
                      class="input"
                      type="number"
                      inputMode="numeric"
                      value={actualVal}
                      placeholder="Isi saldo asli di Bank Jago"
                      onInput={(e) => setActualPocketBalance(p.id, e.target.value)}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <Modal open={Boolean(editModal)} title="Ubah Info Kantong" onClose={() => setEditModal(null)}>
        <form onSubmit={saveEditPocket}>
          <div class="field">
            <label>Nama Kantong</label>
            <input class="input" value={editName} onInput={(e) => setEditName(e.target.value)} required />
          </div>
          <div class="field">
            <label>Jenis Kantong</label>
            <input class="input" value={editType} onInput={(e) => setEditType(e.target.value)} placeholder="Kantong Bayar / Nabung / Penyisihan" />
          </div>
          {editModal?.role === 'custom' && (
            <>
              <div class="field">
                <label>Nominal (Rp)</label>
                <input class="input" type="number" inputMode="numeric" value={editAmt} onInput={(e) => setEditAmt(e.target.value)} required />
              </div>
              <div class="field">
                <label>Berlaku Untuk</label>
                <select class="select" value={editScope} onChange={(e) => setEditScope(e.target.value)}>
                  <option value="month_only">Bulan {monthLabel(ym)} saja</option>
                  <option value="all">Semua bulan</option>
                </select>
              </div>
              <label class="pl-check-row">
                <input type="checkbox" checked={editDeduct} onChange={(e) => setEditDeduct(e.target.checked)} />
                Potong otomatis dari jatah Tabungan bulan ini
              </label>
            </>
          )}
          <div class="field">
            <label>Warna Kantong</label>
            <div class="row" style="gap:8px">
              {POCKET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Warna ${c}`}
                  class={`color-swatch ${editColor === c ? 'active' : ''}`}
                  style={`background:${c}`}
                  onClick={() => setEditColor(c)}
                />
              ))}
            </div>
          </div>
          <div class="field">
            <label>Catatan</label>
            <input class="input" value={editNote} onInput={(e) => setEditNote(e.target.value)} />
          </div>
          <button type="submit" class="btn primary full">Simpan Perubahan</button>
        </form>
      </Modal>

      <Modal open={addModal} title="Tambah Kantong Khusus / Penyisihan" onClose={() => setAddModal(false)}>
        <form onSubmit={addCustomPocket}>
          <div class="field">
            <label>Nama Kantong</label>
            <input class="input" value={newName} onInput={(e) => setNewName(e.target.value)} placeholder="Contoh: Penyisihan Tagihan Maret" required />
          </div>
          <div class="field">
            <label>Nominal (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={newAmt} onInput={(e) => setNewAmt(e.target.value)} placeholder="600000" required />
          </div>
          <div class="field">
            <label>Berlaku Untuk</label>
            <select class="select" value={newScope} onChange={(e) => setNewScope(e.target.value)}>
              <option value="month_only">Bulan {monthLabel(ym)} saja</option>
              <option value="all">Semua bulan</option>
            </select>
          </div>
          <label class="pl-check-row">
            <input type="checkbox" checked={newDeduct} onChange={(e) => setNewDeduct(e.target.checked)} />
            Potong otomatis dari jatah Tabungan bulan ini
          </label>
          <div class="field">
            <label>Warna Kantong</label>
            <div class="row" style="gap:8px">
              {POCKET_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Warna ${c}`}
                  class={`color-swatch ${newColor === c ? 'active' : ''}`}
                  style={`background:${c}`}
                  onClick={() => setNewColor(c)}
                />
              ))}
            </div>
          </div>
          <button type="submit" class="btn primary full">Tambah Kantong</button>
        </form>
      </Modal>
      <Modal open={advanceModal} title={`Tarik Duluan (${monthLabel(ym)})`} onClose={() => setAdvanceModal(false)}>
        <form onSubmit={saveAdvance}>
          <div class="muted" style="margin-bottom:12px">
            Pinjam dari Tabungan bulan ini ke Uang Bebas Pakai (maks {formatIDR(data.maxAdvanceAvailable, hidden)}). Otomatis memotong Uang Bebas Pakai bulan berikutnya untuk dikembalikan ke Tabungan (0% bunga).
          </div>
          <div class="field">
            <label>Nominal Tarik Duluan (Rp)</label>
            <input
              class="input"
              type="number"
              inputMode="numeric"
              min="0"
              max={data.maxAdvanceAvailable}
              value={advanceInput}
              onInput={(e) => setAdvanceInput(e.target.value)}
              placeholder="200000"
            />
          </div>
          <div class="row">
            {data.discretionaryAdvance > 0 && (
              <button
                type="button"
                class="btn full"
                onClick={() => setAdvanceInput('0')}
              >
                Reset Rp0
              </button>
            )}
            <button type="submit" class="btn primary full">Simpan</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
