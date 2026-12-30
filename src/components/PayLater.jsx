import { useEffect, useMemo, useState } from 'preact/hooks';
import { computeMonthSummary } from '../engine/cashflow.js';
import { addMonths, diffMonths, formatIDR, monthLabel, todayIso } from '../engine/format.js';
import { activePlatforms, checkoutBudget, payLaterBudget, projectCash, sliceCashByMonth, updatePayLaterBill, validAmount, validMonth } from '../engine/paylater.js';
import { Modal } from './Modal.jsx';
import { Icon } from './Icons.jsx';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function shortDate(iso) {
  if (!iso || iso.length < 10) return iso || '';
  const m = Number(iso.slice(5, 7)) - 1;
  return `${iso.slice(8, 10)} ${SHORT_MONTHS[m] || iso.slice(5, 7)}`;
}

function CashCurve({ startBalance, timeline, floor, hidden, fmt }) {
  if (hidden || !timeline.length) return null;
  const points = [{ val: startBalance }, ...timeline.map((e) => ({ val: e.balance + floor }))];
  const values = points.map((p) => p.val);
  const minVal = Math.min(floor, ...values);
  const maxVal = Math.max(floor, ...values);
  const span = Math.max(1, maxVal - minVal);
  const w = 320;
  const h = 78;
  const px = 8;
  const py = 10;
  const innerW = w - px * 2;
  const innerH = h - py * 2;
  const toX = (i) => px + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const toY = (v) => py + innerH - ((v - minVal) / span) * innerH;
  const coords = points.map((p, i) => ({ x: toX(i), y: toY(p.val), val: p.val }));
  const line = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const area = `${coords[0].x.toFixed(1)},${(h - py).toFixed(1)} ${line} ${coords.at(-1).x.toFixed(1)},${(h - py).toFixed(1)}`;
  const floorY = toY(floor);
  let low = coords[0];
  for (const c of coords) if (c.val < low.val) low = c;
  const deficit = low.val < floor;
  const stroke = deficit ? 'var(--red)' : 'var(--green)';
  return <div class="pl-curve-wrap">
    <svg class="pl-curve" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Grafik proyeksi saldo terjadwal">
      <line x1={px} y1={floorY} x2={w - px} y2={floorY} stroke="var(--border-strong)" strokeDasharray="4 4" strokeWidth="1" />
      <polygon points={area} fill={stroke} fillOpacity="0.14" />
      <polyline points={line} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={low.x} cy={low.y} r="6.5" fill={stroke} fillOpacity="0.22" />
      <circle cx={low.x} cy={low.y} r="3.4" fill={stroke} />
    </svg>
    <div class="pl-curve-meta">
      <span>Kurva saldo terjadwal</span>
      <span>{floor > 0 ? `Batas min ${fmt(floor)}` : 'Garis Rp0'}</span>
    </div>
  </div>;
}

function entry(amount) {
  return /^\d+$/.test(amount) && validAmount(Number(amount)) ? Number(amount) : null;
}

export function PayLaterBillEditor({ state, platform, ym, onClose, onUpdate, notify }) {
  const current = state.months?.[ym]?.payLaterBills?.[platform.id];
  const [amount, setAmount] = useState(current ? String(current.totalIdr) : '');
  const [showDate, setShowDate] = useState(false);
  const [dueDate, setDueDate] = useState(current?.dueDate || '');
  const [error, setError] = useState('');
  const next = entry(amount);
  const save = (e) => {
    e.preventDefault();
    try {
      const value = updatePayLaterBill(state, platform.id, ym, next, dueDate);
      if (value === state) { onClose(); return; }
      const saved = value.months[ym].payLaterBills[platform.id];
      onUpdate((prev) => {
        if (prev.months?.[ym]?.payLaterBills?.[platform.id] !== current) return prev;
        return updatePayLaterBill(prev, platform.id, ym, next, dueDate, saved.updatedAt);
      });
      onClose();
      notify('Total tagihan diperbarui', () => onUpdate((prev) => {
        const month = prev.months?.[ym];
        const bill = month?.payLaterBills?.[platform.id];
        if (bill?.revision !== saved.revision || bill?.updatedAt !== saved.updatedAt ||
          month?.itemStates?.[`paylater:${platform.id}`] !== state.months?.[ym]?.itemStates?.[`paylater:${platform.id}`]) return prev;
        const bills = { ...month.payLaterBills };
        if (current) bills[platform.id] = current;
        else delete bills[platform.id];
        return { ...prev, months: { ...prev.months, [ym]: { ...month, payLaterBills: bills } } };
      }));
    } catch (err) {
      setError(err.message);
    }
  };
  return <Modal open title="Ubah tagihan" onClose={onClose}>
    <form class="pl-stack" onSubmit={save}>
      <div class="row-between"><strong>{platform.name}</strong><span>{monthLabel(ym)}</span></div>
      <label>Total tagihan (Rp)<input class="input" inputMode="numeric" required value={amount}
        onFocus={(e) => e.target.select()} onInput={(e) => setAmount(e.target.value)} /></label>
      <div class="muted">Isi total dari aplikasi penyedia, termasuk bagian yang sudah dibayar. Isi 0 jika tidak ada tagihan.</div>
      {showDate ? <label>Tanggal jatuh tempo<input class="input" type="date" value={dueDate} onInput={(e) => setDueDate(e.target.value)} /></label>
        : <button type="button" class="link-btn" onClick={() => setShowDate(true)}>Ubah jatuh tempo (opsional)</button>}
      {error && <div role="alert" class="banner-warn">{error}</div>}
      <button type="submit" class="btn primary full" disabled={next === null}>Simpan total</button>
    </form>
  </Modal>;
}

export function PayLaterCenter({ state, onUpdate, notify }) {
  const [ym, setYm] = useState(state.activeMonth);
  const [editing, setEditing] = useState(null);
  const [setup, setSetup] = useState(false);
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const [legacy, setLegacy] = useState([]);
  const [reserve, setReserve] = useState(null);
  const [platformEdit, setPlatformEdit] = useState(null);
  const hidden = state.settings.privacyMode;
  const fmt = (value) => formatIDR(value, hidden);
  const summary = computeMonthSummary(state, ym);
  const budget = payLaterBudget(state, summary);
  const recent = [-2, -1, 0].map((offset) => addMonths(ym, offset)).map((month) => payLaterBudget(state, computeMonthSummary(state, month)));
  const platforms = (state.payLaterPlatforms || []).filter((p) =>
    activePlatforms(state, ym).includes(p) || state.months?.[ym]?.payLaterBills?.[p.id]);
  const legacyEntries = summary.expenses.filter((exp) => ['debt', 'recurring', 'custom'].includes(exp.source));
  const savePlatform = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const links = legacyEntries.filter((exp) => !exp.paid && !exp.loggedSpent && legacy.includes(exp.id) && !(state.payLaterPlatforms || []).some((p) =>
      (p.legacyLinks || []).some((l) => l.id === exp.refId && l.source === (exp.source === 'recurring' ? 'rec' : exp.source))))
      .map((exp) => ({ source: exp.source === 'recurring' ? 'rec' : exp.source, id: exp.refId, from: ym }));
    const item = {
      id: platformEdit?.id || `pl-${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`,
      startMonth: platformEdit?.startMonth || ym,
      name: name.trim(), dueDay: day ? Number(day) : null,
      legacyLinks: [...(platformEdit?.legacyLinks || []), ...links]
    };
    if (platformEdit?.endMonth) item.endMonth = platformEdit.endMonth;
    onUpdate((prev) => ({ ...prev,
      payLaterPlatforms: platformEdit ? prev.payLaterPlatforms.map((p) => p.id === item.id ? item : p)
        : [...(prev.payLaterPlatforms || []), item],
      debts: prev.debts.map((d) => links.some((l) => l.source === 'debt' && l.id === d.id)
        ? { ...d, debtKind: 'payLaterLegacy' } : d)
    }));
    setSetup(false);
  };
  const openPlatform = (p) => {
    setPlatformEdit(p || null);
    setName(p?.name || '');
    setDay(p?.dueDay || '');
    setLegacy([]);
    setSetup(true);
  };
  return <>
    <div class="card card-hero hero-debt">
      <div class="row-between"><button class="btn sm" aria-label="Bulan sebelumnya" onClick={() => setYm(addMonths(ym, -1))}><span aria-hidden="true"><Icon name="chev-left" size={16} /></span></button>
        <strong>{monthLabel(ym, true)}</strong><button class="btn sm" aria-label="Bulan berikutnya" onClick={() => setYm(addMonths(ym, 1))}><span aria-hidden="true"><Icon name="chev-right" size={16} /></span></button></div>
      <div class="hero-label">Total PayLater</div>
      <div class="hero-amount">{fmt(budget.total)}</div>
      {budget.limitSpace !== null && <div>Sisa batas {fmt(budget.limitSpace)}</div>}
      {budget.limit !== null && budget.limit > 0 && !hidden && <progress class="pl-progress" aria-label="Pemakaian batas PayLater" max="100" value={Math.min(100, budget.total / budget.limit * 100)} />}
      {budget.limit > 0 && budget.total / budget.limit >= 0.7 && <div class="pill amber">{budget.total >= budget.limit ? 'Batas pribadi tercapai' : 'Mendekati batas pribadi'}</div>}
      {budget.missing.length > 0 && <div class="muted">{budget.missing.length} platform belum diisi.</div>}
    </div>
    <div class="card pl-stack">
      <div class="row-between"><h3 class="section-title">Platform</h3><button class="btn sm row" style="gap:4px" onClick={() => openPlatform(null)}><span aria-hidden="true"><Icon name="plus" size={16} /></span> Tambah</button></div>
      {platforms.length === 0 && <div class="muted">Tambahkan platform untuk mencatat satu total setiap bulan.</div>}
      {platforms.map((p) => {
        const bill = state.months?.[ym]?.payLaterBills?.[p.id];
        const exp = budget.entries.find((item) => item.refId === p.id);
        return <div class="pl-platform" key={p.id}>
          <button type="button" class="btn pl-platform-main" onClick={() => setEditing(p)}>
            <span class="row" style="gap:8px"><span aria-hidden="true"><Icon name="debt" size={16} /></span>{p.name}</span><span class="row" style="gap:6px">{!bill ? 'Belum diisi' : bill.totalIdr === 0 ? 'Nihil' : exp?.paid ? 'Lunas' : fmt(bill.totalIdr)}<span aria-hidden="true"><Icon name="edit" size={14} /></span></span>
          </button>
          <button class="btn" aria-label={`Pengaturan ${p.name}`} onClick={() => openPlatform(p)}><span aria-hidden="true"><Icon name="settings" size={16} /></span></button>
        </div>;
      })}
    </div>
    {platforms.length > 0 && <div class="card pl-stack">
      <PayLaterForecast state={state} onUpdate={onUpdate} mode="simulator" />
      <details>
        <summary><span aria-hidden="true"><Icon name="wallet" size={16} /></span> Cadangan &amp; tren</summary>
    {platforms.length > 0 && <div class="card pl-stack">
      <div class="row-between"><strong>Cadangan PayLater</strong><button class="btn sm" onClick={() => setReserve(String(budget.reserve))}>Catat</button></div>
      <div class="row-between"><span>Sudah dicadangkan</span><b>{fmt(budget.reserve)}</b></div>
      <div class="muted">{budget.coverage == null ? 'Tidak ada tagihan tercatat yang perlu dibayar.' :
        `${hidden ? '' : Math.round(budget.coverage * 100) + '% tercakup · '}Belum dicadangkan ${fmt(budget.uncovered)}`}</div>
    </div>}
    {platforms.length > 0 && <details class="card"><summary>Tren tagihan</summary>
      {recent.map((b) => <div class="row-between" key={b.ym}><span>{monthLabel(b.ym)}</span>
        <strong>{!activePlatforms(state, b.ym).length || b.missing.length ? 'Belum lengkap' : fmt(b.total)}</strong></div>)}
      {platforms.map((p) => {
        const bill = state.months?.[ym]?.payLaterBills?.[p.id];
        const last = bill?.revisions?.at(-1);
        return last && <div class="muted" key={p.id}>{p.name} · Perubahan terakhir {fmt(bill.totalIdr - last.totalIdr)}</div>;
      })}
    </details>}
      </details>
    </div>}
    {editing && <PayLaterBillEditor key={editing.id + ym} state={state} platform={editing} ym={ym} onClose={() => setEditing(null)} onUpdate={onUpdate} notify={notify} />}
    <Modal open={setup} title={platformEdit ? 'Pengaturan platform' : 'Tambah platform'} onClose={() => setSetup(false)}>
      <form class="pl-stack" onSubmit={savePlatform}>
        <label>Nama platform<input class="input" required maxLength={60} value={name} onInput={(e) => setName(e.target.value)} /></label>
        <label>Tanggal jatuh tempo default<input class="input" type="number" inputMode="numeric" min="1" max="31" value={day} onInput={(e) => setDay(e.target.value)} /></label>
        {!platformEdit && legacyEntries.length > 0 && <details>
          <summary>Gantikan catatan lama (opsional)</summary>
          <p class="muted">Pos terpilih digantikan mulai {monthLabel(ym)} pada bulan yang total barunya sudah diisi. Pilih hanya pos PayLater yang sama.</p>
          {legacyEntries.filter((exp) => !exp.paid && !exp.loggedSpent).map((exp) => <label class="row" key={exp.id}>
            <input type="checkbox" checked={legacy.includes(exp.id)} onChange={(e) => setLegacy(e.target.checked ? [...legacy, exp.id] : legacy.filter((id) => id !== exp.id))} />
            {exp.name} · {fmt(exp.amount)}
          </label>)}
        </details>}
        <button class="btn primary full" type="submit">Simpan platform</button>
        {platformEdit && !platformEdit.endMonth && <button type="button" class="btn full" onClick={() => {
          onUpdate((prev) => ({ ...prev, payLaterPlatforms: prev.payLaterPlatforms.map((p) =>
            p.id === platformEdit.id ? { ...p, endMonth: ym } : p) }));
          setSetup(false);
        }}>Arsipkan setelah {monthLabel(ym)}</button>}
      </form>
    </Modal>
    <Modal open={reserve !== null} title="Dana dicadangkan" onClose={() => setReserve(null)}>
      <form class="pl-stack" onSubmit={(e) => {
        e.preventDefault();
        const value = entry(reserve);
        if (value === null) return;
        onUpdate((prev) => ({ ...prev, months: { ...prev.months, [ym]: { ...prev.months?.[ym], payLaterReserve: value } } }));
        setReserve(null);
        notify('Cadangan diperbarui');
      }}>
        <div class="muted">Catat dana aktual yang disisihkan untuk {monthLabel(ym)}. Gunakan saldo yang belum dicadangkan untuk bulan lain.</div>
        <label>Nominal (Rp)<input class="input" inputMode="numeric" value={reserve ?? ''} onInput={(e) => setReserve(e.target.value)} /></label>
        <button class="btn primary full" disabled={entry(reserve ?? '') === null}>Simpan cadangan</button>
      </form>
    </Modal>
  </>;
}

export function PayLaterForecast({ state, onUpdate, mode }) {
  const today = todayIso();
  const current = today.slice(0, 7);
  const defaultMonth = state.activeMonth >= current ? addMonths(state.activeMonth, 1) : addMonths(current, 1);
  const [simOpen, setSimOpen] = useState(false);
  const [first, setFirst] = useState(defaultMonth);
  const [one, setOne] = useState('');
  const [three, setThree] = useState('');
  const [config, setConfig] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [allEvents, setAllEvents] = useState(false);
  const [unschedOpen, setUnschedOpen] = useState(false);
  const [cashScope, setCashScope] = useState('month');
  const [cashMonth, setCashMonth] = useState(state.activeMonth || current);
  useEffect(() => {
    setCashMonth(state.activeMonth || current);
  }, [state.activeMonth, current]);
  const hidden = state.settings.privacyMode;
  const fmt = (value) => formatIDR(value, hidden);
  const floor = state.settings.payLaterCashFloor || 0;
  const firstMonth = validMonth(first) && first >= current && diffMonths(current, first) <= 24 ? first : defaultMonth;
  const anchor = state.settings.payLaterCashAnchor;
  const { budgets, base, cashOne, cashThree, cashMonths } = useMemo(() => {
    const start = firstMonth < current ? firstMonth : current;
    const count = Math.min(29, Math.max(4, diffMonths(start, firstMonth) + 4));
    const liveMonths = Array.from({ length: count }, (_, i) => addMonths(start, i));
    const pastMonths = Object.keys(state.months || {}).filter((ym) => ym < current && Object.keys(state.months[ym].payLaterBills || {}).length);
    const summaries = [...pastMonths, ...liveMonths].map((ym) => computeMonthSummary(state, ym));
    const selected = liveMonths.filter((ym) => ym >= firstMonth).slice(0, 3);
    const budgets = selected.map((ym) => payLaterBudget(state, computeMonthSummary(state, ym)));
    const base = projectCash(state, summaries, anchor);
    const horizonYm = base.horizon.slice(0, 7);
    const cashMonths = liveMonths.filter((ym) => ym <= horizonYm);
    return {
      budgets, base, cashMonths,
      cashOne: projectCash(state, summaries, anchor, firstMonth, 1),
      cashThree: projectCash(state, summaries, anchor, firstMonth, 3)
    };
  }, [state, current, firstMonth, anchor]);
  const amountOne = entry(one);
  const amountThree = entry(three);
  const optionOne = checkoutBudget(budgets, firstMonth, 1, cashOne, amountOne ?? 0);
  const optionThree = checkoutBudget(budgets, firstMonth, 3, cashThree, amountThree ?? 0);
  if (!(state.payLaterPlatforms || []).length) return null;
  const status = (result, amount) => {
    if (amount === null) return 'Isi nominal';
    if (!result.complete) return 'Tagihan belum lengkap';
    if (result.certainty !== 'incomplete' && result.cashShortfall.balance < 0) {
      return `Kurang ${fmt(-result.cashShortfall.balance)} pada ${shortDate(result.cashShortfall.date)}${result.certainty === 'estimated' ? ' (perkiraan)' : ''}`;
    }
    if (amount > result.capacity) return `Melebihi batas · ${monthLabel(result.limitingMonth)}`;
    if (result.verified) return 'Muat pada proyeksi';
    if (result.certainty === 'estimated') return 'Muat (perkiraan · ada pos fleksibel / tanggal belum pasti)';
    return 'Muat di anggaran · Kas belum terverifikasi';
  };
  const settingsSheet = <Modal open={config !== null} title="Aturan dan saldo PayLater" onClose={() => setConfig(null)}>
    {config && <form class="pl-stack" onSubmit={(e) => {
      e.preventDefault();
      const fields = ['limit', 'protected', 'floor', 'balance'];
      if (fields.some((key) => config[key] !== '' && entry(config[key]) === null)) return;
      onUpdate((prev) => ({ ...prev, settings: {
        ...prev.settings, payLaterLimit: entry(config.limit),
        payLaterProtected: entry(config.protected),
        payLaterCashFloor: entry(config.floor),
        payLaterCashAnchor: config.balance === '' ? null : { date: today, amount: entry(config.balance) }
      } }));
      setConfig(null);
    }}>
      <div class="muted">Isi saldo gabungan rekening dan kantong likuid hari ini untuk proyeksi tanggal. Sertakan dana cadangan tagihan sekali.</div>
      {Object.entries({ limit: 'Batas PayLater per bulan', protected: 'Tabungan terlindungi tambahan per bulan', floor: 'Saldo minimum yang ingin dijaga', balance: 'Saldo aktual gabungan hari ini' }).map(([key, label]) =>
        <label key={key}>{label} (Rp)<input class="input" inputMode="numeric" pattern="[0-9]*" value={config[key]}
          onInput={(e) => setConfig({ ...config, [key]: e.target.value })} /></label>)}
      <button class="btn primary full">Simpan pengaturan</button>
    </form>}
  </Modal>;
  const openSettings = () => setConfig({
    limit: state.settings.payLaterLimit ?? '', protected: state.settings.payLaterProtected ?? '',
    floor: state.settings.payLaterCashFloor ?? '', balance: anchor?.date === today ? anchor.amount : ''
  });
  const updateBalance = <button class="btn sm row" style="gap:6px" onClick={openSettings}><span aria-hidden="true"><Icon name="settings" size={16} /></span> Atur batas &amp; saldo</button>;
  const activeCashMonth = cashMonths.includes(cashMonth)
    ? cashMonth
    : (cashMonths.includes(state.activeMonth) ? state.activeMonth : cashMonths[0] || current);
  const cashMonthIdx = cashMonths.indexOf(activeCashMonth);
  const monthSlice = sliceCashByMonth(base, activeCashMonth, anchor?.amount || 0, floor);
  const cashView = cashScope === 'month' ? monthSlice : {
    startBalance: anchor?.amount || 0,
    minimum: base.minimum,
    timeline: base.timeline,
    flexible: base.flexible,
    locked: base.locked,
    unscheduledTotal: base.unscheduledTotal,
    unconfirmedDates: base.unconfirmedDates
  };
  const cashBadge = !anchor
    ? { cls: 'muted', text: 'Belum isi saldo' }
    : cashView.minimum.balance < 0
      ? { cls: 'red', text: `Kurang ${fmt(-cashView.minimum.balance)}` }
      : base.certainty === 'verified'
        ? { cls: 'green', text: 'Aman' }
        : base.certainty === 'estimated'
          ? { cls: 'amber', text: 'Perkiraan' }
          : { cls: 'amber', text: 'Belum lengkap' };
  const unconfirmedNames = Array.from(new Set(cashView.unconfirmedDates.map((item) => item.name)));
  const visibleEvents = cashScope === 'all' && !allEvents ? cashView.timeline.slice(0, 20) : cashView.timeline;
  if (mode === 'monthly') return <div class="card pl-stack">
    <details class="pl-details">
      <summary class="pl-summary-row">
        <span class="pl-summary-title"><span class="pl-chev" aria-hidden="true"><Icon name="chev-right" size={14} /></span>Komitmen gaji · 3 bulan</span>
      </summary>
      <div class="pl-stack">
        {budgets.map((b) => {
          const free = Math.max(0, b.salarySpace);
          const denom = Math.max(1, b.income, b.expenses + b.emergencyTotal + b.protectedTotal + b.total + free);
          const pct = (val) => `${Math.max(0, (val / denom) * 100).toFixed(1)}%`;
          const commitPct = b.income > 0 ? Math.round(100 * (1 - b.salarySpace / b.income)) : 0;
          return <div key={b.ym} class="pl-commit-card">
            <button class="btn pl-platform-main" onClick={() => setExpanded(expanded === b.ym ? null : b.ym)} aria-expanded={expanded === b.ym}>
              <strong>{monthLabel(b.ym)}</strong>
              <span class={b.missing.length ? 'text-amber' : b.salarySpace < 0 ? 'text-red' : 'text-green'}>
                {b.missing.length ? 'Belum lengkap' : `Sisa ${fmt(b.salarySpace)}`}
              </span>
            </button>
            {!hidden && b.income > 0 && <div class="pl-bar-stack" role="img" aria-label={`Komitmen gaji ${commitPct}%`}>
              {b.expenses > 0 && <span class="pl-seg-need" style={{ width: pct(b.expenses) }} />}
              {b.emergencyTotal > 0 && <span class="pl-seg-emerg" style={{ width: pct(b.emergencyTotal) }} />}
              {b.protectedTotal > 0 && <span class="pl-seg-prot" style={{ width: pct(b.protectedTotal) }} />}
              {b.total > 0 && <span class="pl-seg-pl" style={{ width: pct(b.total) }} />}
              {free > 0 && <span class="pl-seg-free" style={{ width: pct(free) }} />}
            </div>}
            {expanded === b.ym && <div class="pl-breakdown">
              <div class="row-between"><span>Pemasukan</span><b>{fmt(b.income)}</b></div>
              <div class="row-between"><span class="pl-leg"><i class="pl-dot need" />Kebutuhan &amp; kewajiban</span><b>{fmt(b.expenses)}</b></div>
              <div class="row-between"><span class="pl-leg"><i class="pl-dot emerg" />Dana Darurat (terkunci)</span><b>{fmt(b.emergencyTotal)}</b></div>
              {b.protectedTotal > 0 && <div class="row-between"><span class="pl-leg"><i class="pl-dot prot" />Tabungan terlindungi</span><b>{fmt(b.protectedTotal)}</b></div>}
              <div class="row-between"><span class="pl-leg"><i class="pl-dot pl" />PayLater</span><b>{fmt(b.total)}</b></div>
              <div class="pl-divider" />
              <div class="row-between">
                <span class="pl-leg"><i class="pl-dot free" />Sisa tersedia</span>
                <b class={b.salarySpace < 0 ? 'text-red' : 'text-green'}>{fmt(b.salarySpace)}</b>
              </div>
              {(b.projectedSavings > 0 || b.projectedDiscretionary > 0) && <div class="muted pl-subnote">
                Proyeksi: Tabungan {fmt(b.projectedSavings)} · Bebas pakai {fmt(b.projectedDiscretionary)}
              </div>}
              <div class="muted pl-subnote">{b.income > 0 && !hidden ? `Komitmen ${commitPct}% dari pemasukan` : b.income <= 0 ? 'Tanpa pemasukan' : ''}</div>
            </div>}
          </div>;
        })}
      </div>
    </details>
    <details class="pl-details">
      <summary class="pl-summary-row">
        <span class="pl-summary-title"><span class="pl-chev" aria-hidden="true"><Icon name="chev-right" size={14} /></span>Arus kas · saldo per tanggal</span>
        <span class={`pl-badge ${cashBadge.cls}`}>{cashBadge.text}</span>
      </summary>
      <div class="pl-stack">
        <div class="pl-scope-tabs" role="tablist" aria-label="Tampilan arus kas">
          <button
            type="button"
            role="tab"
            aria-selected={cashScope === 'month'}
            class={`pl-scope-btn ${cashScope === 'month' ? 'active' : ''}`}
            onClick={() => setCashScope('month')}
          >
            Per Bulan
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={cashScope === 'all'}
            class={`pl-scope-btn ${cashScope === 'all' ? 'active' : ''}`}
            onClick={() => setCashScope('all')}
          >
            Seluruhnya
          </button>
        </div>
        {cashScope === 'month' && cashMonths.length > 0 && <div class="pl-month-nav">
          <button
            type="button"
            class="pl-nav-btn"
            aria-label="Bulan sebelumnya"
            disabled={cashMonthIdx <= 0}
            onClick={() => cashMonthIdx > 0 && setCashMonth(cashMonths[cashMonthIdx - 1])}
          >
            <Icon name="chev-left" size={16} />
          </button>
          <strong>{monthLabel(activeCashMonth, true)}</strong>
          <button
            type="button"
            class="pl-nav-btn"
            aria-label="Bulan berikutnya"
            disabled={cashMonthIdx < 0 || cashMonthIdx >= cashMonths.length - 1}
            onClick={() => cashMonthIdx >= 0 && cashMonthIdx < cashMonths.length - 1 && setCashMonth(cashMonths[cashMonthIdx + 1])}
          >
            <Icon name="chev-right" size={16} />
          </button>
        </div>}
        <div class="pl-kpi-grid">
          <div class="pl-kpi">
            <span class="pl-kpi-label">{cashScope === 'month' ? 'Saldo terendah bulan ini' : 'Saldo terendah'}</span>
            <strong class={`pl-kpi-val ${anchor && cashView.minimum.balance < 0 ? 'text-red' : anchor ? 'text-green' : ''}`}>
              {anchor ? fmt(cashView.minimum.balance) : 'Isi saldo'}
            </strong>
            <span class="pl-kpi-sub">{anchor ? shortDate(cashView.minimum.date) : 'Atur di Tagihan'}</span>
          </div>
          <div class="pl-kpi">
            <span class="pl-kpi-label">{cashScope === 'month' ? 'Tanpa tanggal bulan ini' : 'Total tanpa tanggal'}</span>
            <strong class="pl-kpi-val">{fmt(cashView.unscheduledTotal)}</strong>
            <span class="pl-kpi-sub">Fleksibel &amp; terkunci</span>
          </div>
        </div>
        {anchor && <CashCurve startBalance={cashView.startBalance} timeline={cashView.timeline} floor={floor} hidden={hidden} fmt={fmt} />}
        {cashView.unscheduledTotal > 0 && <div class="pl-unsched">
          <button type="button" class="pl-unsched-head" onClick={() => setUnschedOpen(!unschedOpen)} aria-expanded={unschedOpen}>
            <span>Anggaran tanpa tanggal</span>
            <span class="muted">{unschedOpen ? 'Tutup' : `${cashView.flexible.items.length + cashView.locked.items.length} pos`}</span>
          </button>
          <div class="pl-unsched-summary">
            <div class="row-between">
              <span>Sisa anggaran fleksibel</span>
              <b>{fmt(cashView.flexible.total)}</b>
            </div>
            <div class="row-between">
              <span>Dana Darurat &amp; terlindungi</span>
              <b>{fmt(cashView.locked.total)}</b>
            </div>
          </div>
          {unschedOpen && <div class="pl-unsched-list">
            {cashView.flexible.items.map((item) => <div class="row-between pl-unsched-row" key={item.ym + item.id}>
              <span>{item.name} {cashScope === 'all' && <small class="muted">{monthLabel(item.ym)}</small>}</span>
              <b>{fmt(item.remaining)}</b>
            </div>)}
            {cashView.locked.items.map((item) => <div class="row-between pl-unsched-row" key={item.ym + item.id}>
              <span>{item.name} {cashScope === 'all' && <small class="muted">{monthLabel(item.ym)}</small>}</span>
              <b>{fmt(item.remaining)}</b>
            </div>)}
          </div>}
        </div>}
        {unconfirmedNames.length > 0 && <div class="pl-notice">
          Tanggal belum pasti: {unconfirmedNames.slice(0, 3).join(', ')}{unconfirmedNames.length > 3 ? ` +${unconfirmedNames.length - 3} lainnya` : ''}
        </div>}
        {cashView.timeline.length === 0 ? <div class="muted">
          {cashScope === 'month' ? `Belum ada tagihan atau gaji terjadwal pada ${monthLabel(activeCashMonth)}.` : 'Belum ada tagihan atau gaji terjadwal pada rentang ini.'}
        </div> : <div class="pl-rail">
          {visibleEvents.map((event, i) => {
            const inflow = event.amount > 0;
            const dotCls = inflow ? 'in' : event.estimated ? 'est' : 'out';
            const evYm = event.date.slice(0, 7);
            const prevYm = i > 0 ? visibleEvents[i - 1].date.slice(0, 7) : '';
            const showMonthHead = cashScope === 'all' && evYm !== prevYm;
            return <div key={event.date + event.name + i}>
              {showMonthHead && <div class="pl-rail-month">{monthLabel(evYm, true)}</div>}
              <div class="pl-rail-item">
                <span class={`pl-rail-dot ${dotCls}`} aria-hidden="true" />
                <div class="pl-rail-body">
                  <div class="pl-rail-top">
                    <span class="pl-rail-date">{shortDate(event.date)}</span>
                    {event.estimated && <span class="pl-tag-est">Perkiraan</span>}
                  </div>
                  <div class="pl-rail-name">{event.name}</div>
                </div>
                <div class="pl-rail-right">
                  <strong class={inflow ? 'text-green' : 'text-red'}>
                    {inflow ? '+' : '-'}{fmt(Math.abs(event.amount))}
                  </strong>
                  {anchor && <small class="muted">{fmt(event.balance + floor)}</small>}
                </div>
              </div>
            </div>;
          })}
        </div>}
        {cashScope === 'all' && cashView.timeline.length > 20 && <button class="btn full" onClick={() => setAllEvents(!allEvents)}>
          {allEvents ? 'Ringkas arus kas' : `Lihat semua (${cashView.timeline.length} tanggal)`}
        </button>}
      </div>
    </details>
  </div>;
  return <>
    <details>
      <summary><span aria-hidden="true"><Icon name="target" size={16} /></span> Simulasi &amp; pengaturan</summary>
      <div class="pl-stack">
        <button class="btn full row" style="gap:6px" onClick={() => setSimOpen(true)}><span aria-hidden="true"><Icon name="target" size={16} /></span> Simulasi 1x / 3x</button>
        {updateBalance}
      </div>
    </details>
    {settingsSheet}
    <Modal open={simOpen} title="Simulasi checkout" onClose={() => setSimOpen(false)}>
      <div class="pl-stack">
        <label>Tagihan pertama<input class="input" type="month" min={current} max={addMonths(current, 24)} value={first} onInput={(e) => setFirst(e.target.value)} /></label>
        <div class="grid-2">
          <label>Bayar 1x<input class="input" inputMode="numeric" placeholder="Rp" value={one} onInput={(e) => setOne(e.target.value)} /></label>
          <label>Per bulan × 3<input class="input" inputMode="numeric" placeholder="Rp" value={three} onInput={(e) => setThree(e.target.value)} /></label>
        </div>
        <div class="muted">Gunakan nominal akhir dari checkout. Simulasi memakai tanggal paling awal pada bulan tagihan.</div>
        <table class="pl-table"><thead><tr><th>Sisa kapasitas</th><th>1x</th><th>3x</th></tr></thead>
          <tbody>{optionOne.remaining.map((row, i) => <tr key={row.ym}><th>{monthLabel(row.ym)}</th>
            <td>{amountOne === null ? '…' : fmt(row.room)}</td>
            <td>{amountThree === null ? '…' : fmt(optionThree.remaining[i].room)}</td></tr>)}
            <tr><th>Total bayar</th><td>{amountOne === null ? '…' : fmt(optionOne.total)}</td><td>{amountThree === null ? '…' : fmt(optionThree.total)}</td></tr>
          </tbody></table>
        <div class="muted">1x · {status(optionOne, amountOne)}</div>
        <div class="muted">3x · {status(optionThree, amountThree)}</div>
        {amountOne !== null && amountThree !== null && <div>Selisih total 3x terhadap 1x {fmt(optionThree.total - optionOne.total)}</div>}
        <button class="btn primary full" onClick={() => setSimOpen(false)}>Selesai</button>
      </div>
    </Modal>
  </>;
}
