import { payLaterEntries, payLaterPayments, replacesLegacy, validMonth } from './paylater.js';
import { daysInMonth, diffMonths, listYearMonths, addMonths } from './format.js';
import { getDebtInstallmentForMonth } from './debt.js';

export function computeRecurringAmount(item, ym) {
  if (item.overrides && Object.prototype.hasOwnProperty.call(item.overrides, ym)) {
    return Number(item.overrides[ym]) || 0;
  }
  if (item.startMonth && diffMonths(item.startMonth, ym) < 0) {
    return 0;
  }
  if (item.endMonth && diffMonths(item.endMonth, ym) > 0) {
    return 0;
  }
  if (item.mode === 'per_day') {
    return Math.round((Number(item.dailyAmount) || 0) * daysInMonth(ym));
  }
  if (item.mode === 'periodic') {
    const start = item.startMonth || ym;
    const interval = Math.max(1, Number(item.intervalMonths) || 1);
    const offset = diffMonths(start, ym);
    if (offset < 0 || offset % interval !== 0) {
      return 0;
    }
    const base = Number(item.amount) || 0;
    const bonus = offset === 0 ? Number(item.firstMonthExtra) || 0 : 0;
    return base + bonus;
  }
  return Number(item.amount) || 0;
}

export function getSalaryForMonth(settings, ym) {
  if (settings.salaryOverrides && Object.prototype.hasOwnProperty.call(settings.salaryOverrides, ym)) {
    return Number(settings.salaryOverrides[ym]) || 0;
  }
  if (Array.isArray(settings.salaryLines) && (settings.salaryLines.length > 0 || settings.salaryLinesMigrated)) {
    const matching = settings.salaryLines
      .filter((line) => {
        if (line.startMonth && diffMonths(line.startMonth, ym) < 0) return false;
        if (line.endMonth && diffMonths(line.endMonth, ym) > 0) return false;
        return true;
      })
      .sort((a, b) => String(b.startMonth || '').localeCompare(String(a.startMonth || '')));
    return matching.length > 0 ? (Number(matching[0].amount) || 0) : 0;
  }
  if (settings.salaryStartMonth && diffMonths(settings.salaryStartMonth, ym) < 0) {
    return 0;
  }
  if (settings.salaryChangeMonth && settings.newSalary && diffMonths(settings.salaryChangeMonth, ym) >= 0) {
    return Number(settings.newSalary) || 0;
  }
  return Number(settings.baseSalary) || 0;
}

export function buildMonthEntries(state, ym) {
  const monthRecord = (state.months && state.months[ym]) || {};
  const itemStates = monthRecord.itemStates || {};
  const incomeStates = monthRecord.incomeStates || {};

  const salaryAmount = getSalaryForMonth(state.settings, ym);
  const salaryId = `salary:${ym}`;
  const salaryState = incomeStates[salaryId] || {};
  const incomes = [
    {
      id: salaryId,
      name: 'Gaji Bersih Bulanan',
      amount: typeof salaryState.actualAmount === 'number' ? salaryState.actualAmount : salaryAmount,
      plannedAmount: salaryAmount,
      received: Boolean(salaryState.received),
      source: 'salary',
      note: 'Gaji rutin bulanan'
    }
  ];

  for (const extra of monthRecord.extraIncomes || []) {
    const extraState = incomeStates[extra.id] || {};
    const planned = Number(extra.amount) || 0;
    incomes.push({
      id: extra.id,
      name: extra.name,
      amount: typeof extraState.actualAmount === 'number' ? extraState.actualAmount : planned,
      plannedAmount: planned,
      received: typeof extraState.received === 'boolean' ? extraState.received : Boolean(extra.received),
      receiveDate: extra.receiveDate || '',
      source: 'extra',
      note: extra.note || ''
    });
  }

  const expenses = payLaterEntries(state, ym);

  for (const debt of state.debts || []) {
    if (replacesLegacy(state, 'debt', debt.id, ym)) continue;
    const inst = getDebtInstallmentForMonth(debt, ym);
    if (!inst) continue;
    const entryId = `debt:${debt.id}`;
    const st = itemStates[entryId] || {};
    const plannedAmount = inst.amount;
    const effectiveAmount = typeof st.actualAmount === 'number' ? st.actualAmount : plannedAmount;
    const dueConfirmed = typeof debt.dueConfirmed === 'boolean'
      ? debt.dueConfirmed
      : Boolean(debt.dueDate || (debt.dueDay && Number(debt.dueDay) !== 1));
    expenses.push({
      id: entryId,
      refId: debt.id,
      source: 'debt',
      scheduleType: 'scheduled',
      category: 'Utang & Cicilan',
      name: `${debt.name} (${inst.installmentNumber}/${inst.tenor})`,
      plannedAmount,
      actualAmount: st.actualAmount ?? null,
      amount: effectiveAmount,
      paid: Boolean(st.paid),
      dueDay: debt.dueDay || 1,
      dueDate: debt.dueDate || '',
      dueConfirmed,
      icon: debt.icon || '',
      note: debt.note || `${debt.provider || 'Cicilan'}`
    });
  }

  for (const rec of state.recurring || []) {
    if (replacesLegacy(state, 'rec', rec.id, ym)) continue;
    const plannedAmount = computeRecurringAmount(rec, ym);
    if (plannedAmount <= 0) continue;
    const entryId = `rec:${rec.id}`;
    const st = itemStates[entryId] || {};
    const effectiveAmount = typeof st.actualAmount === 'number' ? st.actualAmount : plannedAmount;
    const category = rec.category || 'Rutin Wajib';
    const scheduleType = rec.scheduleType || (
      category === 'Biaya Hidup' ? 'flexible'
        : category === 'Dana Darurat' ? 'locked'
          : 'scheduled'
    );
    const dueConfirmed = typeof rec.dueConfirmed === 'boolean'
      ? rec.dueConfirmed
      : Boolean(rec.dueDate || (rec.dueDay && Number(rec.dueDay) !== 1));
    expenses.push({
      id: entryId,
      refId: rec.id,
      source: 'recurring',
      scheduleType,
      category,
      name: rec.name,
      plannedAmount,
      actualAmount: st.actualAmount ?? null,
      amount: effectiveAmount,
      paid: Boolean(st.paid),
      dueDay: rec.dueDay || 10,
      dueDate: rec.dueDate || '',
      dueConfirmed,
      icon: rec.icon || '',
      note: rec.note || ''
    });
  }

  for (const custom of monthRecord.customItems || []) {
    if (replacesLegacy(state, 'custom', custom.id, ym)) continue;
    const entryId = `custom:${custom.id}`;
    const st = itemStates[entryId] || {};
    const plannedAmount = Number(custom.amount) || 0;
    const effectiveAmount = typeof st.actualAmount === 'number' ? st.actualAmount : plannedAmount;
    const category = custom.category || 'Biaya Hidup';
    const scheduleType = custom.scheduleType || (
      category === 'Biaya Hidup' ? 'flexible'
        : category === 'Dana Darurat' ? 'locked'
          : 'scheduled'
    );
    const dueConfirmed = typeof custom.dueConfirmed === 'boolean'
      ? custom.dueConfirmed
      : Boolean(custom.dueDate || (custom.dueDay && Number(custom.dueDay) !== 1));
    expenses.push({
      id: entryId,
      refId: custom.id,
      source: 'custom',
      scheduleType,
      category,
      name: custom.name,
      plannedAmount,
      actualAmount: st.actualAmount ?? null,
      amount: effectiveAmount,
      paid: Boolean(st.paid),
      dueDay: custom.dueDay || 15,
      dueDate: custom.dueDate || '',
      dueConfirmed,
      icon: custom.icon || '',
      note: custom.note || ''
    });
  }

  const transactions = (state.transactions || [])
    .filter((tx) => String(tx.date || '').startsWith(ym))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  return { incomes, expenses, transactions };
}

function periodStart(state, ym) {
  const settings = state.settings;
  const dates = [
    settings.salaryStartMonth, settings.salaryChangeMonth, ...Object.keys(settings.salaryOverrides || {}),
    ...(settings.salaryLines || []).map((line) => line.startMonth),
    ...(state.recurring || []).map((item) => item.startMonth),
    ...(state.debts || []).map((item) => item.startMonth),
    ...Object.keys(state.months || {}), ...(state.transactions || []).map((tx) => tx.date?.slice(0, 7))
  ];
  if (!state.settings.carryoverEnabled) {
    return Object.keys(state.months || {}).filter((key) =>
      validMonth(key) && key <= ym && state.months[key].discretionaryAdvance > 0).sort()[0] || ym;
  }
  return dates.filter((key) => validMonth(key) && key < ym).sort()[0] || ym;
}

export function computeMonthSummary(state, ym, carryoverIn, incomingAdvanceOverride) {
  if (carryoverIn !== undefined || incomingAdvanceOverride != null) {
    return summarizeMonth(state, ym, carryoverIn || 0, incomingAdvanceOverride || 0, 0);
  }
  const start = periodStart(state, ym);
  let projection = 0;
  let actual = 0;
  let advance = 0;
  let summary;
  for (let key = start; key <= ym; key = addMonths(key, 1)) {
    summary = summarizeMonth(state, key, projection, advance, actual);
    if (state.settings.carryoverEnabled) {
      projection = summary.projectedRemainder;
      actual = summary.currentCashBalance;
    }
    advance = summary.remainingAdvanceDebt;
  }
  return summary || summarizeMonth(state, ym, 0, 0, 0);
}

function summarizeMonth(state, ym, carryoverIn, incomingAdvanceDebt, actualCarryover) {
  const { incomes, expenses, transactions } = buildMonthEntries(state, ym);
  const effectiveCarryover = state.settings.carryoverEnabled ? carryoverIn : 0;

  const baseIncome = incomes.reduce((sum, item) => sum + item.amount, 0);
  const receivedIncome = incomes.filter((i) => i.received).reduce((sum, item) => sum + item.amount, 0);
  const pendingIncome = baseIncome - receivedIncome;
  const totalIncome = baseIncome + effectiveCarryover;
  const totalReceivedIncome = receivedIncome + (state.settings.carryoverEnabled ? actualCarryover : 0);

  let debtTotal = 0;
  let rutinTotal = 0;
  let hidupTotal = 0;
  let emergencyTotal = 0;
  let otherPlannedTotal = 0;
  let paidBillsTotal = 0;
  let unpaidBillsTotal = 0;
  let paidCount = 0;

  const spentByEntry = Object.create(null);
  const paidSpentByEntry = Object.create(null);
  const entryIds = new Set(expenses.filter((e) => e.source !== 'paylater').map((e) => e.id));
  let unplannedTotal = 0;
  let unplannedPaidTotal = 0;
  const unplannedCategoryMap = Object.create(null);
  const getTxStatus = (tx) => (tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid');

  for (const tx of transactions) {
    const st = getTxStatus(tx);
    if (st === 'cancelled') continue;
    const amt = Number(tx.amount) || 0;
    if (entryIds.has(tx.budgetEntryId)) {
      spentByEntry[tx.budgetEntryId] = (spentByEntry[tx.budgetEntryId] || 0) + amt;
      if (st === 'paid') {
        paidSpentByEntry[tx.budgetEntryId] = (paidSpentByEntry[tx.budgetEntryId] || 0) + amt;
      }
    } else {
      unplannedTotal += amt;
      if (st === 'paid') {
        unplannedPaidTotal += amt;
      }
      const cat = tx.category || 'Di Luar Rencana';
      unplannedCategoryMap[cat] = (unplannedCategoryMap[cat] || 0) + amt;
    }
  }

  let budgetOverflowTotal = 0;
  const enrichedExpenses = expenses.map((exp) => {
    const paymentBill = exp.source === 'paylater';
    const loggedSpent = spentByEntry[exp.id] || 0;
    const paidLoggedSpent = paidSpentByEntry[exp.id] || 0;
    const overflow = Math.max(0, loggedSpent - exp.amount);
    const autoPaid = exp.amount > 0 && paidLoggedSpent >= exp.amount;
    const effectivePaid = exp.paid || autoPaid;
    const remainingBudget = effectivePaid ? 0 : Math.max(0, exp.amount - (paymentBill ? exp.paidAmount : loggedSpent));
    const cashSpentForItem = effectivePaid ? Math.max(exp.amount, paidLoggedSpent) : paidLoggedSpent;
    budgetOverflowTotal += overflow;

    if (exp.category === 'Utang & Cicilan') debtTotal += exp.amount;
    else if (exp.category === 'Rutin Wajib') rutinTotal += exp.amount;
    else if (exp.category === 'Biaya Hidup') hidupTotal += exp.amount;
    else if (exp.category === 'Dana Darurat') emergencyTotal += exp.amount;
    else otherPlannedTotal += exp.amount;

    if (!paymentBill) paidBillsTotal += cashSpentForItem;
    unpaidBillsTotal += remainingBudget;
    if (effectivePaid) {
      paidCount += 1;
    }

    return {
      ...exp,
      paid: effectivePaid,
      manualPaid: exp.paid,
      autoPaid,
      loggedSpent,
      paidLoggedSpent,
      remainingBudget,
      overflow
    };
  });

  paidBillsTotal += payLaterPayments(state, ym).reduce((sum, payment) => sum + payment.amount, 0);
  const plannedExpense = debtTotal + rutinTotal + hidupTotal + emergencyTotal + otherPlannedTotal;
  const dailyTransactionsTotal = transactions.reduce(
    (sum, tx) => (getTxStatus(tx) === 'cancelled' ? sum : sum + (Number(tx.amount) || 0)),
    0
  );
  const totalExpense = plannedExpense + unplannedTotal + budgetOverflowTotal;
  const currentCashBalance = totalReceivedIncome - paidBillsTotal - unplannedPaidTotal;
  const projectedRemainder = totalIncome - totalExpense;

  const unplannedByCategory = Object.entries(unplannedCategoryMap)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  const pct = Number(state.settings.discretionaryPct) || 0;
  const maxCap = Number(state.settings.discretionaryMax) || 0;
  const beforeSavingsStart = Boolean(
    state.settings.savingsStartMonth && diffMonths(state.settings.savingsStartMonth, ym) < 0
  );
  const positivePlanned = Math.max(0, baseIncome + Math.min(0, effectiveCarryover) - plannedExpense - budgetOverflowTotal);
  const baseDiscretionary = beforeSavingsStart
    ? positivePlanned
    : Math.min(maxCap > 0 ? maxCap : positivePlanned, Math.round(positivePlanned * pct));
  const baseSavings = beforeSavingsStart ? 0 : Math.max(0, positivePlanned - baseDiscretionary);

  const monthRecord = (state.months && state.months[ym]) || {};
  const advanceRepayment = Math.min(incomingAdvanceDebt, baseDiscretionary);
  const afterRepayDiscretionary = baseDiscretionary - advanceRepayment;
  const afterRepaySavings = baseSavings + advanceRepayment;
  const rawAdvance = Math.max(0, Number(monthRecord.discretionaryAdvance) || 0);
  const discretionaryAdvance = beforeSavingsStart ? 0 : Math.min(rawAdvance, afterRepaySavings);

  const discretionaryAllowance = afterRepayDiscretionary + discretionaryAdvance;
  const grossSavings = afterRepaySavings - discretionaryAdvance;
  const remainingAdvanceDebt = incomingAdvanceDebt - advanceRepayment + discretionaryAdvance;

  const discretionarySpent = Math.min(discretionaryAllowance, unplannedTotal);
  const unplannedOverflow = Math.max(0, unplannedTotal - discretionaryAllowance);
  const discretionaryRemaining = discretionaryAllowance - discretionarySpent;
  const savingsAllocation = Math.max(0, grossSavings - unplannedOverflow);

  const unpaidList = enrichedExpenses
    .filter((e) => !e.paid)
    .sort((a, b) => (a.dueDay || 31) - (b.dueDay || 31));

  return {
    ym,
    days: daysInMonth(ym),
    incomes,
    expenses: enrichedExpenses,
    transactions,
    carryoverIn: effectiveCarryover,
    baseIncome,
    receivedIncome,
    pendingIncome,
    totalIncome,
    totalReceivedIncome,
    debtTotal,
    rutinTotal,
    hidupTotal,
    emergencyTotal,
    otherPlannedTotal,
    plannedExpense,
    dailyTransactionsTotal,
    unplannedTotal,
    unplannedByCategory,
    budgetOverflowTotal,
    totalExpense,
    paidBillsTotal,
    unpaidBillsTotal,
    paidCount,
    totalBillsCount: enrichedExpenses.length,
    currentCashBalance,
    projectedRemainder,
    discretionaryAllowance,
    discretionarySpent,
    discretionaryRemaining,
    discretionaryAdvance,
    advanceRepayment,
    incomingAdvanceDebt,
    remainingAdvanceDebt,
    maxAdvanceAvailable: afterRepaySavings,
    beforeSavingsStart,
    savingsAllocation,
    unpaidList
  };
}

export function computeYearSummary(state, year) {
  const ymList = listYearMonths(year);
  const months = [];
  let cumulativeSavings = 0;

  let totalIncome = 0;
  let totalDebt = 0;
  let totalRutin = 0;
  let totalHidup = 0;
  let totalDailyTx = 0;
  let totalExpense = 0;
  let totalRemainder = 0;
  let totalDiscretionary = 0;
  let totalSavings = 0;

  for (const ym of ymList) {
    const summary = computeMonthSummary(state, ym);
    cumulativeSavings += summary.savingsAllocation;

    totalIncome += summary.baseIncome;
    totalDebt += summary.debtTotal;
    totalRutin += summary.rutinTotal;
    totalHidup += summary.hidupTotal;
    totalDailyTx += summary.dailyTransactionsTotal;
    totalExpense += summary.totalExpense;
    totalRemainder += summary.baseIncome - summary.totalExpense;
    totalDiscretionary += summary.discretionaryAllowance;
    totalSavings += summary.savingsAllocation;

    months.push({
      ...summary,
      cumulativeSavings
    });
  }

  return {
    year,
    months,
    totals: {
      totalIncome,
      totalDebt,
      totalRutin,
      totalHidup,
      totalDailyTx,
      totalExpense,
      totalRemainder,
      totalDiscretionary,
      totalSavings
    }
  };
}
