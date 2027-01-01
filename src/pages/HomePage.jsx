import { setPayLaterPaid } from '../engine/paylater.js';
import { useState } from 'preact/hooks';
import { computeMonthSummary, computeYearSummary } from '../engine/cashflow.js';
import { getNetSavingsForMonth } from '../engine/pockets.js';
import { computeDebtDashboard } from '../engine/debt.js';
import { simulateGoalScenarios } from '../engine/invest.js';
import { getUpcomingReminders } from '../engine/reminders.js';
import {
  formatIDR,
  formatCompactIDR,
  monthLabel,
  daysUntilPayday,
  todayIso,
  parseYm
} from '../engine/format.js';
import { Icon } from '../components/Icons.jsx';
import { BrandIcon, IconPicker } from '../components/BrandIcon.jsx';
import { Modal } from '../components/Modal.jsx';
import { ReminderModal } from '../components/ReminderModal.jsx';
import { useDragTick } from '../components/useDragTick.js';

export function HomePage({ state, onUpdate, onNavigate, notify }) {
  const ym = state.activeMonth;
  const hidden = state.settings.privacyMode;
  const summary = computeMonthSummary(state, ym);
  const debtDash = computeDebtDashboard(state.debts, ym, state.months);

  const { year } = parseYm(ym);
  const yearSummary = computeYearSummary(state, year);
  const activeGoal = (state.goals && state.goals[0]) || null;
  const goalContribs = yearSummary.months.map((m) => ({
    ym: m.ym,
    amount: getNetSavingsForMonth(state, m.ym, m.savingsAllocation)
  }));
  const goalSim = activeGoal ? simulateGoalScenarios(activeGoal, goalContribs) : null;

  const daysLeft = daysUntilPayday(
    state.settings.paydayDay || 31,
    new Date(),
    state.settings.paydayMode || 'last_workday'
  );
  const livingRemaining = summary.totalReceivedIncome > 0
    ? Math.max(0, Math.min(summary.currentCashBalance, summary.expenses.filter((e) => e.category === 'Biaya Hidup').reduce((sum, e) => sum + e.remainingBudget, 0)))
    : 0;
  const dailySafe = daysLeft > 0 ? Math.floor(livingRemaining / daysLeft) : livingRemaining;

  const markSalaryReceived = () => {
    const salaryEntry = summary.incomes.find((i) => i.source === 'salary');
    if (!salaryEntry) return;
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, incomeStates: {}, customItems: [], pocketTransfers: {} };
      const cur = (m.incomeStates && m.incomeStates[salaryEntry.id]) || {};
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            incomeStates: {
              ...(m.incomeStates || {}),
              [salaryEntry.id]: { ...cur, received: true }
            }
          }
        }
      };
    });
    notify(`Gaji ${monthLabel(ym)} ditandai sudah diterima`);
  };

  const [quickOpen, setQuickOpen] = useState(false);
  const [txName, setTxName] = useState('');
  const [txAmt, setTxAmt] = useState('');
  const [txCat, setTxCat] = useState((state.categories && state.categories[0]) || 'Di Luar Rencana');
  const [txCustomCat, setTxCustomCat] = useState('');
  const [txDate, setTxDate] = useState(todayIso().startsWith(ym) ? todayIso() : `${ym}-01`);
  const [txBudgetEntry, setTxBudgetEntry] = useState('');
  const [txStatus, setTxStatus] = useState('paid');
  const [txNote, setTxNote] = useState('');

  const [presetModal, setPresetModal] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [pName, setPName] = useState('');
  const [pAmt, setPAmt] = useState('');
  const [pCat, setPCat] = useState((state.categories && state.categories[0]) || 'Di Luar Rencana');
  const [pBudgetEntry, setPBudgetEntry] = useState('');
  const [pIcon, setPIcon] = useState('');

  const allCategories = Array.from(new Set([
    ...(state.categories || ['Di Luar Rencana', 'Lainnya']),
    'Biaya Hidup',
    'Rutin Wajib'
  ]));

  const addQuickTx = ({ name, amount, category = 'Di Luar Rencana', note = '', date = '', budgetEntryId = '', status = 'paid' }) => {
    const cleanAmt = Math.max(0, Number(amount) || 0);
    if (!name.trim() || cleanAmt <= 0) return;
    const finalCat = category.trim() || 'Di Luar Rencana';
    const finalDate = date && date.startsWith(ym) ? date : (todayIso().startsWith(ym) ? todayIso() : `${ym}-01`);
    const finalStatus = status === 'planned' || status === 'cancelled' ? status : 'paid';
    const txId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    onUpdate((prev) => {
      const prevCats = prev.categories || [];
      const nextCats = prevCats.includes(finalCat) ? prevCats : [...prevCats, finalCat];
      return {
        ...prev,
        categories: nextCats,
        transactions: [
          {
            id: txId,
            date: finalDate,
            name: name.trim(),
            amount: cleanAmt,
            category: finalCat,
            budgetEntryId: budgetEntryId || '',
            status: finalStatus,
            note: note.trim()
          },
          ...(prev.transactions || [])
        ]
      };
    });
    notify(`Tercatat: ${name} (${formatIDR(cleanAmt, hidden)})`, () => {
      onUpdate((prev) => ({
        ...prev,
        transactions: (prev.transactions || []).filter((t) => t.id !== txId)
      }));
    });
  };

  const cycleTxStatus = (tx) => {
    const prevStatus = tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid';
    const order = ['paid', 'planned', 'cancelled'];
    const nextStatus = order[(order.indexOf(prevStatus) + 1) % order.length];
    const labels = { paid: 'Sudah Dibayar', planned: 'Belum Dibayar', cancelled: 'Dibatalkan (Exclude)' };
    onUpdate((prev) => ({
      ...prev,
      transactions: (prev.transactions || []).map((t) => (t.id === tx.id ? { ...t, status: nextStatus } : t))
    }));
    notify(`Status "${tx.name}": ${labels[nextStatus]}`, () => {
      onUpdate((prev) => ({
        ...prev,
        transactions: (prev.transactions || []).map((t) => (t.id === tx.id ? { ...t, status: prevStatus } : t))
      }));
    });
  };

  const removeTx = (txId) => {
    onUpdate((prev) => ({
      ...prev,
      transactions: (prev.transactions || []).filter((t) => t.id !== txId)
    }));
    notify('Catatan dibatalkan');
  };

  const setPaid = (entryId, value) => {
    if (entryId.startsWith('paylater:')) {
      onUpdate((prev) => setPayLaterPaid(prev, ym, entryId, value));
      return;
    }
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const cur = m.itemStates?.[entryId] || {};
      if (Boolean(cur.paid) === Boolean(value)) return prev;
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            itemStates: {
              ...m.itemStates,
              [entryId]: { ...cur, paid: Boolean(value) }
            }
          }
        }
      };
    });
  };

  const homeBillDrag = useDragTick('home-bills', setPaid);

  const saveNewPreset = (e) => {
    e.preventDefault();
    const amt = Number(pAmt) || 0;
    if (!pName.trim() || amt <= 0) return;
    onUpdate((prev) => ({
      ...prev,
      presets: [
        ...(prev.presets || []),
        {
          id: `preset-${Date.now()}`,
          name: pName.trim(),
          amount: amt,
          category: pCat || 'Di Luar Rencana',
          budgetEntryId: pBudgetEntry || '',
          icon: pIcon || ''
        }
      ]
    }));
    setPName('');
    setPAmt('');
    setPBudgetEntry('');
    setPIcon('');
    setPresetModal(false);
    notify('Preset baru ditambahkan');
  };

  const actualGoalBalance = Number(activeGoal?.actualBalance) || 0;
  const goalProgress = activeGoal && activeGoal.targetAmount > 0
    ? Math.min(100, Math.round((actualGoalBalance / activeGoal.targetAmount) * 100))
    : 0;
  const billProgress = summary.totalBillsCount > 0
    ? Math.round((summary.paidCount / summary.totalBillsCount) * 100)
    : 0;
  const debtProgress = Math.round((debtDash.progressPct || 0) * 100);
  const expenseMap = new Map(summary.expenses.map((e) => [e.id, e]));
  const quickAmounts = [10000, 25000, 50000, 100000];
  const freeRatio = summary.discretionaryAllowance > 0
    ? summary.unplannedTotal / summary.discretionaryAllowance
    : 0;
  const freeOverLimit = summary.unplannedTotal > summary.discretionaryAllowance && summary.discretionaryAllowance > 0;
  const upcomingReminders = getUpcomingReminders(state);

  return (
    <>
      <div class="card card-hero">
        <div class="row-between">
          <span class="hero-label">Sisa Uang Real · {monthLabel(ym)}</span>
          <span class="pill blue">Gajian {daysLeft}h</span>
        </div>
        <div class="hero-amount">{formatIDR(summary.currentCashBalance, hidden)}</div>
        <div class="hero-meta">
          <span>
            Proyeksi akhir: <strong style={`color:${summary.projectedRemainder >= 0 ? 'var(--green)' : 'var(--red)'}`}>{formatIDR(summary.projectedRemainder, hidden)}</strong>
          </span>
          {summary.totalReceivedIncome > 0 && (
            <span>Aman/hari: <strong>{formatIDR(dailySafe, hidden)}</strong></span>
          )}
        </div>
        {summary.totalReceivedIncome === 0 && summary.pendingIncome > 0 && (
          <div class="hero-sub">
            <button
              type="button"
              class="pill amber"
              style="border:none;cursor:pointer"
              onClick={markSalaryReceived}
            >
              Belum gajian · Tap jika gaji masuk
            </button>
          </div>
        )}
      </div>

      <div class="stat-strip">
        <div class="stat-cell accent-sky" onClick={() => onNavigate('monthly')}>
          <div class="stat-label">Progres Tagihan</div>
          <div class="stat-val blue">{summary.paidCount} / {summary.totalBillsCount} lunas</div>
          <div class="muted">Sisa {formatCompactIDR(summary.unpaidBillsTotal, hidden)}</div>
          <div class="mini-progress">
            <div class="mini-progress-fill" style={`width:${billProgress}%`} />
          </div>
        </div>
        <div class="stat-cell accent-gold" onClick={() => onNavigate('debt')}>
          <div class="stat-label">Bebas Utang</div>
          <div class="stat-val gold">
            {debtDash.debtFreeMonth ? monthLabel(debtDash.debtFreeMonth) : 'Lunas'}
          </div>
          <div class="muted">Sisa {formatCompactIDR(debtDash.totalRemainingAll, hidden)}</div>
          <div class="mini-progress">
            <div class="mini-progress-fill green" style={`width:${debtProgress}%`} />
          </div>
        </div>
      </div>

      {upcomingReminders.length > 0 && (
        <div class="card">
          <div class="section-head" style="margin-bottom:8px">
            <h3 class="section-title">Pengingat Jatuh Tempo</h3>
            <button type="button" class="link-btn" onClick={() => setReminderOpen(true)}>Google Calendar</button>
          </div>
          <div class="list">
            {upcomingReminders.slice(0, 2).map((rem) => (
              <div key={rem.dateIso} class="list-item" style="cursor:pointer" onClick={() => onNavigate('monthly')}>
                <div class="item-body">
                  <div class="item-title">
                    Tgl {rem.day} {monthLabel(rem.ym)} · {rem.count} tagihan
                  </div>
                  <div class="item-sub">
                    {rem.items.slice(0, 3).map((x) => x.name).join(', ')}{rem.count > 3 ? `, +${rem.count - 3} lainnya` : ''}
                  </div>
                </div>
                <div class="item-right">
                  <div class="item-amt">{formatIDR(rem.totalAmount, hidden)}</div>
                  <span class={`pill ${rem.daysLeft <= 1 ? 'red' : 'amber'}`} style="margin-top:3px">
                    {rem.badge}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Catat Cepat</h3>
          <div class="row" style="gap:4px">
            <button type="button" class="link-btn muted-link" onClick={() => setPresetModal(true)}>+ Preset</button>
            <button
              type="button"
              class="link-btn"
              onClick={() => {
                setTxDate(todayIso().startsWith(ym) ? todayIso() : `${ym}-01`);
                setQuickOpen(true);
              }}
            >
              + Catat
            </button>
          </div>
        </div>
        <div class="preset-grid">
          {(state.presets || []).map((p) => {
            const linked = p.budgetEntryId ? expenseMap.get(p.budgetEntryId) : null;
            return (
              <button
                key={p.id}
                type="button"
                class="preset-btn"
                onClick={() =>
                  addQuickTx({
                    name: p.name,
                    amount: p.amount,
                    category: p.category || 'Di Luar Rencana',
                    budgetEntryId: p.budgetEntryId || '',
                    note: p.budgetEntryId ? 'Potong jatah bulanan' : 'Preset 1-tap'
                  })
                }
              >
                <span class="preset-name">{p.name}</span>
                <div class="preset-bottom">
                  <span class="preset-amt">{formatCompactIDR(p.amount, hidden)}</span>
                  {linked && (
                    <span class={`preset-sub ${linked.paid ? 'done' : ''}`}>
                      {linked.paid ? 'Lunas' : `Sisa ${formatCompactIDR(linked.remainingBudget, hidden)}`}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
        {freeRatio >= 0.8 && (
          <div class="banner-warn" style={`margin-top:10px;${freeOverLimit ? 'background:var(--red-bg);color:var(--red)' : ''}`}>
            <span>
              {freeOverLimit
                ? `Di Luar Rencana melebihi jatah Bebas Pakai (${formatIDR(summary.unplannedTotal - summary.discretionaryAllowance, hidden)}).`
                : `Uang Bebas Pakai terpakai ${Math.round(freeRatio * 100)}% (sisa ${formatIDR(summary.discretionaryRemaining, hidden)}).`}
            </span>
          </div>
        )}
        {summary.unplannedTotal > 0 && freeRatio < 0.8 && (
          <div class="muted" style="margin-top:8px">
            Pengeluaran di luar rencana bulan ini: <strong style="color:var(--amber)">{formatIDR(summary.unplannedTotal, hidden)}</strong>
          </div>
        )}
        {summary.transactions.length > 0 && (
          <div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px">
            <div class="muted" style="margin-bottom:6px;font-weight:700">Catatan Terakhir (tap status untuk ubah/batal)</div>
            <div class="list">
              {summary.transactions.slice(0, 3).map((tx) => {
                const st = tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid';
                const stLabel = st === 'planned' ? 'Belum Bayar' : st === 'cancelled' ? 'Batal' : 'Dibayar';
                return (
                  <div key={tx.id} class={`list-item ${st === 'cancelled' ? 'tx-cancelled' : ''}`} style="padding:8px 10px">
                    <div class="item-body">
                      <div class="item-title">{tx.name}</div>
                      <div class="item-sub">{tx.category}{tx.budgetEntryId ? ' · potong pos' : ''}</div>
                    </div>
                    <div class="row" style="gap:6px">
                      <button
                        type="button"
                        class={`tx-status-pill ${st}`}
                        onClick={() => cycleTxStatus(tx)}
                      >
                        {stLabel}
                      </button>
                      <span class="item-amt">{formatIDR(tx.amount, hidden)}</span>
                      <button type="button" class="icon-btn" style="width:24px;height:24px" onClick={() => removeTx(tx.id)} aria-label="Hapus catatan">
                        <Icon name="trash" size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Tagihan Terdekat</h3>
          <button type="button" class="link-btn" onClick={() => onNavigate('monthly')}>Semua ›</button>
        </div>
        {summary.unpaidList.length === 0 ? (
          <div class="muted">Semua tagihan bulan {monthLabel(ym)} sudah lunas.</div>
        ) : (
          <div class="list">
            {summary.unpaidList.slice(0, 3).map((item) => (
              <div key={item.id} class="list-item" {...homeBillDrag.bindRow(item.id)}>
                <button
                  type="button"
                  class="check-btn"
                  aria-label="Tandai lunas"
                  {...homeBillDrag.bindCheck(item.id, false)}
                />
                <BrandIcon name={item.name} category={item.category} icon={item.icon} size={28} />
                <div class="item-body">
                  <div class="item-title">{item.name}</div>
                  <div class="item-sub">{item.category} · Tgl {item.dueDay}</div>
                </div>
                <div class="item-right">
                  <div class="item-amt">{formatIDR(item.amount, hidden)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {activeGoal && goalSim && (
        <div class="card" onClick={() => onNavigate('target')}>
          <div class="row-between">
            <div>
              <div class="stat-label">{activeGoal.name} (Aktual)</div>
              <div class="stat-val green">{formatIDR(actualGoalBalance, hidden)}</div>
            </div>
            <span class={`pill ${goalProgress >= 100 ? 'green' : 'blue'}`}>{goalProgress}% terkumpul</span>
          </div>
          <div class="muted" style="margin-top:4px">
            Target: {formatIDR(activeGoal.targetAmount, hidden)} · Proyeksi akhir: {formatIDR(goalSim.selected.finalBalance, hidden)}
          </div>
          <div class="progress-track">
            <div class="progress-fill" style={`width:${goalProgress}%`} />
          </div>
        </div>
      )}

      <Modal open={quickOpen} title="Catat Pengeluaran Lainnya" onClose={() => setQuickOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const chosenCat = txCat === '__new__' ? txCustomCat.trim() || 'Di Luar Rencana' : txCat;
            addQuickTx({
              name: txName,
              amount: txAmt,
              category: chosenCat,
              date: txDate,
              budgetEntryId: txBudgetEntry,
              status: txStatus,
              note: txNote
            });
            setTxName('');
            setTxAmt('');
            setTxCustomCat('');
            setTxBudgetEntry('');
            setTxStatus('paid');
            setTxNote('');
            setQuickOpen(false);
          }}
        >
          <div class="field">
            <label>Keterangan Pengeluaran</label>
            <input class="input" value={txName} onInput={(e) => setTxName(e.target.value)} placeholder="Contoh: Tambal ban / Kopi / Kado" required />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Nominal (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={txAmt} onInput={(e) => setTxAmt(e.target.value)} placeholder="35000" required />
            </div>
            <div class="field">
              <label>Tanggal</label>
              <input class="input" type="date" value={txDate} onInput={(e) => setTxDate(e.target.value)} />
            </div>
          </div>
          <div class="field" style="margin-top:-4px">
            <div class="chip-row">
              {quickAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  class="chip-btn"
                  onClick={() => setTxAmt(String((Number(txAmt) || 0) + amt))}
                >
                  +{formatCompactIDR(amt).replace('Rp', '')}
                </button>
              ))}
              {Number(txAmt) > 0 && (
                <button type="button" class="chip-btn" onClick={() => setTxAmt('')}>Reset</button>
              )}
            </div>
            {Number(txAmt) > 0 && (
              <div class="amount-preview">Total: {formatIDR(Number(txAmt))}</div>
            )}
          </div>
          <div class="field">
            <label>Kategori</label>
            <select class="select" value={txCat} onChange={(e) => setTxCat(e.target.value)}>
              {allCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value="__new__">+ Buat kategori baru...</option>
            </select>
          </div>
          {txCat === '__new__' && (
            <div class="field">
              <label>Nama Kategori Baru</label>
              <input class="input" value={txCustomCat} onInput={(e) => setTxCustomCat(e.target.value)} placeholder="Contoh: Hobi / Kampus / Motor" required />
            </div>
          )}
          <div class="field">
            <label>Sifat Pengeluaran</label>
            <select class="select" value={txBudgetEntry} onChange={(e) => setTxBudgetEntry(e.target.value)}>
              <option value="">Di luar rencana (kurangi sisa akhir bulan)</option>
              {summary.expenses.map((exp) => (
                <option key={exp.id} value={exp.id}>Potong pos: {exp.name}</option>
              ))}
            </select>
          </div>
          <div class="field">
            <label>Status Catatan</label>
            <div class="tx-status-group" role="radiogroup" aria-label="Status catatan">
              {[
                { id: 'paid', label: 'Sudah Dibayar' },
                { id: 'planned', label: 'Belum Dibayar' },
                { id: 'cancelled', label: 'Dibatalkan' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={txStatus === opt.id}
                  class={`tx-status-opt ${opt.id} ${txStatus === opt.id ? 'active' : ''}`}
                  onClick={() => setTxStatus(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div class="field">
            <label>Catatan (opsional)</label>
            <input class="input" value={txNote} onInput={(e) => setTxNote(e.target.value)} placeholder="GoPay / Cash / Tunai" />
          </div>
          <button type="submit" class="btn primary full">Simpan Pengeluaran</button>
        </form>
      </Modal>

      <Modal open={presetModal} title="Tambah Tombol Preset 1-Tap" onClose={() => setPresetModal(false)}>
        <form onSubmit={saveNewPreset}>
          <div class="field">
            <label>Nama Preset</label>
            <input class="input" value={pName} onInput={(e) => setPName(e.target.value)} placeholder="Contoh: Kopi / Parkir" required />
          </div>
          <div class="field">
            <label>Nominal (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={pAmt} onInput={(e) => setPAmt(e.target.value)} placeholder="15000" required />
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
      <ReminderModal
        open={reminderOpen}
        state={state}
        onClose={() => setReminderOpen(false)}
        notify={notify}
      />
    </>
  );
}
