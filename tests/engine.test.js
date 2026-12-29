import { describe, it, expect } from 'vitest';
import { computeMonthSummary, computeYearSummary, getSalaryForMonth } from '../src/engine/cashflow.js';
import { computePockets } from '../src/engine/pockets.js';
import { computeDebtDashboard, computeLimitRestored, simulateNewLoan } from '../src/engine/debt.js';
import { simulateGoalScenarios, computeTripBudget } from '../src/engine/invest.js';
import { groupDueBillsByDate, buildGroupedIcs, getUpcomingReminders } from '../src/engine/reminders.js';
import { getLastWorkdayOfMonth, daysUntilPayday } from '../src/engine/format.js';
import { createEmptyState } from '../src/store/defaults.js';

function createExcelReferenceFixture() {
  const state = createEmptyState('2027-01');
  state.onboarded = true;
  state.settings = {
    ...state.settings,
    baseSalary: 5200000,
    newSalary: 6100000,
    salaryChangeMonth: '2027-02',
    paydayDay: 31,
    discretionaryPct: 0.2,
    discretionaryMax: 500000,
    carryoverEnabled: false
  };
  state.debts = [
    { id: 'gp1', name: 'Pinjaman A1', provider: 'GoPay Pinjam', principal: 2115000, monthlyInstallment: 848000, tenor: 3, startMonth: '2027-01', dueDay: 1 },
    { id: 'gp2', name: 'Pinjaman A2', provider: 'GoPay Pinjam', principal: 2150000, monthlyInstallment: 500000, tenor: 6, startMonth: '2026-11', dueDay: 1 },
    { id: 'gp3', name: 'Pinjaman A3', provider: 'GoPay Pinjam', principal: 838047, monthlyInstallment: 324000, tenor: 3, startMonth: '2026-12', dueDay: 7 },
    { id: 'gp4', name: 'Pinjaman A4', provider: 'GoPay Pinjam', principal: 1338220, monthlyInstallment: 536000, tenor: 3, startMonth: '2027-01', dueDay: 23 },
    { id: 'gp5', name: 'Pinjaman A5', provider: 'GoPay Pinjam', principal: 1780000, monthlyInstallment: 1900077, tenor: 1, startMonth: '2027-02', dueDay: 1 },
    { id: 'p-teman', name: 'Pinjaman Teman', provider: 'Teman', principal: 200000, monthlyInstallment: 200000, tenor: 1, startMonth: '2027-01', dueDay: 5 },
    { id: 'sp-pinjam', name: 'SPayPinjam', provider: 'Shopee', principal: 800000, monthlyInstallment: 316000, tenor: 3, startMonth: '2026-12', dueDay: 5 },
    { id: 'hp', name: 'Cicilan HP', provider: 'Kredivo', principal: 900000, monthlyInstallment: 505000, tenor: 2, startMonth: '2027-01', dueDay: 5 },
    { id: 'gpl', name: 'PayLater 1', provider: 'GoPayLater', principal: 290000, monthlyInstallment: 290000, tenor: 1, startMonth: '2027-01', dueDay: 1 },
    { id: 'spl', name: 'PayLater 2', provider: 'SPayLater', principal: 180000, monthlyInstallment: 180000, tenor: 1, startMonth: '2027-01', dueDay: 5 },
    { id: 'ttpl', name: 'PayLater 3', provider: 'TikTok PayLater', principal: 490000, monthlyInstallment: 490000, tenor: 1, startMonth: '2027-01', dueDay: 5 }
  ];
  state.recurring = [
    { id: 'ukt', name: 'UKT Kuliah', category: 'Rutin Wajib', mode: 'fixed', amount: 1200000, startMonth: '2027-01', dueDay: 10, overrides: { '2027-02': 2400000 } },
    { id: 'wifi', name: 'WiFi', category: 'Rutin Wajib', mode: 'fixed', amount: 230000, startMonth: '2027-02', dueDay: 10 },
    { id: 'ai1', name: 'AI Plan 1', category: 'Rutin Wajib', mode: 'fixed', amount: 88000, startMonth: '2027-01', endMonth: '2027-01', dueDay: 5 },
    { id: 'ai2', name: 'AI Plan 2', category: 'Rutin Wajib', mode: 'fixed', amount: 350000, startMonth: '2027-02', dueDay: 5 },
    { id: 'gym', name: 'Gym 3 Bulanan', category: 'Rutin Wajib', mode: 'periodic', amount: 860000, firstMonthExtra: 60000, intervalMonths: 3, startMonth: '2027-02', sinkingFund: true, dueDay: 5 },
    { id: 'ayam', name: 'Makan Protein', category: 'Biaya Hidup', mode: 'per_day', dailyAmount: 16800, startMonth: '2027-01', dueDay: 1 },
    { id: 'bensin', name: 'Bensin', category: 'Biaya Hidup', mode: 'per_day', dailyAmount: 10000, startMonth: '2027-01', dueDay: 1 },
    { id: 'oli', name: 'Oli Motor', category: 'Biaya Hidup', mode: 'fixed', amount: 50000, startMonth: '2027-01', dueDay: 15 },
    { id: 'servis', name: 'Servis Motor', category: 'Biaya Hidup', mode: 'fixed', amount: 200000, startMonth: '2027-02', endMonth: '2027-02', dueDay: 15 },
    { id: 'darurat', name: 'Dana Darurat / Jajan', category: 'Biaya Hidup', mode: 'fixed', amount: 200000, startMonth: '2027-02', dueDay: 1 },
    { id: 'laundry', name: 'Laundry', category: 'Biaya Hidup', mode: 'fixed', amount: 60000, startMonth: '2027-01', dueDay: 15 }
  ];
  state.months = {
    '2027-01': {
      extraIncomes: [{ id: 'cair-gp5', name: 'Cair Pinjaman 5', amount: 1685737 }],
      itemStates: {},
      customItems: [],
      pocketTransfers: {}
    },
    '2027-02': {
      extraIncomes: [{ id: 'komp', name: 'Kompensasi', amount: 5200000 }],
      itemStates: {},
      customItems: [],
      pocketTransfers: {}
    },
    '2027-04': {
      extraIncomes: [{ id: 'thr', name: 'THR', amount: 6100000 }],
      itemStates: {},
      customItems: [],
      pocketTransfers: {}
    }
  };
  return state;
}

describe('Cashflow Engine vs Excel 2027 Reference', () => {
  it('matches monthly income, expenses, remainder, and annual totals to the exact Rupiah', () => {
    const state = createExcelReferenceFixture();
    const year = computeYearSummary(state, 2027);

    const byYm = Object.fromEntries(year.months.map((m) => [m.ym, m]));

    expect(byYm['2027-01'].totalIncome).toBe(6885737);
    expect(byYm['2027-01'].totalExpense).toBe(6417800);
    expect(byYm['2027-01'].projectedRemainder).toBe(467937);

    expect(byYm['2027-02'].totalIncome).toBe(11300000);
    expect(byYm['2027-02'].totalExpense).toBe(10089477);
    expect(byYm['2027-02'].projectedRemainder).toBe(1210523);

    expect(byYm['2027-03'].projectedRemainder).toBe(1295200);
    expect(byYm['2027-04'].projectedRemainder).toBe(8806000);
    expect(byYm['2027-05'].projectedRemainder).toBe(2319200);
    expect(byYm['2027-06'].projectedRemainder).toBe(3206000);

    expect(year.totals.totalIncome).toBe(85285737);
    expect(year.totals.totalDebt).toBe(11502077);
    expect(year.totals.totalRutin).toBe(25568000);
    expect(year.totals.totalHidup).toBe(13502000);
    expect(year.totals.totalExpense).toBe(50572077);
    expect(year.totals.totalRemainder).toBe(34713660);
    expect(year.totals.totalDiscretionary).toBe(4991612);
    expect(year.totals.totalSavings).toBe(29722048);
  });

  it('keeps 20% discretionary rule, routes unplanned to discretionary first, and auto-repays Tarik Duluan next month', () => {
    const state = createExcelReferenceFixture();
    state.settings.savingsStartMonth = '2027-02';
    const jan = computeMonthSummary(state, '2027-01');
    const feb = computeMonthSummary(state, '2027-02');
    expect(jan.discretionaryAllowance).toBe(467937);
    expect(jan.savingsAllocation).toBe(0);
    expect(feb.discretionaryAllowance).toBe(Math.round(feb.projectedRemainder * 0.2));
    expect(feb.savingsAllocation).toBe(feb.projectedRemainder - feb.discretionaryAllowance);

    state.transactions.push({ id: 'u1', date: '2027-03-10', name: 'Kopi', amount: 100000, category: 'Di Luar Rencana' });
    const marBeforeAdv = computeMonthSummary(state, '2027-03');
    expect(marBeforeAdv.discretionarySpent).toBe(100000);
    expect(marBeforeAdv.discretionaryRemaining).toBe(marBeforeAdv.discretionaryAllowance - 100000);
    expect(marBeforeAdv.savingsAllocation).toBe(1295200 - marBeforeAdv.discretionaryAllowance);

    state.months['2027-03'] = { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {}, discretionaryAdvance: 200000 };
    const marAfterAdv = computeMonthSummary(state, '2027-03');
    const aprAfterAdv = computeMonthSummary(state, '2027-04');
    expect(marAfterAdv.discretionaryAdvance).toBe(200000);
    expect(marAfterAdv.discretionaryAllowance).toBe(marBeforeAdv.discretionaryAllowance + 200000);
    expect(marAfterAdv.savingsAllocation).toBe(marBeforeAdv.savingsAllocation - 200000);
    expect(aprAfterAdv.advanceRepayment).toBe(200000);
    expect(aprAfterAdv.discretionaryAllowance).toBe(300000);
    expect(aprAfterAdv.savingsAllocation).toBe(8806000 - 300000);
  });

  it('computes real current cash balance as 0 before payday and updates when income is received and bills paid', () => {
    const state = createExcelReferenceFixture();
    const janBefore = computeMonthSummary(state, '2027-01');
    expect(janBefore.currentCashBalance).toBe(0);
    expect(janBefore.projectedRemainder).toBe(467937);

    state.months['2027-01'].incomeStates = {
      'salary:2027-01': { received: true },
      'cair-gp5': { received: true }
    };
    state.months['2027-01'].itemStates['rec:ukt'] = { paid: true };
    state.transactions.push({ id: 't1', date: '2027-01-05', name: 'Bensin', amount: 10000, category: 'Biaya Hidup', budgetEntryId: 'rec:bensin' });
    state.transactions.push({ id: 't2', date: '2027-01-06', name: 'Tambal Ban', amount: 25000, category: 'Di Luar Rencana' });
    state.transactions.push({ id: 't3', date: '2027-01-07', name: 'Oli Motor', amount: 50000, category: 'Biaya Hidup', budgetEntryId: 'rec:oli' });

    const jan = computeMonthSummary(state, '2027-01');
    const bensinEntry = jan.expenses.find((e) => e.id === 'rec:bensin');
    const oliEntry = jan.expenses.find((e) => e.id === 'rec:oli');
    expect(bensinEntry.paid).toBe(false);
    expect(bensinEntry.remainingBudget).toBe(300000);
    expect(oliEntry.paid).toBe(true);
    expect(oliEntry.autoPaid).toBe(true);
    expect(oliEntry.remainingBudget).toBe(0);
    expect(jan.totalReceivedIncome).toBe(6885737);
    expect(jan.paidBillsTotal).toBe(1200000 + 10000 + 50000);
    expect(jan.unplannedTotal).toBe(25000);
    expect(jan.unplannedByCategory).toEqual([{ category: 'Di Luar Rencana', amount: 25000 }]);
    expect(jan.dailyTransactionsTotal).toBe(85000);
    expect(jan.currentCashBalance).toBe(6885737 - 1200000 - 85000);
    expect(jan.projectedRemainder).toBe(467937 - 25000);
    expect(jan.paidCount).toBe(2);
  });
});

describe('Debt Engine', () => {
  it('identifies debt-free month as May 2027 and calculates GoPay Pinjam restored limit', () => {
    const state = createExcelReferenceFixture();
    const dash = computeDebtDashboard(state.debts, '2027-01');
    expect(dash.debtFreeMonth).toBe('2027-05');

    const restored = computeLimitRestored(state.debts, '2027-01', 'GoPay Pinjam');
    expect(restored.totalPayment).toBe(2208000);
    expect(restored.totalPrincipalRestored).toBe(1788755);
  });

  it('simulates a new 1.78M 1-month loan matching GoPay fee rates', () => {
    const sim = simulateNewLoan({ principal: 1780000, tenor: 1 });
    expect(sim.netDisbursed).toBe(1685737);
    expect(sim.totalRepayment).toBe(1900077);
    expect(sim.monthlyInstallment).toBe(1900077);
  });
});

describe('Pockets & Investment Projections', () => {
  it('allocates pockets summing cleanly to total income and syncs main pocket with received income', () => {
    const state = createExcelReferenceFixture();
    const pkBefore = computePockets(state, '2027-06');
    expect(pkBefore.totalAllocated).toBe(pkBefore.totalIncome);
    expect(pkBefore.unallocated).toBe(0);
    expect(pkBefore.totalReceivedIncome).toBe(0);
    expect(pkBefore.mainPocketRemaining).toBe(0);

    state.months['2027-06'] = {
      extraIncomes: [],
      itemStates: {},
      incomeStates: { 'salary:2027-06': { received: true } },
      customItems: [],
      pocketTransfers: {}
    };
    const pkAfter = computePockets(state, '2027-06');
    expect(pkAfter.totalReceivedIncome).toBe(6100000);
    expect(pkAfter.mainPocketRemaining).toBe(6100000);

    const daruratItem = state.recurring.find((r) => r.id === 'darurat');
    daruratItem.category = 'Dana Darurat';
    const pkEmg = computePockets(state, '2027-06');
    const emgPocket = pkEmg.pockets.find((p) => p.role === 'emergency');
    const livingPocket = pkEmg.pockets.find((p) => p.role === 'living');
    expect(emgPocket.amount).toBe(200000);
    expect(livingPocket.amount).toBe(pkBefore.pockets.find((p) => p.role === 'living').amount - 200000);
    expect(pkEmg.unallocated).toBe(0);
  });

  it('matches mutual fund compounding with final month as cash', () => {
    const state = createExcelReferenceFixture();
    const year = computeYearSummary(state, 2027);
    const contribs = year.months.map((m) => ({ ym: m.ym, amount: m.savingsAllocation }));
    const goal = {
      ...state.goals[0],
      mmAllocation: 0.7,
      mmReturn: 0.0559,
      activeScenarioId: 'moderate',
      lastMonthCash: true
    };
    const sim = simulateGoalScenarios(goal, contribs);
    expect(sim.selected.totalContributed).toBe(29722048);
    expect(Math.round(sim.selected.finalBalance)).toBeGreaterThan(30500000);
    expect(sim.benchmarkMm.finalBalance).toBeLessThan(sim.selected.finalBalance);
  });

  it('computes trip budget conversion and surplus correctly', () => {
    const trip = {
      exchangeRate: 105,
      currencySymbol: '¥',
      currencyCode: 'JPY',
      items: [
        { id: '1', category: 'Transportasi Utama', name: 'Tiket', qty: 1, unitIdr: 6577250, realizedIdr: 0 },
        { id: '2', category: 'Akomodasi', name: 'Hostel', qty: 7, unitIdr: 280000, realizedIdr: 560000 }
      ]
    };
    const res = computeTripBudget(trip, 30000000);
    expect(res.totalEstimatedIdr).toBe(8537250);
    expect(res.totalRealizedIdr).toBe(560000);
    expect(res.surplusIdr).toBe(21462750);
    expect(res.isSurplus).toBe(true);
  });

  it('computes last workday payday accurately when month end falls on weekend', () => {
    const dec2026 = getLastWorkdayOfMonth(2026, 11);
    expect(dec2026.getDate()).toBe(31);
    const jan2027 = getLastWorkdayOfMonth(2027, 0);
    expect(jan2027.getDate()).toBe(29);
    const feb2027 = getLastWorkdayOfMonth(2027, 1);
    expect(feb2027.getDate()).toBe(26);
    expect(daysUntilPayday(31, new Date(2027, 0, 25), 'last_workday')).toBe(4);
    expect(daysUntilPayday(31, new Date(2027, 0, 30), 'last_workday')).toBe(27);
  });

  it('resolves One2many salaryLines across multiple periods and groups due-date reminders with H-7/H-3/H-1 alarms', () => {
    const settings = {
      salaryLines: [
        { id: 's1', startMonth: '2027-01', endMonth: '2027-01', amount: 5200000 },
        { id: 's2', startMonth: '2027-02', endMonth: '2027-06', amount: 6100000 },
        { id: 's3', startMonth: '2027-07', endMonth: '', amount: 7000000 }
      ]
    };
    expect(getSalaryForMonth(settings, '2026-12')).toBe(0);
    expect(getSalaryForMonth(settings, '2027-01')).toBe(5200000);
    expect(getSalaryForMonth(settings, '2027-02')).toBe(6100000);
    expect(getSalaryForMonth(settings, '2027-07')).toBe(7000000);

    const state = createExcelReferenceFixture();
    const groups = groupDueBillsByDate(state, ['2027-01']);
    const jan1 = groups.find((g) => g.dateIso === '2027-01-01');
    expect(jan1.count).toBe(3);
    const ics = buildGroupedIcs([jan1]);
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics).toContain('TRIGGER:-P7D');
    expect(ics).toContain('TRIGGER:-P3D');
    expect(ics).toContain('TRIGGER:-P1D');
    expect((ics.match(/BEGIN:VEVENT/g) || []).length).toBe(1);

    const upcoming = getUpcomingReminders(state, new Date(2026, 11, 30));
    expect(upcoming.some((u) => u.dateIso === '2027-01-01' && u.daysLeft === 2)).toBe(true);
  });
});
