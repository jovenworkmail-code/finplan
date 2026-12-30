import { PayLaterCenter } from '../components/PayLater.jsx';
import { useState } from 'preact/hooks';
import { computeDebtDashboard, computeLimitRestored, simulateNewLoan } from '../engine/debt.js';
import { formatIDR, formatPercent, monthLabel, addMonths } from '../engine/format.js';
import { Icon } from '../components/Icons.jsx';
import { BrandIcon, IconPicker } from '../components/BrandIcon.jsx';
import { Modal } from '../components/Modal.jsx';
import { ReminderModal } from '../components/ReminderModal.jsx';

export function DebtPage({ state, onUpdate, notify }) {
  const ym = state.activeMonth;
  const hidden = state.settings.privacyMode;
  const [panel, setPanel] = useState(state.payLaterPlatforms?.length ? 'paylater' : 'loan');
  const dash = computeDebtDashboard(state.debts, ym, state.months);
  const cashLoans = state.debts.filter((d) => d.debtKind === 'cashLoan');
  const unknown = state.debts.filter((d) => !d.debtKind || d.debtKind === 'unclassified').length;
  const cashDash = computeDebtDashboard(cashLoans, ym, state.months);
  const completedMonthly = cashDash.items.filter((item) => item.remainingInstallments === 0)
    .reduce((total, item) => total + item.monthlyInstallment, 0);

  const providers = Array.from(new Set((state.debts || []).map((d) => d.provider || 'Lainnya')));
  const defaultProv = providers.includes('GoPay Pinjam') ? 'GoPay Pinjam' : '';
  const [provFilter, setProvFilter] = useState(defaultProv);
  const restored = computeLimitRestored(state.debts, ym, provFilter);

  const [calcOpen, setCalcOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [calcPrincipal, setCalcPrincipal] = useState('1780000');
  const [calcTenor, setCalcTenor] = useState('1');
  const [calcProvisi, setCalcProvisi] = useState('1');
  const [calcUpfront, setCalcUpfront] = useState('3.87');
  const [calcInterest, setCalcInterest] = useState('1.54');
  const [calcFee, setCalcFee] = useState('4.69');
  const [calcVat, setCalcVat] = useState('11');

  const sim = simulateNewLoan({
    principal: Number(calcPrincipal) || 0,
    tenor: Number(calcTenor) || 1,
    provisiPct: Number(calcProvisi) || 0,
    upfrontFeePct: Number(calcUpfront) || 0,
    monthlyInterestPct: Number(calcInterest) || 0,
    monthlyFeePct: Number(calcFee) || 0,
    vatPct: Number(calcVat) || 0
  });

  const [addModal, setAddModal] = useState(false);
  const [editingDebtId, setEditingDebtId] = useState(null);
  const [dName, setDName] = useState('');
  const [dProv, setDProv] = useState('GoPay Pinjam');
  const [dPrincipal, setDPrincipal] = useState('');
  const [dMonthly, setDMonthly] = useState('');
  const [dTenor, setDTenor] = useState('3');
  const [dStart, setDStart] = useState(ym);
  const [dDue, setDDue] = useState('1');
  const [dDueConfirmed, setDDueConfirmed] = useState(true);
  const [dKind, setDKind] = useState('cashLoan');
  const [dIcon, setDIcon] = useState('');

  const openNewDebt = () => {
    setEditingDebtId(null);
    setDName('');
    setDProv('GoPay Pinjam');
    setDPrincipal('');
    setDMonthly('');
    setDTenor('3');
    setDStart(ym);
    setDDue('1');
    setDDueConfirmed(true);
    setDIcon('');
    setDKind('cashLoan');
    setAddModal(true);
  };

  const openEditDebt = (d) => {
    setEditingDebtId(d.id);
    setDName(d.name || '');
    setDProv(d.provider || 'Lainnya');
    setDPrincipal(String(d.principal || 0));
    setDMonthly(String(d.monthlyInstallment || 0));
    setDTenor(String(d.tenor || 1));
    setDStart(d.startMonth || ym);
    setDDue(String(d.dueDay || 1));
    setDDueConfirmed(typeof d.dueConfirmed === 'boolean' ? d.dueConfirmed : Boolean(d.dueDay && Number(d.dueDay) !== 1));
    setDIcon(d.icon || '');
    setDKind(d.debtKind || 'unclassified');
    setAddModal(true);
  };

  const saveDebt = (e) => {
    e.preventDefault();
    const monthly = Number(dMonthly) || 0;
    const tenor = Math.max(1, Number(dTenor) || 1);
    if (!dName.trim() || monthly <= 0) return;
    const payload = {
      name: dName.trim(),
      provider: dProv.trim() || 'Lainnya',
      principal: Number(dPrincipal) || 0,
      monthlyInstallment: monthly,
      tenor,
      startMonth: dStart.trim() || ym,
      dueDay: Math.max(1, Math.min(31, Number(dDue) || 1)),
      dueConfirmed: Boolean(dDueConfirmed),
      debtKind: dKind,
      icon: dIcon || ''
    };
    if (editingDebtId) {
      onUpdate((prev) => ({
        ...prev,
        debts: (prev.debts || []).map((item) => (item.id === editingDebtId ? { ...item, ...payload } : item))
      }));
      notify('Pinjaman diperbarui');
    } else {
      onUpdate((prev) => ({
        ...prev,
        debts: [
          ...(prev.debts || []),
          {
            id: `debt-${Date.now()}`,
            ...payload,
            principal: payload.principal || monthly * tenor,
            paidCount: 0
          }
        ]
      }));
      notify('Pinjaman ditambahkan');
    }
    setEditingDebtId(null);
    setDName('');
    setDPrincipal('');
    setDMonthly('');
    setAddModal(false);
  };

  const removeDebt = (id) => {
    onUpdate((prev) => ({
      ...prev,
      debts: (prev.debts || []).filter((d) => d.id !== id)
    }));
    notify('Pinjaman dihapus');
  };

  const timelineMonths = [0, 1, 2, 3, 4, 5].map((offset) => {
    const m = addMonths(ym, offset);
    const r = computeLimitRestored(state.debts, m, '');
    return { ym: m, total: r.totalPayment };
  });
  const maxTimeline = Math.max(1, ...timelineMonths.map((t) => t.total));

  return (
    <>
      <div class="seg-control" aria-label="Jenis kewajiban">
        <button class={`seg-btn ${panel === 'paylater' ? 'active' : ''}`} onClick={() => setPanel('paylater')}>PayLater</button>
        <button class={`seg-btn ${panel === 'loan' ? 'active' : ''}`} onClick={() => setPanel('loan')}>Pinjaman</button>
      </div>
      {panel === 'paylater' ? <PayLaterCenter state={state} onUpdate={onUpdate} notify={notify} /> : <>
      <div class="card pl-stack">
        <h3 class="section-title">Bebas pinjaman tunai</h3>
        {unknown > 0 && <div class="muted">{unknown} catatan lama perlu ditinjau. Atur jenisnya di daftar pinjaman.</div>}
        {cashLoans.length > 0 && <div class="row-between"><span>Sisa pinjaman tunai</span><strong>{formatIDR(cashDash.totalRemainingAll, hidden)}</strong></div>}
        {cashLoans.length > 0 && completedMonthly > 0 && <div class="muted">
          Cicilan tunai yang sudah lunas sebelumnya membebani {formatIDR(completedMonthly, hidden)} per bulan.
          Atur alokasi tabungan pada pengaturan kapasitas di Beranda.
        </div>}
        {unknown === 0 && cashDash.totalRemainingAll === 0 ? <div class="pill green">Tidak ada kewajiban pinjaman tunai</div> :
          cashDash.debtFreeMonth && <div class="muted">Jadwal selesai {monthLabel(cashDash.debtFreeMonth)}. Status lunas mengikuti pembayaran aktual.</div>}
      </div>
      <div class="card card-hero hero-debt">
        <div class="row-between">
          <span class="hero-label">Target selesai kontrak tercatat</span>
          <span class="pill gold">{Math.round(dash.progressPct * 100)}% terbayar</span>
        </div>
        <div class="hero-amount">
          {dash.debtFreeMonth ? monthLabel(dash.debtFreeMonth, true) : 'Sudah Bebas Utang'}
        </div>
        <div class="hero-sub">
          <span class="pill red">Sisa total: {formatIDR(dash.totalRemainingAll, hidden)}</span>
          <span class="pill">Pinjaman aktif: {dash.items.length}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style={`width:${Math.round(dash.progressPct * 100)}%`} />
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Timeline Beban Utang (6 Bln)</h3>
        </div>
        <div>
          {timelineMonths.map((t) => {
            const pct = t.total > 0 ? Math.max(6, Math.round((t.total / maxTimeline) * 100)) : 0;
            return (
              <div key={t.ym} class="timeline-row">
                <div class="row-between">
                  <span style="font-weight:700">{monthLabel(t.ym)}</span>
                  <span style={`font-weight:800;font-variant-numeric:tabular-nums;color:${t.total === 0 ? 'var(--green)' : 'var(--text)'}`}>
                    {t.total === 0 ? 'Rp0 (Bebas Utang)' : formatIDR(t.total, hidden)}
                  </span>
                </div>
                <div class="timeline-track">
                  <div class="timeline-bar" style={`width:${pct}%`} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <h3 class="section-title">Estimasi Limit Kembali ({monthLabel(ym)})</h3>
          <select class="select" style="width:auto;padding:5px 8px;font-size:12px" value={provFilter} onChange={(e) => setProvFilter(e.target.value)}>
            <option value="">Semua Provider</option>
            {providers.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
        <div class="grid-2">
          <div class="stat-card">
            <div class="stat-label">Total Bayar Bulan Ini</div>
            <div class="stat-val red">{formatIDR(restored.totalPayment, hidden)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Limit Kembali (Pokok)</div>
            <div class="stat-val green">{formatIDR(restored.totalPrincipalRestored, hidden)}</div>
          </div>
        </div>
        <div class="muted" style="margin-top:8px">
          Bunga & biaya layanan bulan ini: {formatIDR(restored.totalFeeInterest, hidden)} (tidak mengembalikan limit).
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <div>
            <h3 class="section-title">Daftar Pinjaman</h3>
            <div class="muted">Tap item untuk edit tenor, nominal, atau jatuh tempo</div>
          </div>
          <div class="row" style="gap:4px">
            <button type="button" class="link-btn muted-link" onClick={() => setReminderOpen(true)}>Reminder</button>
            <button type="button" class="link-btn" onClick={openNewDebt}>+ Pinjaman</button>
          </div>
        </div>
        {dash.items.length === 0 ? (
          <div class="muted">Belum ada catatan pinjaman.</div>
        ) : (
          <div class="list">
            {dash.items.map((d) => (
              <div key={d.id} class="list-item">
                <BrandIcon name={`${d.name} ${d.provider}`} category="Utang & Cicilan" icon={d.icon} size={30} />
                <div class="item-body" style="cursor:pointer" onClick={() => openEditDebt(d)}>
                  <div class="item-title">{d.name}</div>
                  <div class="item-sub">
                    {d.provider} · {monthLabel(d.startMonth)} s/d {monthLabel(d.endMonth)} ({d.tenor} bln)
                  </div>
                  <div class="item-sub">
                    Pokok/bln: {formatIDR(d.principalPerMonth, hidden)} · Sisa: {d.remainingInstallments}x · Tgl {d.dueDay || 1}
                  </div>
                </div>
                <div class="row">
                  <div class="item-right">
                    <div class="item-amt">{formatIDR(d.monthlyInstallment, hidden)}</div>
                    <div class="item-sub">/bulan</div>
                  </div>
                  <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => removeDebt(d.id)}>
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div class="card">
        <button type="button" class="collapse-btn" onClick={() => setCalcOpen((v) => !v)}>
          <div>
            <h3 class="section-title">Kalkulator Pinjaman Baru</h3>
            <div class="muted">Simulasi biaya provisi, bunga, dan cicilan sebelum tarik dana</div>
          </div>
          <div class="row">
            <span class="pill amber">{calcOpen ? 'Tutup' : 'Buka'}</span>
            <Icon name={calcOpen ? 'chev-up' : 'chev-down'} size={18} />
          </div>
        </button>
        {calcOpen && (
          <div style="margin-top:12px">
            <div class="grid-2">
              <div class="field">
                <label>Pinjaman Pokok (Rp)</label>
                <input class="input" type="number" inputMode="numeric" value={calcPrincipal} onInput={(e) => setCalcPrincipal(e.target.value)} />
              </div>
              <div class="field">
                <label>Tenor (Bulan)</label>
                <input class="input" type="number" min="1" max="36" value={calcTenor} onInput={(e) => setCalcTenor(e.target.value)} />
              </div>
              <div class="field">
                <label>Provisi (%)</label>
                <input class="input" type="number" step="0.01" value={calcProvisi} onInput={(e) => setCalcProvisi(e.target.value)} />
              </div>
              <div class="field">
                <label>Layanan di Muka (%)</label>
                <input class="input" type="number" step="0.01" value={calcUpfront} onInput={(e) => setCalcUpfront(e.target.value)} />
              </div>
              <div class="field">
                <label>Bunga / Bln (%)</label>
                <input class="input" type="number" step="0.01" value={calcInterest} onInput={(e) => setCalcInterest(e.target.value)} />
              </div>
              <div class="field">
                <label>Layanan / Bln (%)</label>
                <input class="input" type="number" step="0.01" value={calcFee} onInput={(e) => setCalcFee(e.target.value)} />
              </div>
            </div>
            <div class="field">
              <label>PPN / VAT dari Biaya Layanan (%)</label>
              <input class="input" type="number" step="0.1" value={calcVat} onInput={(e) => setCalcVat(e.target.value)} />
            </div>
            <div class="grid-2">
              <div class="stat-card">
                <div class="stat-label">Dana Cair Bersih</div>
                <div class="stat-val blue">{formatIDR(sim.netDisbursed, hidden)}</div>
                <div class="muted">Potongan awal: {formatIDR(sim.totalUpfrontDeduction, hidden)}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Cicilan / Bulan</div>
                <div class="stat-val red">{formatIDR(sim.monthlyInstallment, hidden)}</div>
                <div class="muted">Total bayar: {formatIDR(sim.totalRepayment, hidden)}</div>
              </div>
            </div>
            <div class="muted" style="margin-top:8px">
              Total biaya pinjaman: <strong style="color:var(--red)">{formatIDR(sim.totalCost, hidden)}</strong> ({formatPercent(sim.effectiveCostPct)} dari dana cair).
            </div>
          </div>
        )}
      </div>

      <Modal open={addModal} title={editingDebtId ? 'Edit Pinjaman / Cicilan' : 'Tambah Pinjaman / Cicilan'} onClose={() => setAddModal(false)}>
        <form onSubmit={saveDebt}>
          <div class="field">
            <label>Nama Pinjaman</label>
            <input class="input" value={dName} onInput={(e) => setDName(e.target.value)} placeholder="Contoh: GoPay Pinjam 1" required />
          </div>
          <div class="field">
            <label>Jenis kewajiban<select class="select" value={dKind} onChange={(e) => setDKind(e.target.value)}>
              <option value="unclassified">Belum diklasifikasi</option>
              <option value="cashLoan">Pinjaman tunai</option>
              <option value="payLaterLegacy">PayLater / Cicilan lama</option>
            </select></label>
          </div>
          <div class="field">
            <label>Provider</label>
            <input class="input" value={dProv} onInput={(e) => setDProv(e.target.value)} placeholder="GoPay Pinjam / Kredivo / Teman" />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Pinjaman Pokok (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={dPrincipal} onInput={(e) => setDPrincipal(e.target.value)} placeholder="2115000" />
            </div>
            <div class="field">
              <label>Cicilan / Bln (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={dMonthly} onInput={(e) => setDMonthly(e.target.value)} placeholder="848000" required />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Tenor (Bulan)</label>
              <input class="input" type="number" min="1" value={dTenor} onInput={(e) => setDTenor(e.target.value)} required />
            </div>
            <div class="field">
              <label>Bulan Mulai (YYYY-MM)</label>
              <input class="input" value={dStart} onInput={(e) => setDStart(e.target.value)} placeholder="2027-01" required />
            </div>
          </div>
          <div class="field">
            <label>Tanggal Jatuh Tempo</label>
            <input class="input" type="number" min="1" max="31" value={dDue} onInput={(e) => setDDue(e.target.value)} />
          </div>
          <label class="pl-check-row">
            <input type="checkbox" checked={dDueConfirmed} onChange={(e) => setDDueConfirmed(e.target.checked)} />
            Tanggal jatuh tempo sudah pasti
          </label>
          <IconPicker value={dIcon} onChange={setDIcon} name={`${dName} ${dProv}`} category="Utang & Cicilan" />
          <button type="submit" class="btn primary full">Simpan Pinjaman</button>
        </form>
      </Modal>
      </>}
      <ReminderModal
        open={reminderOpen}
        state={state}
        onClose={() => setReminderOpen(false)}
        notify={notify}
      />
    </>
  );
}
