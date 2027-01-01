import { describe, expect, it, vi, afterEach } from 'vitest';
import { createEmptyState, createDemoState } from '../src/store/defaults.js';
import { loadAppState, normalizeState, parseBackup, saveAppState } from '../src/store/db.js';
import { computeMonthSummary, computeYearSummary, getSalaryForMonth } from '../src/engine/cashflow.js';
import { buildGroupedIcs, groupDueBillsByDate } from '../src/engine/reminders.js';
import { computeDebtDashboard } from '../src/engine/debt.js';
import { computePockets, getNetSavingsForMonth } from '../src/engine/pockets.js';
import { activePlatforms, checkoutBudget, payLaterBudget, projectCash, setPayLaterPaid, sliceCashByMonth, updatePayLaterBill } from '../src/engine/paylater.js';

const feb = '2027-02';
const mar = '2027-03';
const apr = '2027-04';
const id = 'pl-shopee';
const key = 'paylater:pl-shopee';
const make = () => ({
  ...createEmptyState(feb),
  payLaterPlatforms: [{ id, name: 'SPayLater', dueDay: 5, startMonth: feb }]
});
const setBill = (state, ym, amount) => updatePayLaterBill(state, id, ym, amount);
const summary = (state, ym = feb) => computeMonthSummary(state, ym);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('PayLater bulanan', () => {
  it('mengganti satu total tanpa membuat transaksi atau cicilan ganda', () => {
    const initial = setBill(make(), feb, 500);
    expect(setBill(initial, feb, 500)).toBe(initial);
    const updated = setBill(initial, feb, 750);
    expect(summary(updated).totalExpense).toBe(750);
    expect(summary(updated).expenses[0].id).toBe(key);
    expect(updated.transactions).toEqual([]);
    expect(updated.months[feb].payLaterBills[id].revisions[0].totalIdr).toBe(500);
  });

  it('membedakan data kosong dan tagihan nol', () => {
    const state = make();
    expect(payLaterBudget(state, summary(state)).missing).toHaveLength(1);
    const zero = setBill(state, feb, 0);
    expect(payLaterBudget(zero, summary(zero)).missing).toEqual([]);
    expect(groupDueBillsByDate(zero, [feb])).toEqual([]);
  });

  it('mencatat pembayaran lintas bulan dan selisih revisi sekali', () => {
    let state = setBill(make(), feb, 500);
    state.months[feb].payLaterReserve = 750;
    state = setPayLaterPaid(state, feb, key, true, '2027-03-01');
    expect(summary(state).paidBillsTotal).toBe(0);
    expect(summary(state, mar).paidBillsTotal).toBe(500);
    expect(state.months[feb].payLaterReserve).toBe(250);
    expect(() => setBill(state, feb, 450)).toThrow();
    state = setBill(state, feb, 750);
    expect(summary(state).unpaidBillsTotal).toBe(250);
    state = setPayLaterPaid(state, feb, key, true, '2027-03-02');
    expect(summary(state, mar).paidBillsTotal).toBe(750);
    expect(setPayLaterPaid(state, feb, key, true, '2027-03-02')).toBe(state);
    state = setPayLaterPaid(state, feb, key, false);
    expect(summary(state, mar).paidBillsTotal).toBe(500);
    expect(summary(state).unpaidBillsTotal).toBe(250);
    expect(state.months[feb].payLaterReserve).toBe(250);
  });

  it('menghitung pembayaran PayLater yang dibayar lebih awal tetap ke kas bulan tagihan', () => {
    let state = setBill(make(), feb, 450);
    state = setPayLaterPaid(state, feb, key, true, '2027-01-30');
    expect(summary(state, '2027-01').paidBillsTotal).toBe(0);
    expect(summary(state, feb).paidBillsTotal).toBe(450);
    expect(summary(state, feb).unpaidBillsTotal).toBe(0);
  });

  it('mengganti pos lama hanya saat ada total terkonfirmasi', () => {
    const state = make();
    state.payLaterPlatforms[0].legacyLinks = [{ source: 'rec', id: 'old', from: feb }];
    state.recurring = [{ id: 'old', name: 'SPayLater lama', amount: 550 }];
    expect(summary(state).totalExpense).toBe(550);
    const next = setBill(state, feb, 500);
    expect(summary(next).totalExpense).toBe(500);
    expect(summary(next, mar).totalExpense).toBe(550);
    expect(summary(next, '2027-01').totalExpense).toBe(550);
  });

  it('mempertahankan histori platform yang sudah diarsipkan', () => {
    const state = setBill(make(), feb, 500);
    state.payLaterPlatforms[0].endMonth = feb;
    expect(activePlatforms(state, mar)).toEqual([]);
    expect(summary(state).totalExpense).toBe(500);
  });

  it('menggabungkan pembayaran tersisa dan tiga alarm pada tanggal yang sama', () => {
    let state = setBill(make(), feb, 300);
    state = setPayLaterPaid(state, feb, key, true, '2027-02-01');
    state = setBill(state, feb, 500);
    state.recurring = [{ id: 'service', name: 'Tagihan', amount: 50, dueDay: 5 }];
    const groups = groupDueBillsByDate(state, [feb], { unpaidOnly: true });
    expect(groups[0].totalAmount).toBe(250);
    expect(groups).toHaveLength(1);
    expect(buildGroupedIcs(groups).match(/TRIGGER:-P[731]D/g)).toHaveLength(3);
  });
});

describe('Proyeksi dan regresi kas', () => {
  it('membatasi 3x pada bulan dengan ruang terkecil dan menghitung beban tanpa mutasi', () => {
    let state = make();
    Object.assign(state.settings, { baseSalary: 6000, payLaterLimit: 1500, payLaterProtected: 1000 });
    state.recurring = [{ id: 'needs', amount: 3500, overrides: { [apr]: 4200 } }];
    for (const [month, value] of [[feb, 1050], [mar, 800], [apr, 600]]) state = setBill(state, month, value);
    const budgets = [feb, mar, apr].map((ym) => payLaterBudget(state, summary(state, ym)));
    const before = JSON.stringify(state);
    const result = checkoutBudget(budgets, feb, 3, { complete: false, timeline: [], minimum: { balance: 0 } }, 160);
    expect(budgets.map((b) => b.room)).toEqual([450, 700, 200]);
    expect(result.capacity).toBe(200);
    expect(result.remaining.map((b) => b.room)).toEqual([290, 540, 40]);
    expect(result.total).toBe(480);
    expect(result.verified).toBe(false);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('menemukan defisit sebelum gaji walau masih muat di anggaran', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 31, 12));
    let state = make();
    Object.assign(state.settings, { baseSalary: 6000, payLaterCashFloor: 0 });
    for (const month of [feb, mar, apr]) state = setBill(state, month, 500);
    const summaries = [feb, mar, apr, '2027-05'].map((ym) => summary(state, ym));
    const cash = projectCash(state, summaries, { date: '2027-01-31', amount: 600 }, feb, 1);
    const budgets = summaries.slice(0, 3).map((item) => payLaterBudget(state, item));
    const option = checkoutBudget(budgets, feb, 1, cash, 150);
    expect(option.verified).toBe(true);
    expect(option.capacity).toBe(100);
    expect(option.cashShortfall).toEqual({ date: '2027-02-05', balance: -50 });
  });

  it('mencatat beli fleksibel 2x dalam bulan sama mengurangi envelope sekali masing-masing', () => {
    const state = make();
    state.recurring = [
      { id: 'meals', name: 'Ayam', category: 'Biaya Hidup', mode: 'fixed', amount: 200000 }
    ];
    state.transactions = [
      { id: 'tx1', date: `${feb}-03`, amount: 42000, budgetEntryId: 'rec:meals' },
      { id: 'tx2', date: `${feb}-11`, amount: 45000, budgetEntryId: 'rec:meals' }
    ];
    const period = summary(state);
    const meals = period.expenses.find((e) => e.id === 'rec:meals');
    expect(period.transactions).toHaveLength(2);
    expect(meals.loggedSpent).toBe(87000);
    expect(meals.remainingBudget).toBe(113000);
    expect(period.paidBillsTotal).toBe(87000);
    expect(period.totalExpense).toBe(200000);
  });

  it('menampilkan sisa anggaran fleksibel dan Dana Darurat tanpa tanggal bayar buatan', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    let state = setBill(make(), feb, 0);
    state.settings.payLaterCashFloor = 0;
    state.recurring = [
      { id: 'laundry', name: 'Laundry', category: 'Biaya Hidup', mode: 'fixed', amount: 60000, dueDay: 10 },
      { id: 'meals', name: 'Ayam', category: 'Biaya Hidup', mode: 'per_day', dailyAmount: 10000, dueDay: 15 },
      { id: 'emerg', name: 'Dana Darurat', category: 'Dana Darurat', mode: 'fixed', amount: 100000, dueDay: 1 }
    ];
    state.transactions = [{ id: 'tx1', date: `${feb}-01`, amount: 10000, budgetEntryId: 'rec:laundry' }];
    const period = summary(state);
    const projection = projectCash(state, [period], { date: `${feb}-01`, amount: 400000 });
    expect(period.totalExpense).toBe(440000);
    expect(projection.timeline).toEqual([]);
    expect(projection.flexible.total).toBe(330000);
    expect(projection.flexible.items.map(({ name, remaining }) => ({ name, remaining }))).toEqual([
      { name: 'Laundry', remaining: 50000 },
      { name: 'Ayam', remaining: 280000 }
    ]);
    expect(projection.locked.total).toBe(100000);
    expect(projection.locked.emergencyTotal).toBe(100000);
    expect(projection.unscheduledTotal).toBe(430000);
    expect(projection.minimum.balance).toBe(-30000);
    expect(projection.certainty).toBe('estimated');
    expect(projection.complete).toBe(false);
  });

  it('menampilkan PayLater belum lunas di timeline pada tanggal jatuh tempo sebesar sisa', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    let state = setBill(make(), feb, 200);
    state = setPayLaterPaid(state, feb, key, true, `${feb}-01`);
    state = setBill(state, feb, 500);
    state.settings.payLaterCashFloor = 0;
    const projection = projectCash(state, [summary(state)], { date: `${feb}-01`, amount: 1000 });
    expect(projection.timeline.map(({ date, amount, name, estimated }) => ({ date, amount, name, estimated }))).toEqual([
      { date: `${feb}-05`, amount: -300, name: 'SPayLater', estimated: false }
    ]);
    expect(projection.certainty).toBe('verified');
  });

  it('menandai pos besar tanpa tanggal terkonfirmasi dan pemasukan ekstra sebagai perkiraan', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    let state = setBill(make(), feb, 0);
    state.settings.payLaterCashFloor = 0;
    state.recurring = [
      { id: 'ukt', name: 'UKT', category: 'Rutin Wajib', mode: 'fixed', amount: 1000, dueDay: 1 }
    ];
    state.months[feb].extraIncomes = [{ id: 'bonus', name: 'Bonus', amount: 500 }];
    const period = summary(state);
    const projection = projectCash(state, [period], { date: `${feb}-01`, amount: 5000 });
    const budget = payLaterBudget(state, period);
    const option = checkoutBudget([budget], feb, 1, projection, 0);
    expect(projection.hasUnconfirmedDates).toBe(true);
    expect(projection.unconfirmedDates.map((u) => u.name)).toEqual(['UKT', 'Bonus']);
    expect(projection.timeline[0].estimated).toBe(true);
    expect(projection.certainty).toBe('estimated');
    expect(projection.complete).toBe(false);
    expect(option.verified).toBe(false);
    expect(option.certainty).toBe('estimated');
  });

  it('mencatat PayLater telat bayar pada tanggal aktual tanpa menghitung ulang di timeline', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    let state = setBill(make(), feb, 500);
    state = setBill(state, mar, 0);
    state.settings.payLaterCashFloor = 0;
    state = setPayLaterPaid(state, feb, key, true, '2027-03-02');
    expect(summary(state, feb).paidBillsTotal).toBe(0);
    expect(summary(state, mar).paidBillsTotal).toBe(500);
    const projection = projectCash(
      state,
      [summary(state, feb), summary(state, mar)],
      { date: '2027-03-02', amount: 2000 }
    );
    expect(projection.timeline.filter((e) => e.name === 'SPayLater')).toEqual([]);
  });

  it('memisahkan Dana Darurat dari kebutuhan dan mengekspos proyeksi tabungan pada komitmen gaji', () => {
    let state = setBill(make(), feb, 500000);
    Object.assign(state.settings, {
      baseSalary: 6000000,
      savingsStartMonth: feb,
      discretionaryPct: 0.2,
      discretionaryMax: 1000000,
      payLaterProtected: 0
    });
    state.recurring = [
      { id: 'need', name: 'Kos', category: 'Rutin Wajib', mode: 'fixed', amount: 2000000, dueDay: 5 },
      { id: 'emerg', name: 'Dana Darurat', category: 'Dana Darurat', mode: 'fixed', amount: 500000, dueDay: 1 }
    ];
    const budget = payLaterBudget(state, summary(state));
    expect(budget.expenses).toBe(2000000);
    expect(budget.emergencyTotal).toBe(500000);
    expect(budget.total).toBe(500000);
    expect(budget.salarySpace).toBe(3000000);
    expect(budget.projectedDiscretionary).toBe(600000);
    expect(budget.projectedSavings).toBe(2400000);
  });

  it('menerima tanggal 1 yang terkonfirmasi dan pemasukan ekstra bertanggal sebagai jadwal pasti', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    let state = setBill(make(), feb, 0);
    state.settings.payLaterCashFloor = 0;
    state.recurring = [
      { id: 'rent', name: 'Kos', category: 'Rutin Wajib', mode: 'fixed', amount: 500, dueDay: 1, dueConfirmed: true }
    ];
    state.months[feb].extraIncomes = [{ id: 'bonus', name: 'Bonus', amount: 1200, receiveDate: `${feb}-10` }];
    const projection = projectCash(state, [summary(state)], { date: `${feb}-01`, amount: 1000 });
    expect(projection.hasUnconfirmedDates).toBe(false);
    expect(projection.certainty).toBe('verified');
    expect(projection.timeline.map(({ date, amount, name, estimated }) => ({ date, amount, name, estimated }))).toEqual([
      { date: `${feb}-01`, amount: -500, name: 'Kos', estimated: false },
      { date: `${feb}-10`, amount: 1200, name: 'Bonus', estimated: false }
    ]);
  });

  it('memisahkan proyeksi arus kas per bulan dengan saldo awal dan anggaran fleksibel yang akurat', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    let state = setBill(make(), feb, 300);
    state = setBill(state, mar, 400);
    Object.assign(state.settings, { baseSalary: 2000, payLaterCashFloor: 0 });
    state.recurring = [
      { id: 'food', name: 'Makan', category: 'Biaya Hidup', mode: 'fixed', amount: 250 }
    ];
    const summaries = [feb, mar, apr].map((ym) => summary(state, ym));
    const projection = projectCash(state, summaries, { date: `${feb}-01`, amount: 1000 });
    const febSlice = sliceCashByMonth(projection, feb, 1000, 0);
    const marSlice = sliceCashByMonth(projection, mar, 1000, 0);
    expect(febSlice.startBalance).toBe(1000);
    expect(febSlice.timeline.every((e) => e.date.startsWith(feb))).toBe(true);
    expect(febSlice.flexible.total).toBe(250);
    expect(marSlice.startBalance).toBe(2700);
    expect(marSlice.timeline.every((e) => e.date.startsWith(mar))).toBe(true);
    expect(marSlice.flexible.total).toBe(250);
  });

  it('meneruskan carry-over lintas tahun tanpa menghitungnya sebagai gaji baru', () => {
    const state = make();
    Object.assign(state.settings, { baseSalary: 1000, salaryStartMonth: '2027-01', carryoverEnabled: true });
    expect(computeYearSummary(state, 2027).totals.totalRemainder).toBe(12000);
    const next = summary(state, '2028-01');
    expect(next.projectedRemainder).toBe(13000);
    expect(next.currentCashBalance).toBe(0);
    expect(next.savingsAllocation).toBe(800);
  });

  it('tetap membebankan transaksi ketika envelope asal hilang', () => {
    const state = make();
    state.transactions = [{ id: 't', date: '2027-02-01', amount: 120, budgetEntryId: 'rec:deleted' }];
    expect(summary(state).unplannedTotal).toBe(120);
    expect(summary(state).currentCashBalance).toBe(-120);
  });

  it('menggunakan pembayaran aktual tanpa mengulang histori paidCount', () => {
    const debt = { id: 'd', tenor: 3, monthlyInstallment: 100, startMonth: feb, paidCount: 1 };
    const months = { [feb]: { itemStates: { 'debt:d': { paid: true } } }, [mar]: { itemStates: { 'debt:d': { paid: true } } } };
    expect(computeDebtDashboard([debt], mar, months).totalRemainingAll).toBe(100);
  });

  it('membedakan status catatan harian paid, planned, dan cancelled tanpa menghapus histori', () => {
    const state = make();
    Object.assign(state.settings, { baseSalary: 1000, salaryStartMonth: feb });
    state.months[feb] = { incomeStates: { [`salary:${feb}`]: { received: true } } };
    state.recurring = [{ id: 'food', name: 'Makan', category: 'Biaya Hidup', mode: 'fixed', amount: 300 }];
    state.transactions = [
      { id: 't1', date: `${feb}-01`, name: 'Makan siang', amount: 100, budgetEntryId: 'rec:food', status: 'paid' },
      { id: 't2', date: `${feb}-02`, name: 'Rencana makan', amount: 200, budgetEntryId: 'rec:food', status: 'planned' },
      { id: 't3', date: `${feb}-03`, name: 'Rencana kado', amount: 150, budgetEntryId: '', status: 'planned' },
      { id: 't4', date: `${feb}-04`, name: 'Batal pinjam', amount: 500, budgetEntryId: '', status: 'cancelled' }
    ];
    const s = summary(state, feb);
    const food = s.expenses.find((e) => e.id === 'rec:food');
    expect(s.transactions).toHaveLength(4);
    expect(food.loggedSpent).toBe(300);
    expect(food.paidLoggedSpent).toBe(100);
    expect(food.autoPaid).toBe(false);
    expect(s.unplannedTotal).toBe(150);
    expect(s.currentCashBalance).toBe(900);
    expect(s.projectedRemainder).toBe(550);
    expect(() => parseBackup(JSON.stringify({ ...state, transactions: [{ id: 'bad', date: `${feb}-01`, amount: 10, status: 'unknown' }] }))).toThrow();
  });

  it('menghitung kantong penyisihan khusus bulan tertentu dan memotong porsi tabungan dengan seimbang', () => {
    const state = make();
    Object.assign(state.settings, { baseSalary: 5000, salaryStartMonth: feb, savingsStartMonth: feb, discretionaryPct: 0.2, discretionaryMax: 1000 });
    state.pockets = [
      ...state.pockets,
      { id: 'pkt-res', name: 'Penyisihan Mar', type: 'Kantong Penyisihan', role: 'custom', fixedAmount: 600, targetMonth: feb, deductFromSavings: true }
    ];
    const pFeb = computePockets(state, feb);
    const pMar = computePockets(state, mar);
    const resFeb = pFeb.pockets.find((p) => p.id === 'pkt-res');
    const savFeb = pFeb.pockets.find((p) => p.role === 'savings');
    expect(resFeb.amount).toBe(600);
    expect(savFeb.amount).toBe(3400);
    expect(getNetSavingsForMonth(state, feb, 4000)).toBe(3400);
    expect(getNetSavingsForMonth(state, mar, 4000)).toBe(4000);
    expect(pFeb.totalAllocated).toBe(5000);
    expect(pMar.pockets.find((p) => p.id === 'pkt-res')).toBeUndefined();
  });
});

describe('Backup dan penyimpanan', () => {
  it('menolak file kosong, versi asing dan record rusak sebelum migrasi', () => {
    expect(() => parseBackup('{}')).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...make(), schemaVersion: 90 }))).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...make(), transactions: [null] }))).toThrow();
    const state = setBill(make(), feb, 50);
    state.months[feb].payLaterBills[id].totalIdr = -1;
    expect(() => parseBackup(JSON.stringify(state))).toThrow();
  });

  it('migrasi backup lama idempoten dan gaji yang sengaja dihapus tidak muncul lagi', () => {
    const source = createDemoState();
    source.schemaVersion = 1;
    const migrated = parseBackup(JSON.stringify(source));
    const again = parseBackup(JSON.stringify(migrated));
    expect(again).toEqual(migrated);
    migrated.settings.salaryLines = [];
    expect(getSalaryForMonth(normalizeState(migrated).settings, feb)).toBe(0);
  });

  it('memulihkan state fallback dan melaporkan kegagalan kedua penyimpanan', async () => {
    let saved = null;
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', { setItem: (_, value) => { saved = value; }, getItem: () => saved });
    expect(await saveAppState(setBill(make(), feb, 500))).toBe(true);
    expect(summary(await loadAppState()).totalExpense).toBe(500);
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: () => { throw new Error('quota'); } });
    expect(await saveAppState(make())).toBe(false);
    expect(summary(await loadAppState()).totalExpense).toBe(500);
  });
});
