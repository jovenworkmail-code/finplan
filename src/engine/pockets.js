import { computeMonthSummary } from './cashflow.js';

export function getSavingsReserveForMonth(state, ym) {
  return (state.pockets || [])
    .filter((p) => p.role === 'custom' && p.deductFromSavings && (!p.targetMonth || p.targetMonth === ym))
    .reduce((sum, p) => sum + Math.max(0, Number(p.fixedAmount) || 0), 0);
}

export function getNetSavingsForMonth(state, ym, savingsAllocation) {
  return Math.max(0, (Number(savingsAllocation) || 0) - getSavingsReserveForMonth(state, ym));
}

export function computePockets(state, ym) {
  const summary = computeMonthSummary(state, ym);
  const pocketConfig = state.pockets || [];
  const monthRecord = (state.months && state.months[ym]) || {};
  const transferStates = monthRecord.pocketTransfers || {};
  const transferAmounts = monthRecord.pocketTransferAmounts || {};

  const activeGoal = (state.goals && state.goals[0]) || { mmAllocation: 0.7 };
  const mmPct = Number(activeGoal.mmAllocation ?? 0.7);
  const eqPct = 1 - mmPct;

  const sinkingMonthly = (state.recurring || [])
    .filter((r) => r.mode === 'periodic' && r.sinkingFund)
    .reduce((sum, r) => sum + Math.round((Number(r.amount) || 0) / Math.max(1, Number(r.intervalMonths) || 1)), 0);

  const periodicBilledThisMonth = summary.expenses
    .filter((e) => {
      const rec = (state.recurring || []).find((r) => r.id === e.refId);
      return rec && rec.mode === 'periodic' && rec.sinkingFund;
    })
    .reduce((sum, e) => sum + e.amount, 0);

  const visibleConfig = pocketConfig.filter((p) => p.role !== 'custom' || !p.targetMonth || p.targetMonth === ym);
  const customFromSavings = visibleConfig
    .filter((p) => p.role === 'custom' && p.deductFromSavings)
    .reduce((sum, p) => sum + Math.max(0, Number(p.fixedAmount) || 0), 0);
  const sinkingAmount = periodicBilledThisMonth > 0 ? 0 : Math.min(sinkingMonthly, summary.savingsAllocation);
  const netSavingsPocket = Math.max(0, summary.savingsAllocation - sinkingAmount - customFromSavings);

  const amountByRole = {
    bills: summary.debtTotal + summary.rutinTotal,
    sinking: sinkingAmount,
    living: summary.hidupTotal,
    emergency: summary.emergencyTotal,
    discretionary: summary.discretionaryAllowance,
    savings: netSavingsPocket
  };

  const pockets = visibleConfig.map((p) => {
    const amount = p.role === 'custom'
      ? Number(p.fixedAmount) || 0
      : (amountByRole[p.role] ?? 0);
    const transferred = Boolean(transferStates[p.id]);
    const extra = p.role === 'savings'
      ? {
          mmAmount: Math.round(amount * mmPct),
          eqAmount: Math.max(0, amount - Math.round(amount * mmPct)),
          mmPct,
          eqPct
        }
      : p.role === 'discretionary'
        ? {
            spent: summary.discretionarySpent,
            remaining: summary.discretionaryRemaining,
            advance: summary.discretionaryAdvance,
            repayment: summary.advanceRepayment
          }
        : null;
    return {
      ...p,
      amount,
      transferred,
      transferredAmount: transferred ? (transferAmounts[p.id] ?? amount) : 0,
      extra
    };
  });

  const totalAllocated = pockets.reduce((sum, p) => sum + p.amount, 0);
  const totalTransferred = pockets.reduce((sum, p) => sum + p.transferredAmount, 0);
  const mainPocketRemaining = summary.totalReceivedIncome === 0 ? 0 : summary.totalReceivedIncome - totalTransferred;
  const unallocated = summary.totalIncome - totalAllocated;

  return {
    ym,
    totalIncome: summary.totalIncome,
    totalReceivedIncome: summary.totalReceivedIncome,
    pendingIncome: summary.pendingIncome,
    pockets,
    totalAllocated,
    totalTransferred,
    mainPocketRemaining,
    unallocated,
    allTransferred: pockets.filter((p) => p.amount > 0).every((p) => p.transferred),
    discretionaryAdvance: summary.discretionaryAdvance,
    advanceRepayment: summary.advanceRepayment,
    remainingAdvanceDebt: summary.remainingAdvanceDebt,
    maxAdvanceAvailable: summary.maxAdvanceAvailable,
    beforeSavingsStart: summary.beforeSavingsStart
  };
}
