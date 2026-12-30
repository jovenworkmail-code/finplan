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
      id, refId: platform.id, source: 'paylater', scheduleType: 'scheduled', category: 'Utang & Cicilan',
      name: platform.name, plannedAmount: bill.totalIdr, amount: bill.totalIdr,
      paid: paidAmount >= bill.totalIdr, paidAmount, dueDay: Number(dueDate.slice(-2)),
      dueDate, dueKnown: Boolean(bill.dueDate || platform.dueDay), dueConfirmed: Boolean(bill.dueDate || platform.dueDay),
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
  return Object.entries(state.months || {}).flatMap(([billYm, month]) =>
    Object.entries(month.itemStates || {}).flatMap(([id, status]) =>
      id.startsWith('paylater:')
        ? (status.payments || []).filter((p) => {
            const paidYm = String(p.date || '').slice(0, 7);
            const effectiveYm = paidYm && paidYm < billYm ? billYm : paidYm;
            return effectiveYm === paymentMonth;
          })
        : []));
}

export function payLaterBudget(state, summary) {
  const ym = summary.ym;
  const entries = summary.expenses.filter((e) => e.source === 'paylater');
  const total = entries.reduce((sum, e) => sum + e.amount, 0);
  const unpaid = entries.reduce((sum, e) => sum + e.remainingBudget, 0);
  const reserve = state.months?.[ym]?.payLaterReserve || 0;
  const limit = state.settings.payLaterLimit;
  const emergencyTotal = summary.emergencyTotal || 0;
  const protectedTotal = state.settings.payLaterProtected || 0;
  const expenses = Math.max(0, summary.totalExpense - total - emergencyTotal);
  const salarySpace = summary.baseIncome - expenses - emergencyTotal - protectedTotal - total;
  const limitSpace = limit == null ? null : limit - total;
  const room = limitSpace == null ? salarySpace : Math.min(salarySpace, limitSpace);
  const missing = activePlatforms(state, ym).filter((p) =>
    !Object.hasOwn(state.months?.[ym]?.payLaterBills || {}, p.id));
  return {
    ym, total, unpaid, reserve, limit, limitSpace, expenses, emergencyTotal, protectedTotal,
    projectedSavings: summary.savingsAllocation || 0,
    projectedDiscretionary: summary.discretionaryAllowance || 0,
    income: summary.baseIncome, salarySpace, room, missing, entries,
    uncovered: Math.max(0, unpaid - reserve), coverage: unpaid > 0 ? Math.min(reserve, unpaid) / unpaid : null
  };
}

export function projectCash(state, summaries, anchor, firstMonth, installments = 1) {
  const date = anchor?.date || todayIso();
  const currentYm = date.slice(0, 7);
  const events = [];
  const add = (when, amount, name, estimated = false, source = 'scheduled') => {
    if (amount) events.push({ date: when < date ? date : when, amount, name, estimated, source });
  };
  const parseDate = (value) => new Date(...value.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0)));
  const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const payday = (value) => local(getNextPaydayDate(state.settings.paydayDay, parseDate(value), state.settings.paydayMode));
  const nextPayday = payday(date);
  const lastBudgetMonth = firstMonth ? addMonths(firstMonth, 2) : summaries.at(-2)?.ym || currentYm;
  const horizon = payday(`${addMonths(lastBudgetMonth, 1)}-01`);
  const horizonYm = horizon.slice(0, 7);
  let baseComplete = Boolean(
    anchor && validAmount(anchor.amount) && anchor.date === todayIso() && !anchor.needsConfirmation && state.settings.payLaterCashFloor != null
  );
  const flexibleItems = [];
  const lockedItems = [];
  const unconfirmedDates = [];
  const flexibleByMonth = Object.create(null);
  const lockedByMonth = Object.create(null);
  let lockedEmergencyTotal = 0;
  let lockedProtectedTotal = 0;
  for (const summary of summaries) {
    const budget = payLaterBudget(state, summary);
    const past = summary.ym < currentYm;
    baseComplete = baseComplete && (past || summary.ym > lastBudgetMonth || budget.missing.length === 0);
    if (summary.ym > horizonYm) continue;
    for (const expense of summary.unpaidList) {
      const kind = expense.scheduleType || (
        expense.category === 'Biaya Hidup' ? 'flexible'
          : expense.category === 'Dana Darurat' ? 'locked'
            : 'scheduled'
      );
      if (kind === 'flexible') {
        if (past) continue;
        flexibleItems.push({
          id: expense.id,
          ym: summary.ym,
          name: expense.name,
          category: expense.category,
          remaining: expense.remainingBudget,
          amount: expense.amount,
          spent: expense.loggedSpent || 0
        });
        flexibleByMonth[summary.ym] = (flexibleByMonth[summary.ym] || 0) + expense.remainingBudget;
        continue;
      }
      if (kind === 'locked') {
        if (past) continue;
        lockedItems.push({
          id: expense.id,
          ym: summary.ym,
          name: expense.name,
          category: expense.category,
          remaining: expense.remainingBudget,
          kind: 'emergency'
        });
        lockedEmergencyTotal += expense.remainingBudget;
        lockedByMonth[summary.ym] = (lockedByMonth[summary.ym] || 0) + expense.remainingBudget;
        continue;
      }
      if (past && !['paylater', 'debt'].includes(expense.source)) continue;
      const when = expense.dueDate || billDate(summary.ym, expense.dueDay);
      const confirmed = expense.source === 'paylater' ? Boolean(expense.dueKnown) : Boolean(expense.dueConfirmed);
      if (!confirmed && when <= horizon) {
        unconfirmedDates.push({
          id: expense.id,
          ym: summary.ym,
          name: expense.name,
          amount: expense.remainingBudget,
          kind: 'expense',
          date: when < date ? date : when
        });
      }
      add(when, -expense.remainingBudget, expense.name, !confirmed, expense.source);
    }
    if (past) continue;
    for (const income of summary.incomes.filter((i) => !i.received && i.amount > 0)) {
      if (income.source !== 'salary') {
        const hasValidDate = typeof income.receiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(income.receiveDate);
        if (hasValidDate && income.receiveDate >= date) {
          add(income.receiveDate, income.amount, income.name, false, 'extra');
        } else {
          if (hasValidDate) add(date, income.amount, income.name, true, 'extra');
          unconfirmedDates.push({
            id: income.id,
            ym: summary.ym,
            name: income.name,
            amount: income.amount,
            kind: 'income'
          });
        }
        continue;
      }
      const when = payday(`${summary.ym}-01`);
      if (when >= date) add(when, income.amount, income.name, false, 'salary');
      else baseComplete = false;
    }
    if (budget.protectedTotal > 0 && summary.ym <= lastBudgetMonth) {
      lockedItems.push({
        id: `protected:${summary.ym}`,
        ym: summary.ym,
        name: 'Tabungan terlindungi',
        category: 'Tabungan',
        remaining: budget.protectedTotal,
        kind: 'protected'
      });
      lockedProtectedTotal += budget.protectedTotal;
      lockedByMonth[summary.ym] = (lockedByMonth[summary.ym] || 0) + budget.protectedTotal;
    }
  }
  if (firstMonth) {
    for (let i = 0; i < installments; i += 1) {
      const ym = addMonths(firstMonth, i);
      events.push({ date: `${ym}-01` < date ? date : `${ym}-01`, amount: 0, name: 'Angsuran simulasi', slot: true, estimated: true, source: 'simulation' });
    }
  }
  events.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  const flexibleTotal = flexibleItems.reduce((sum, item) => sum + item.remaining, 0);
  const lockedTotal = lockedItems.reduce((sum, item) => sum + item.remaining, 0);
  const unscheduledTotal = flexibleTotal + lockedTotal;
  const unscheduledMonths = Array.from(new Set([...Object.keys(flexibleByMonth), ...Object.keys(lockedByMonth)])).sort();
  const reservedUpTo = (ym) => unscheduledMonths.reduce((sum, key) => (
    key <= ym ? sum + (flexibleByMonth[key] || 0) + (lockedByMonth[key] || 0) : sum
  ), 0);
  const startBalance = (anchor?.amount || 0) - (state.settings.payLaterCashFloor || 0);
  const startReserved = reservedUpTo(currentYm);
  let balance = startBalance;
  let scheduledMinimum = { date, balance: startBalance };
  let minimum = { date, balance: startBalance - startReserved };
  let beforePayday = startBalance - startReserved;
  let count = 0;
  let capacity = Infinity;
  const timeline = events.filter((event) => event.date <= horizon).map((event) => {
    balance += event.amount;
    if (event.slot) count += 1;
    const evYm = event.date.slice(0, 7);
    const effectiveBalance = balance - reservedUpTo(evYm);
    if (balance < scheduledMinimum.balance) scheduledMinimum = { date: event.date, balance };
    if (effectiveBalance < minimum.balance) minimum = { date: event.date, balance: effectiveBalance };
    if (event.date < nextPayday || (event.date === nextPayday && event.amount <= 0)) {
      beforePayday = Math.min(beforePayday, effectiveBalance);
    }
    if (count) capacity = Math.min(capacity, Math.floor(effectiveBalance / count));
    return { ...event, balance, effectiveBalance, count };
  });
  const hasUnconfirmedDates = unconfirmedDates.length > 0;
  const hasFlexible = flexibleTotal > 0;
  const certainty = !baseComplete ? 'incomplete' : (hasUnconfirmedDates || hasFlexible) ? 'estimated' : 'verified';
  const complete = certainty === 'verified';
  const flexible = {
    total: flexibleTotal,
    currentMonthTotal: flexibleByMonth[currentYm] || 0,
    byMonth: flexibleByMonth,
    items: flexibleItems
  };
  const locked = {
    total: lockedTotal,
    currentMonthTotal: lockedByMonth[currentYm] || 0,
    emergencyTotal: lockedEmergencyTotal,
    protectedTotal: lockedProtectedTotal,
    byMonth: lockedByMonth,
    items: lockedItems
  };
  return {
    startDate: date, complete, certainty, hasUnconfirmedDates, hasFlexible, unconfirmedDates,
    flexible, locked, unscheduledTotal,
    nextPayday, horizon, minimum, scheduledMinimum, beforePayday, capacity, timeline
  };
}

export function sliceCashByMonth(projection, ym, anchorAmount = 0, floor = 0) {
  const timeline = projection.timeline.filter((e) => e.date.slice(0, 7) === ym);
  const prior = projection.timeline.filter((e) => e.date.slice(0, 7) < ym);
  const startBalance = prior.length ? prior.at(-1).balance + floor : anchorAmount;
  const flexibleItems = projection.flexible.items.filter((i) => i.ym === ym);
  const lockedItems = projection.locked.items.filter((i) => i.ym === ym);
  const flexibleTotal = flexibleItems.reduce((sum, i) => sum + i.remaining, 0);
  const lockedTotal = lockedItems.reduce((sum, i) => sum + i.remaining, 0);
  const unscheduledTotal = flexibleTotal + lockedTotal;
  const unconfirmedDates = projection.unconfirmedDates.filter((u) => u.ym === ym);
  const reservedUpToMonth =
    Object.entries(projection.flexible.byMonth).reduce((s, [k, v]) => (k <= ym ? s + v : s), 0) +
    Object.entries(projection.locked.byMonth).reduce((s, [k, v]) => (k <= ym ? s + v : s), 0);
  const enterDate = projection.startDate && projection.startDate.slice(0, 7) === ym ? projection.startDate : `${ym}-01`;
  const enterEffective = (startBalance - floor) - reservedUpToMonth;
  const minimum = timeline.reduce(
    (worst, e) => (e.effectiveBalance < worst.balance ? { date: e.date, balance: e.effectiveBalance } : worst),
    { date: enterDate, balance: enterEffective }
  );
  return {
    ym,
    startBalance,
    minimum,
    timeline,
    flexible: { total: flexibleTotal, items: flexibleItems },
    locked: { total: lockedTotal, items: lockedItems },
    unscheduledTotal,
    unconfirmedDates
  };
}

export function checkoutBudget(budgets, firstMonth, installments, cash, amount = 0) {
  const affected = budgets.filter((b) => diffMonths(firstMonth, b.ym) >= 0 && diffMonths(firstMonth, b.ym) < installments);
  const limiting = affected.reduce((best, b) => !best || b.room < best.room ? b : best, null);
  const complete = affected.length === installments && affected.every((b) => !b.missing.length);
  const room = limiting?.room ?? 0;
  const hasCash = cash.certainty ? cash.certainty !== 'incomplete' : cash.complete;
  const capacity = Math.max(0, hasCash ? Math.min(room, cash.capacity) : room);
  const cashShortfall = cash.timeline.reduce((worst, item) => {
    const baseBal = item.effectiveBalance ?? item.balance;
    const balance = baseBal - item.count * amount;
    return balance < worst.balance ? { date: item.date, balance } : worst;
  }, cash.minimum);
  const certainty = !complete ? 'incomplete' : (cash.certainty || (cash.complete ? 'verified' : 'incomplete'));
  return {
    complete, verified: certainty === 'verified', certainty,
    hasFlexible: Boolean(cash.hasFlexible), hasUnconfirmedDates: Boolean(cash.hasUnconfirmedDates),
    capacity, limitingMonth: limiting?.ym, total: amount * installments, cashShortfall,
    remaining: budgets.map((b) => ({ ym: b.ym, room: b.room - (affected.includes(b) ? amount : 0) }))
  };
}
