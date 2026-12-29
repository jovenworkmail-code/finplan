export const DEFAULT_SCENARIOS = [
  { id: 'pessimistic', label: 'Pesimis (Drawdown)', rate: -0.2184 },
  { id: 'moderate', label: 'Moderat (CAGR 3Y)', rate: 0.0757 },
  { id: 'optimistic', label: 'Optimis (CAGR 1Y)', rate: 0.13 },
  { id: 'very_optimistic', label: 'Sangat Optimis (YTD)', rate: 0.1497 }
];

export function simulateAllocationPath(contributions, mmAllocation, mmAnnualRate, eqAnnualRate, lastMonthCash = true) {
  const wMm = Math.max(0, Math.min(1, Number(mmAllocation) || 0));
  const wEq = 1 - wMm;
  const rMm = Number(mmAnnualRate) || 0;
  const rEq = Number(eqAnnualRate) || 0;

  let mmBal = 0;
  let eqBal = 0;
  let totalContributed = 0;
  let totalMmContrib = 0;
  let totalEqContrib = 0;
  const rows = [];

  const lastIdx = contributions.length - 1;

  for (let i = 0; i < contributions.length; i += 1) {
    const item = contributions[i];
    const dep = Math.max(0, Number(item.amount) || 0);
    const isCash = lastMonthCash && i === lastIdx;
    totalContributed += dep;

    if (isCash) {
      const totalBalance = mmBal + eqBal + dep;
      const profit = totalBalance - totalContributed;
      rows.push({
        ym: item.ym,
        deposit: dep,
        isCash: true,
        mmDeposit: 0,
        eqDeposit: 0,
        mmBalance: mmBal,
        eqBalance: eqBal,
        totalBalance,
        cumulativeDeposit: totalContributed,
        profit,
        returnPct: totalContributed > 0 ? profit / totalContributed : 0
      });
    } else {
      const mmDep = dep * wMm;
      const eqDep = dep * wEq;
      totalMmContrib += mmDep;
      totalEqContrib += eqDep;
      mmBal = (mmBal + mmDep) * Math.pow(1 + rMm, 1 / 12);
      eqBal = (eqBal + eqDep) * Math.pow(1 + rEq, 1 / 12);
      const totalBalance = mmBal + eqBal;
      const profit = totalBalance - totalContributed;
      rows.push({
        ym: item.ym,
        deposit: dep,
        isCash: false,
        mmDeposit: mmDep,
        eqDeposit: eqDep,
        mmBalance: mmBal,
        eqBalance: eqBal,
        totalBalance,
        cumulativeDeposit: totalContributed,
        profit,
        returnPct: totalContributed > 0 ? profit / totalContributed : 0
      });
    }
  }

  const finalRow = rows[rows.length - 1] || {
    totalBalance: 0,
    cumulativeDeposit: 0,
    profit: 0,
    returnPct: 0,
    mmBalance: 0,
    eqBalance: 0
  };

  return {
    rows,
    totalContributed,
    totalMmContrib,
    totalEqContrib,
    finalMmBalance: finalRow.mmBalance,
    finalEqBalance: finalRow.eqBalance,
    finalBalance: finalRow.totalBalance,
    profit: finalRow.profit,
    returnPct: finalRow.returnPct
  };
}

export function simulateGoalScenarios(goal, contributions) {
  const scenarios = goal.scenarios && goal.scenarios.length ? goal.scenarios : DEFAULT_SCENARIOS;
  const mmAlloc = Number(goal.mmAllocation ?? 0.7);
  const mmRate = Number(goal.mmReturn ?? 0.0559);
  const lastCash = goal.lastMonthCash !== false;

  const bench100Mm = simulateAllocationPath(contributions, 1, mmRate, 0, lastCash);

  const activeScenarios = scenarios.map((sc) => {
    const res = simulateAllocationPath(contributions, mmAlloc, mmRate, sc.rate, lastCash);
    return {
      ...sc,
      ...res,
      blendedRate: mmAlloc * mmRate + (1 - mmAlloc) * sc.rate,
      diffVsMm: res.finalBalance - bench100Mm.finalBalance
    };
  });

  const fiftyFiftyScenarios = scenarios.map((sc) => {
    const res = simulateAllocationPath(contributions, 0.5, mmRate, sc.rate, lastCash);
    return {
      ...sc,
      ...res,
      blendedRate: 0.5 * mmRate + 0.5 * sc.rate,
      diffVsMm: res.finalBalance - bench100Mm.finalBalance
    };
  });

  const selected = activeScenarios.find((s) => s.id === goal.activeScenarioId) || activeScenarios[1] || activeScenarios[0];

  return {
    selected,
    benchmarkMm: bench100Mm,
    activeScenarios,
    fiftyFiftyScenarios
  };
}

export function computeTripBudget(tripBudget, availableFunds = 0) {
  const rate = Math.max(1, Number(tripBudget?.exchangeRate) || 105);
  const items = (tripBudget?.items || []).map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const unitIdr = Math.max(0, Number(item.unitIdr) || 0);
    const totalIdr = qty * unitIdr;
    const totalForeign = Math.round(totalIdr / rate);
    const realizedIdr = Math.max(0, Number(item.realizedIdr) || 0);
    return {
      ...item,
      qty,
      unitIdr,
      totalIdr,
      totalForeign,
      realizedIdr
    };
  });

  const totalEstimatedIdr = items.reduce((s, x) => s + x.totalIdr, 0);
  const totalEstimatedForeign = items.reduce((s, x) => s + x.totalForeign, 0);
  const totalRealizedIdr = items.reduce((s, x) => s + x.realizedIdr, 0);
  const remainingToPayIdr = Math.max(0, totalEstimatedIdr - totalRealizedIdr);
  const surplusIdr = availableFunds - totalEstimatedIdr;

  const byCategoryMap = {};
  for (const item of items) {
    const cat = item.category || 'Lainnya';
    if (!byCategoryMap[cat]) {
      byCategoryMap[cat] = { category: cat, estimatedIdr: 0, realizedIdr: 0 };
    }
    byCategoryMap[cat].estimatedIdr += item.totalIdr;
    byCategoryMap[cat].realizedIdr += item.realizedIdr;
  }
  const byCategory = Object.values(byCategoryMap).map((c) => ({
    ...c,
    estimatedForeign: Math.round(c.estimatedIdr / rate),
    sharePct: totalEstimatedIdr > 0 ? c.estimatedIdr / totalEstimatedIdr : 0
  }));

  return {
    rate,
    currencySymbol: tripBudget?.currencySymbol || '¥',
    currencyCode: tripBudget?.currencyCode || 'JPY',
    items,
    totalEstimatedIdr,
    totalEstimatedForeign,
    totalRealizedIdr,
    remainingToPayIdr,
    availableFunds,
    surplusIdr,
    isSurplus: surplusIdr >= 0,
    byCategory
  };
}
