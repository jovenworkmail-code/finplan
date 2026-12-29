import { addMonths, diffMonths } from './format.js';

export function getDebtInstallmentForMonth(debt, ym) {
  const offset = diffMonths(debt.startMonth, ym);
  if (offset < 0 || offset >= debt.tenor) {
    return null;
  }
  const installmentNumber = offset + 1;
  const principalPerMonth = debt.principal > 0
    ? Math.round(debt.principal * (offset + 1) / debt.tenor) - Math.round(debt.principal * offset / debt.tenor)
    : 0;
  const amount = Number(debt.monthlyInstallment) || 0;
  return {
    debtId: debt.id,
    name: debt.name,
    provider: debt.provider || 'Lainnya',
    installmentNumber,
    tenor: debt.tenor,
    amount,
    principalShare: Math.min(amount, principalPerMonth),
    interestShare: Math.max(0, amount - Math.min(amount, principalPerMonth)),
    dueDay: debt.dueDay || 1
  };
}

export function computeDebtDashboard(debts, referenceYm, months) {
  let latestEndMonth = null;
  let totalRemainingAll = 0;
  let totalOriginalAll = 0;
  let totalPaidAll = 0;

  const items = (debts || []).map((debt) => {
    const endMonth = addMonths(debt.startMonth, Math.max(0, debt.tenor - 1));
    if (!latestEndMonth || diffMonths(latestEndMonth, endMonth) > 0) {
      latestEndMonth = endMonth;
    }
    const elapsed = Math.max(0, Math.min(debt.tenor, diffMonths(debt.startMonth, referenceYm)));
    const historicalPaid = Math.min(debt.tenor, Math.max(0,
      typeof debt.paidCount === 'number' ? debt.paidCount : months ? 0 : elapsed));
    const paidActual = months ? Object.entries(months).filter(([ym, month]) => {
      const offset = diffMonths(debt.startMonth, ym);
      return offset >= historicalPaid && offset < debt.tenor && month.itemStates?.[`debt:${debt.id}`]?.paid;
    }).length : 0;
    const paidInstallments = Math.min(debt.tenor, historicalPaid + paidActual);
    const remainingInstallments = Math.max(0, debt.tenor - paidInstallments);
    const totalContract = debt.monthlyInstallment * debt.tenor;
    const paidAmount = debt.monthlyInstallment * paidInstallments;
    const remainingAmount = debt.monthlyInstallment * remainingInstallments;

    totalOriginalAll += totalContract;
    totalPaidAll += paidAmount;
    totalRemainingAll += remainingAmount;

    const currentInfo = getDebtInstallmentForMonth(debt, referenceYm);

    return {
      ...debt,
      endMonth,
      paidInstallments,
      remainingInstallments,
      totalContract,
      paidAmount,
      remainingAmount,
      principalPerMonth: debt.principal > 0 ? Math.round(debt.principal / debt.tenor) : 0,
      isActiveInRef: Boolean(currentInfo),
      currentInstallment: currentInfo
    };
  });

  const debtFreeMonth = latestEndMonth ? addMonths(latestEndMonth, 1) : null;
  const progressPct = totalOriginalAll > 0 ? totalPaidAll / totalOriginalAll : 1;

  return {
    items,
    totalOriginalAll,
    totalPaidAll,
    totalRemainingAll,
    progressPct,
    latestEndMonth,
    debtFreeMonth
  };
}

export function computeLimitRestored(debts, ym, providerFilter = '') {
  let totalPayment = 0;
  let totalPrincipalRestored = 0;
  let totalFeeInterest = 0;
  const breakdown = [];

  for (const debt of debts || []) {
    if (providerFilter && (debt.provider || '').toLowerCase() !== providerFilter.toLowerCase()) {
      continue;
    }
    const inst = getDebtInstallmentForMonth(debt, ym);
    if (!inst) continue;
    totalPayment += inst.amount;
    totalPrincipalRestored += inst.principalShare;
    totalFeeInterest += inst.interestShare;
    breakdown.push(inst);
  }

  return {
    totalPayment,
    totalPrincipalRestored,
    totalFeeInterest,
    breakdown
  };
}

export function simulateNewLoan({
  principal = 0,
  tenor = 1,
  provisiPct = 1.0,
  upfrontFeePct = 3.87,
  monthlyInterestPct = 1.54,
  monthlyFeePct = 4.69,
  vatPct = 11.0
}) {
  const p = Math.max(0, Number(principal) || 0);
  const t = Math.max(1, Math.round(Number(tenor) || 1));

  const provisi = Math.round(p * (provisiPct / 100));
  const upfrontFee = Math.round(p * (upfrontFeePct / 100));
  const upfrontVat = Math.round(upfrontFee * (vatPct / 100));
  const totalUpfrontDeduction = provisi + upfrontFee + upfrontVat;
  const netDisbursed = Math.max(0, p - totalUpfrontDeduction);

  const monthlyInterest = Math.round(p * (monthlyInterestPct / 100));
  const monthlyFee = Math.round(p * (monthlyFeePct / 100));
  const monthlyVat = Math.round(monthlyFee * (vatPct / 100));

  const totalInterest = monthlyInterest * t;
  const totalMonthlyFees = (monthlyFee + monthlyVat) * t;
  const totalRepayment = p + totalInterest + totalMonthlyFees;
  const monthlyInstallment = Math.round(totalRepayment / t);
  const totalCost = totalRepayment - netDisbursed;
  const effectiveCostPct = netDisbursed > 0 ? totalCost / netDisbursed : 0;

  return {
    principal: p,
    tenor: t,
    provisi,
    upfrontFee,
    upfrontVat,
    totalUpfrontDeduction,
    netDisbursed,
    monthlyInterest,
    monthlyFee,
    monthlyVat,
    monthlyInstallment,
    totalRepayment,
    totalCost,
    effectiveCostPct
  };
}
