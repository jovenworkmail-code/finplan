import { useMemo, useState } from 'preact/hooks';
import { computeMonthSummary } from '../engine/cashflow.js';
import { addMonths, diffMonths, formatIDR, monthLabel, todayIso } from '../engine/format.js';
import { activePlatforms, checkoutBudget, payLaterBudget, projectCash, updatePayLaterBill, validAmount, validMonth } from '../engine/paylater.js';
import { Modal } from './Modal.jsx';

function entry(amount) {
  return /^\d+$/.test(amount) && validAmount(Number(amount)) ? Number(amount) : null;
}

export function PayLaterBillEditor({ state, platform, ym, onClose, onUpdate, notify }) {
  const current = state.months?.[ym]?.payLaterBills?.[platform.id];
  const [amount, setAmount] = useState(current ? String(current.totalIdr) : '');
  const [showDate, setShowDate] = useState(Boolean(current?.dueDate));
  const [dueDate, setDueDate] = useState(current?.dueDate || '');
  const [error, setError] = useState('');
  const next = entry(amount);
  const budget = payLaterBudget(state, computeMonthSummary(state, ym));
  const hidden = state.settings.privacyMode;
  const fmt = (x) => formatIDR(x, hidden);
  const delta = next === null ? null : next - (current?.totalIdr || 0);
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
      <div class="muted">Masukkan total terbaru, termasuk bagian yang sudah dibayar. Isi 0 jika tidak ada tagihan.</div>
      {showDate ? <label>Tanggal jatuh tempo<input class="input" type="date" value={dueDate} onInput={(e) => setDueDate(e.target.value)} /></label>
        : <button type="button" class="link-btn" onClick={() => setShowDate(true)}>Ubah tanggal jatuh tempo</button>}
      {delta !== null && <div class="card pl-stack">
        <div class="row-between"><span>Selisih</span><strong>{delta > 0 ? '+' : ''}{fmt(delta)}</strong></div>
        <div class="row-between"><span>Total semua platform</span><strong>{fmt(budget.total + delta)}</strong></div>
        {budget.limitSpace !== null && <div class="row-between"><span>Sisa batas pribadi</span><strong>{fmt(budget.limitSpace - delta)}</strong></div>}
      </div>}
      {error && <div role="alert" class="banner-warn">{error}</div>}
      <button type="submit" class="btn primary full" disabled={next === null}>Simpan total</button>
    </form>
  </Modal>;
}

export function PayLaterCenter({ state, initialMonth, onUpdate, notify }) {
  const [ym, setYm] = useState(initialMonth || state.activeMonth);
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
    <div class="card card-hero">
      <div class="row-between"><button class="btn sm" aria-label="Bulan sebelumnya" onClick={() => setYm(addMonths(ym, -1))}>‹</button>
        <strong>{monthLabel(ym, true)}</strong><button class="btn sm" aria-label="Bulan berikutnya" onClick={() => setYm(addMonths(ym, 1))}>›</button></div>
      <div class="hero-label">Total tagihan PayLater</div>
      <div class="hero-amount">{fmt(budget.total)}</div>
      {budget.limitSpace !== null && <div>Sisa batas pribadi {fmt(budget.limitSpace)}</div>}
      {budget.limit !== null && budget.limit > 0 && !hidden && <progress class="pl-progress" aria-label="Pemakaian batas PayLater" max="100" value={Math.min(100, budget.total / budget.limit * 100)} />}
      {budget.limit > 0 && budget.total / budget.limit >= 0.7 && <div class="pill amber">{budget.total >= budget.limit ? 'Batas pribadi tercapai' : 'Mendekati batas pribadi'}</div>}
      {budget.missing.length > 0 && <div class="muted">{budget.missing.length} platform belum diisi.</div>}
    </div>
    <div class="card pl-stack">
      <div class="row-between"><h3 class="section-title">Platform</h3><button class="btn sm" onClick={() => openPlatform(null)}>+ Platform</button></div>
      {platforms.length === 0 && <div class="muted">Tambahkan platform untuk mencatat satu total setiap bulan.</div>}
      {platforms.map((p) => {
        const bill = state.months?.[ym]?.payLaterBills?.[p.id];
        const exp = budget.entries.find((item) => item.refId === p.id);
        return <div class="pl-platform" key={p.id}>
          <button type="button" class="btn pl-platform-main" onClick={() => setEditing(p)}>
            <span>{p.name}</span><span>{!bill ? 'Belum diisi' : bill.totalIdr === 0 ? 'Nihil' : exp?.paid ? 'Lunas' : fmt(bill.totalIdr)} ›</span>
          </button>
          <button class="btn" aria-label={`Pengaturan ${p.name}`} onClick={() => openPlatform(p)}>⋯</button>
        </div>;
      })}
    </div>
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


export function PayLaterForecast({ state, onUpdate, mode = 'home', onOpenPayLater }) {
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
  const hidden = state.settings.privacyMode;
  const fmt = (value) => formatIDR(value, hidden);
  const firstMonth = validMonth(first) && first >= current && diffMonths(current, first) <= 24 ? first : defaultMonth;
  const anchor = state.settings.payLaterCashAnchor;
  const { budgets, base, cashOne, cashThree } = useMemo(() => {
    const start = firstMonth < current ? firstMonth : current;
    const count = Math.min(29, Math.max(4, diffMonths(start, firstMonth) + 4));
    const liveMonths = Array.from({ length: count }, (_, i) => addMonths(start, i));
    const pastMonths = Object.keys(state.months || {}).filter((ym) => ym < current && Object.keys(state.months[ym].payLaterBills || {}).length);
    const summaries = [...pastMonths, ...liveMonths].map((ym) => computeMonthSummary(state, ym));
    const selected = liveMonths.filter((ym) => ym >= firstMonth).slice(0, 3);
    const budgets = selected.map((ym) => payLaterBudget(state, computeMonthSummary(state, ym)));
    return {
      budgets, base: projectCash(state, summaries, anchor),
      cashOne: projectCash(state, summaries, anchor, firstMonth, 1),
      cashThree: projectCash(state, summaries, anchor, firstMonth, 3)
    };
  }, [state, current, firstMonth, anchor]);
  const amountOne = entry(one);
  const amountThree = entry(three);
  const optionOne = checkoutBudget(budgets, firstMonth, 1, cashOne, amountOne ?? 0);
  const optionThree = checkoutBudget(budgets, firstMonth, 3, cashThree, amountThree ?? 0);
  const next = budgets[0];
  if (!(state.payLaterPlatforms || []).length) return null;
  const showCapacity = (result, suffix = '') => result.complete ? fmt(result.capacity) + suffix : 'Belum lengkap';
  const status = (result, amount) => {
    if (amount === null) return 'Isi nominal';
    if (!result.complete) return 'Tagihan belum lengkap';
    if (result.verified && result.cashShortfall.balance < 0) {
      return `Kurang ${fmt(-result.cashShortfall.balance)} pada ${result.cashShortfall.date}`;
    }
    if (amount > result.capacity) return `Melebihi batas · ${monthLabel(result.limitingMonth)}`;
    return result.verified ? 'Muat pada proyeksi' : 'Muat di anggaran · Kas belum terverifikasi';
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
      {Object.entries({ limit: 'Batas PayLater per bulan', protected: 'Tabungan dan buffer per bulan', floor: 'Saldo minimum yang ingin dijaga', balance: 'Saldo aktual gabungan hari ini' }).map(([key, label]) =>
        <label key={key}>{label} (Rp)<input class="input" inputMode="numeric" pattern="[0-9]*" value={config[key]}
          onInput={(e) => setConfig({ ...config, [key]: e.target.value })} /></label>)}
      <button class="btn primary full">Simpan pengaturan</button>
    </form>}
  </Modal>;
  const openSettings = () => setConfig({
    limit: state.settings.payLaterLimit ?? '', protected: state.settings.payLaterProtected ?? '',
    floor: state.settings.payLaterCashFloor ?? '', balance: anchor?.date === today ? anchor.amount : ''
  });
  const updateBalance = <button class="btn sm" onClick={openSettings}>Atur batas & saldo</button>;
  if (mode === 'monthly') return <div class="card pl-stack">
    <details>
      <summary>Komitmen gaji · 3 bulan</summary>
      {budgets.map((b) => <div key={b.ym} class="pl-stack">
        <button class="btn pl-platform-main" onClick={() => setExpanded(expanded === b.ym ? null : b.ym)} aria-expanded={expanded === b.ym}>
          <span>{monthLabel(b.ym)}</span><span>{b.missing.length ? 'Belum lengkap' : `Sisa ${fmt(b.salarySpace)}`}</span>
        </button>
        {!hidden && b.income > 0 && !b.missing.length && <progress class="pl-progress" max="100" aria-label="Komitmen gaji" value={Math.max(0, Math.min(100, 100 * (1 - b.salarySpace / b.income)))} />}
        {expanded === b.ym && <div class="pl-stack">
          <div class="row-between"><span>Pemasukan</span><b>{fmt(b.income)}</b></div>
          <div class="row-between"><span>Kebutuhan & kewajiban</span><b>{fmt(b.expenses)}</b></div>
          <div class="row-between"><span>Tabungan & buffer</span><b>{fmt(b.protectedTotal)}</b></div>
          <div class="row-between"><span>PayLater</span><b>{fmt(b.total)}</b></div>
          <div class="muted">{b.income > 0 && !hidden ? `Komitmen ${Math.round(100 * (1 - b.salarySpace / b.income))}%` : b.income <= 0 ? 'Tanpa pemasukan' : ''}</div>
        </div>}
      </div>)}
    </details>
    <details>
      <summary>Arus kas · saldo per tanggal</summary>
      <div class="pl-stack">
        <div class="row-between"><span>Saldo terendah terhadap batas</span><b>{anchor ? fmt(base.minimum.balance) : 'Isi saldo'}</b></div>
        {anchor && <div class="muted">{base.minimum.date} · {base.complete ? 'Proyeksi' : 'Data belum lengkap atau saldo perlu diperbarui'}</div>}
        {base.timeline.slice(0, allEvents ? base.timeline.length : 25).map((event, i) => <div class="pl-event" key={event.date + i}>
          <span>{event.date}<small>{event.name}</small></span><span>{fmt(event.amount)}<small>{anchor ? fmt(event.balance + (state.settings.payLaterCashFloor || 0)) : ''}</small></span>
        </div>)}
        {base.timeline.length > 25 && <button class="btn full" onClick={() => setAllEvents(!allEvents)}>
          {allEvents ? 'Ringkas arus kas' : 'Lihat semua tanggal'}
        </button>}
      </div>
    </details>
    {updateBalance}
    {settingsSheet}
  </div>;
  return <>
    <div class="card pl-stack">
      <div class="row-between"><h3 class="section-title">Kapasitas belanja</h3>{updateBalance}</div>
      <div class="row-between"><span>Kas bebas sebelum gajian</span><strong>{base.complete ? fmt(Math.max(0, base.beforePayday)) : 'Perlu verifikasi'}</strong></div>
      <div class="row-between"><span>Bayar {monthLabel(firstMonth)}</span><strong>{showCapacity(optionOne)}</strong></div>
      <div class="row-between"><span>Cicilan 3x</span><strong>{showCapacity(optionThree, '/bln')}</strong></div>
      <small class="muted">{optionThree.verified ? 'Pilih satu opsi.' : 'Estimasi anggaran. Kas belum terverifikasi.'}
        {optionThree.complete && optionThree.limitingMonth && (cashThree.complete && cashThree.capacity < (budgets.find((b) => b.ym === optionThree.limitingMonth)?.room ?? 0)
          ? ' Batas 3x mengikuti saldo per tanggal.' : ` Batas anggaran 3x mengikuti ${monthLabel(optionThree.limitingMonth)}.`)}</small>
      {base.complete && base.minimum.balance < 0 && <div class="banner-warn">Proyeksi kurang {fmt(-base.minimum.balance)} pada {base.minimum.date}.</div>}
      <button class="btn primary full" onClick={() => setSimOpen(true)}>Simulasi checkout</button>
      {next && <button class="btn full pl-platform-main" onClick={() => onOpenPayLater?.(next.ym)}><span>Tagihan {monthLabel(next.ym)}</span><b>{fmt(next.total)} ›</b></button>}
    </div>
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
