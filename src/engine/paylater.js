import { addMonths, daysInMonth, diffMonths, getNextPaydayDate, parseYm, todayIso } from './format.js';

export const validMonth = (value) => typeof value === 'string' && /^(19\d{2}|20\d{2}|21\d{2})-(0[1-9]|1[0-2])$/.test(value);
export const validAmount = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 1e12;
export const validPlatformId = (value) => typeof value === 'string' && /^pl-[a-z\d-]{1,64}$/.test(value);
export const payLaterEntryId = (id) => `paylater:${id}`;

export function billDate(ym, day) {
  return `${ym}-${String(Math.max(1, Math.min(daysInMonth(ym), Math.trunc(Number(day)) || 1))).padStart(2, '0')}`;
}

export function activePlatforms(state, ym) {
  return (state.payLaterPlatforms || []).filter((p) =>
    (!p.startMonth || p.startMonth <= ym) && (!p.endMonth || p.endMonth >= ym));
}

export function payLaterEntries(state, ym) {
  const month = state.months?.[ym];
  return (state.payLaterPlatforms || []).flatMap((platform) => {
    const bill = month?.payLaterBills?.[platform.id];
    if (!bill?.totalIdr) return [];
    const id = payLaterEntryId(platform.id);
    const paid = month.itemStates?.[id];
    const paidAmount = paid?.paidAmountIdr || 0;
    const dueDate = bill.dueDate || billDate(ym, platform.dueDay);
    return [{
      id, refId: platform.id, source: 'paylater', category: 'Utang & Cicilan',
      name: platform.name, plannedAmount: bill.totalIdr, amount: bill.totalIdr,
      paid: paidAmount >= bill.totalIdr, paidAmount, dueDay: Number(dueDate.slice(-2)),
      dueDate, dueKnown: Boolean(bill.dueDate || platform.dueDay),
      actualAmount: null, note: ''
    }];
  });
}

export function replacesLegacy(state, source, id, ym) {
  return (state.payLaterPlatforms || []).some((p) =>
    (p.legacyLinks || []).some((link) => link.source === source && link.id === id && ym >= link.from) &&
    Object.hasOwn(state.months?.[ym]?.payLaterBills || {}, p.id));
}

export function updatePayLaterBill(state, platformId, ym, totalIdr, dueDate, now = new Date().toISOString()) {
  const platform = state.payLaterPlatforms?.find((p) => p.id === platformId);
  if (!validMonth(ym) || !platform || !validAmount(totalIdr)) throw new Error('Total tagihan tidak valid');
  if (dueDate && (!dueDate.startsWith(ym) || dueDate !== billDate(ym, dueDate.slice(-2)))) throw new Error('Tanggal jatuh tempo tidak valid');
  const month = state.months?.[ym] || {};
  const bills = month.payLaterBills || {};
  const prev = bills[platformId];
  const entryId = payLaterEntryId(platformId);
  const legacyPaid = !prev && (platform.legacyLinks || []).find((link) =>
    ym >= link.from && month.itemStates?.[`${link.source}:${link.id}`]?.paid);
  const paid = month.itemStates?.[entryId]?.paidAmountIdr || 0;
  if (totalIdr < paid) throw new Error('Total lebih kecil dari pembayaran tercatat');
  if (legacyPaid) throw new Error('Bulan memiliki pembayaran lama. Mulai penggantian pada bulan berikutnya.');
  if (prev?.totalIdr === totalIdr && (prev.dueDate || '') === (dueDate || '')) return state;
  const revisions = prev ? [...(prev.revisions || []), { totalIdr: prev.totalIdr, updatedAt: prev.updatedAt }].slice(-10) : [];
  return { ...state, months: { ...state.months, [ym]: {
    ...month, payLaterBills: { ...bills, [platformId]: { totalIdr, dueDate, updatedAt: now, revision: (prev?.revision || 0) + 1, revisions } }
  } } };
}

export function setPayLaterPaid(state, ym, id, value, date = todayIso()) {
  const month = state.months?.[ym];
  const entry = payLaterEntries(state, ym).find((e) => e.id === id);
  if (!entry || entry.paid === value) return state;
  const current = month.itemStates?.[id];
  const reserve = month.payLaterReserve || 0;
  const used = value ? Math.min(reserve, entry.amount - entry.paidAmount) : (current?.lastReserveUsed || 0);
  const next = value ? {
    paid: true, paidAmountIdr: entry.amount, paidAt: date,
    payments: [...(current?.payments || []), { date, amount: entry.amount - entry.paidAmount }],
    lastReserveUsed: used, previous: current && { ...current, previous: undefined }
  } : current?.previous || {};
  return { ...state, months: { ...state.months, [ym]: {
    ...month, payLaterReserve: reserve + (value ? -used : used),
    itemStates: { ...month.itemStates, [id]: next }
  } } };
}

export function payLaterPayments(state, paymentMonth) {
  return Object.values(state.months || {}).flatMap((month) =>
    Object.entries(month.itemStates || {}).flatMap(([id, status]) =>
      id.startsWith('paylater:') ? (status.payments || []).filter((p) => p.date.startsWith(paymentMonth)) : []));
}

export function payLaterBudget(state, summary) {
  const ym = summary.ym;
  const entries = summary.expenses.filter((e) => e.source === 'paylater');
  const total = entries.reduce((sum, e) => sum + e.amount, 0);
  const unpaid = entries.reduce((sum, e) => sum + e.remainingBudget, 0);
  const reserve = state.months?.[ym]?.payLaterReserve || 0;
  const limit = state.settings.payLaterLimit;
  const protectedTotal = state.settings.payLaterProtected || 0;
  const expenses = summary.totalExpense - total;
  const salarySpace = summary.baseIncome - expenses - protectedTotal - total;
  const limitSpace = limit == null ? null : limit - total;
  const room = limitSpace == null ? salarySpace : Math.min(salarySpace, limitSpace);
  const missing = activePlatforms(state, ym).filter((p) =>
    !Object.hasOwn(state.months?.[ym]?.payLaterBills || {}, p.id));
  return { ym, total, unpaid, reserve, limit, limitSpace, expenses, protectedTotal,
    income: summary.baseIncome, salarySpace, room, missing, entries,
    uncovered: Math.max(0, unpaid - reserve), coverage: unpaid > 0 ? Math.min(reserve, unpaid) / unpaid : null };
}

export function projectCash(state, summaries, anchor, firstMonth, installments = 1) {
  const date = anchor?.date || todayIso();
  const events = [];
  const add = (when, amount, name, estimated = false) => {
    if (amount) events.push({ date: when < date ? date : when, amount, name, estimated });
  };
  const parseDate = (value) => new Date(...value.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)));
  const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const payday = (value) => local(getNextPaydayDate(state.settings.paydayDay, parseDate(value), state.settings.paydayMode));
  const nextPayday = payday(date);
  const lastBudgetMonth = firstMonth ? addMonths(firstMonth, 2) : summaries.at(-2)?.ym || date.slice(0, 7);
  const horizon = payday(`${addMonths(lastBudgetMonth, 1)}-01`);
  let complete = Boolean(anchor && validAmount(anchor.amount) && anchor.date === todayIso() && state.settings.payLaterCashFloor != null);
  for (const summary of summaries) {
    const budget = payLaterBudget(state, summary);
    const past = summary.ym < date.slice(0, 7);
    complete = complete && (past || summary.ym > lastBudgetMonth || budget.missing.length === 0);
    if (summary.ym > horizon.slice(0, 7)) continue;
    for (const expense of summary.unpaidList) {
      if (past && !['paylater', 'debt'].includes(expense.source)) continue;
      const when = expense.dueDate || billDate(summary.ym, expense.dueDay);
      if (expense.source === 'paylater' && !expense.dueKnown && when <= horizon) complete = false;
      if (!past && expense.category === 'Biaya Hidup' && when >= date) {
        const start = summary.ym === date.slice(0, 7) ? Number(date.slice(-2)) : 1;
        const end = daysInMonth(summary.ym);
        const daily = Math.floor(expense.remainingBudget / (end - start + 1));
        for (let day = start; day <= end; day += 1) {
          add(billDate(summary.ym, day), -(day === end ? expense.remainingBudget - daily * (end - start) : daily), expense.name, true);
        }
      } else add(when, -expense.remainingBudget, expense.name, expense.source === 'paylater' && !expense.dueKnown);
    }
    if (past) continue;
    for (const income of summary.incomes.filter((i) => !i.received && i.amount > 0)) {
      if (income.source !== 'salary') { complete = false; continue; }
      const when = payday(`${summary.ym}-01`);
      if (when >= date) add(when, income.amount, income.name);
      else complete = false;
    }
    add(billDate(summary.ym, daysInMonth(summary.ym)), -budget.protectedTotal, 'Alokasi terlindungi', true);
  }
  if (firstMonth) {
    for (let i = 0; i < installments; i += 1) {
      const ym = addMonths(firstMonth, i);
      events.push({ date: `${ym}-01` < date ? date : `${ym}-01`, amount: 0, name: 'Angsuran simulasi', slot: true, estimated: true });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  let balance = (anchor?.amount || 0) - (state.settings.payLaterCashFloor || 0);
  let minimum = { date, balance };
  let beforePayday = balance;
  let count = 0;
  let capacity = Infinity;
  const timeline = events.filter((event) => event.date <= horizon).map((event) => {
    balance += event.amount;
    if (event.slot) count += 1;
    if (balance < minimum.balance) minimum = { date: event.date, balance };
    if (event.date < nextPayday || (event.date === nextPayday && event.amount <= 0)) beforePayday = Math.min(beforePayday, balance);
    if (count) capacity = Math.min(capacity, Math.floor(balance / count));
    return { ...event, balance, count };
  });
  return { complete, nextPayday, horizon, minimum, beforePayday, capacity, timeline };
}

export function checkoutBudget(budgets, firstMonth, installments, cash, amount = 0) {
  const affected = budgets.filter((b) => diffMonths(firstMonth, b.ym) >= 0 && diffMonths(firstMonth, b.ym) < installments);
  const limiting = affected.reduce((best, b) => !best || b.room < best.room ? b : best, null);
  const complete = affected.length === installments && affected.every((b) => !b.missing.length);
  const room = limiting?.room ?? 0;
  const capacity = Math.max(0, cash.complete ? Math.min(room, cash.capacity) : room);
  const cashShortfall = cash.timeline.reduce((worst, item) => {
    const balance = item.balance - item.count * amount;
    return balance < worst.balance ? { date: item.date, balance } : worst;
  }, cash.minimum);
  return { complete, verified: complete && cash.complete, capacity,
    limitingMonth: limiting?.ym, total: amount * installments, cashShortfall,
    remaining: budgets.map((b) => ({ ym: b.ym, room: b.room - (affected.includes(b) ? amount : 0) })) };
}
