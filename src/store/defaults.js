import { DEFAULT_SCENARIOS } from '../engine/invest.js';

export const SCHEMA_VERSION = 2;

export const DEFAULT_EXTRA_CATEGORIES = [
  'Di Luar Rencana',
  'Makan / Nongkrong',
  'Belanja',
  'Kesehatan / Darurat',
  'Hadiah / Sosial',
  'Lainnya'
];

export function createEmptyState(activeMonth = '2027-01') {
  return {
    schemaVersion: SCHEMA_VERSION,
    onboarded: false,
    activeMonth,
    categories: [...DEFAULT_EXTRA_CATEGORIES],
    settings: {
      baseSalary: 0,
      salaryStartMonth: '',
      newSalary: 0,
      salaryChangeMonth: '',
      salaryLines: [],
      salaryOverrides: {},
      paydayDay: 31,
      paydayMode: 'last_workday',
      savingsStartMonth: '',
      discretionaryPct: 0.2,
      discretionaryMax: 500000,
      carryoverEnabled: false,
      theme: 'dark',
      privacyMode: false,
      pinEnabled: false,
      pinHash: '',
      lastBackupAt: ''
    },
    presets: [
      { id: 'preset-bensin', name: 'Bensin', amount: 10000, category: 'Biaya Hidup', icon: 'fuel' },
      { id: 'preset-makan', name: 'Makan Harian', amount: 25000, category: 'Biaya Hidup', icon: 'food' },
      { id: 'preset-kopi', name: 'Jajan / Kopi', amount: 20000, category: 'Biaya Hidup', icon: 'coffee' },
      { id: 'preset-laundry', name: 'Laundry', amount: 30000, category: 'Biaya Hidup', icon: 'wash' }
    ],
    payLaterPlatforms: [],
    recurring: [],
    debts: [],
    months: {},
    transactions: [],
    pockets: [
      { id: 'pkt-bills', name: 'Tagihan & Cicilan', type: 'Kantong Bayar', role: 'bills', color: '#ef4444', note: 'Utang, cicilan, dan tagihan rutin wajib' },
      { id: 'pkt-sinking', name: 'Sinking Fund Berkala', type: 'Kantong Nabung', role: 'sinking', color: '#f59e0b', note: 'Sisihan rutin untuk biaya 3 bulanan / tahunan' },
      { id: 'pkt-living', name: 'Hidup Harian', type: 'Kantong Bayar', role: 'living', color: '#3b82f6', note: 'Sambungkan ke e-wallet / QRIS harian' },
      { id: 'pkt-emergency', name: 'Dana Darurat', type: 'Kantong Nabung', role: 'emergency', color: '#f43f5e', note: 'Cadangan darurat murni terpisah dari jajan' },
      { id: 'pkt-free', name: 'Uang Bebas Pakai', type: 'Kantong Bayar', role: 'discretionary', color: '#a855f7', note: 'Self-reward dan jajan bebas' },
      { id: 'pkt-save', name: 'Tabungan & Investasi', type: 'Kantong Terkunci / Reksa Dana', role: 'savings', color: '#10b981', note: 'Pindahkan langsung di hari gajian' }
    ],
    goals: [
      {
        id: 'goal-main',
        name: 'Target Dana Utama',
        targetAmount: 15000000,
        targetYear: 2027,
        targetLabel: 'Desember 2027',
        mmName: 'Reksa Dana Pasar Uang',
        mmReturn: 0.055,
        eqName: 'Reksa Dana Saham',
        mmAllocation: 0.7,
        activeScenarioId: 'moderate',
        lastMonthCash: true,
        actualBalance: 0,
        scenarios: DEFAULT_SCENARIOS.map((s) => ({ ...s }))
      }
    ],
    tripBudget: {
      title: 'Rencana Budget Target',
      durationLabel: '7 Hari 6 Malam',
      currencyCode: 'JPY',
      currencySymbol: '¥',
      exchangeRate: 105,
      items: []
    },
    ticketWatchlist: []
  };
}

export function createDemoState() {
  const base = createEmptyState('2027-01');
  return {
    ...base,
    onboarded: true,
    settings: {
      ...base.settings,
      baseSalary: 6000000,
      paydayDay: 28,
      discretionaryPct: 0.2,
      discretionaryMax: 500000
    },
    recurring: [
      { id: 'demo-kost', name: 'Kost & Listrik', category: 'Rutin Wajib', mode: 'fixed', amount: 1200000, startMonth: '2027-01', dueDay: 2, note: 'Bayar awal bulan' },
      { id: 'demo-wifi', name: 'Internet / Pulsa', category: 'Rutin Wajib', mode: 'fixed', amount: 250000, startMonth: '2027-01', dueDay: 5, note: 'Tagihan rutin' },
      { id: 'demo-makan', name: 'Makan Harian', category: 'Biaya Hidup', mode: 'per_day', dailyAmount: 35000, startMonth: '2027-01', dueDay: 1, note: 'Rp35 rb x jumlah hari' },
      { id: 'demo-transport', name: 'Transportasi', category: 'Biaya Hidup', mode: 'per_day', dailyAmount: 15000, startMonth: '2027-01', dueDay: 1, note: 'Rp15 rb x jumlah hari' },
      { id: 'demo-gym', name: 'Membership Gym (3 Bln)', category: 'Rutin Wajib', mode: 'periodic', amount: 750000, intervalMonths: 3, startMonth: '2027-02', sinkingFund: true, dueDay: 5, note: 'Bayar tiap 3 bulan' }
    ],
    debts: [
      { id: 'demo-d1', name: 'Cicilan Laptop', provider: 'PayLater', principal: 3600000, monthlyInstallment: 680000, tenor: 6, startMonth: '2027-01', dueDay: 5, paidCount: 0, note: 'Tenor 6 bulan' },
      { id: 'demo-d2', name: 'Pinjaman Darurat', provider: 'E-Wallet', principal: 1200000, monthlyInstallment: 460000, tenor: 3, startMonth: '2027-01', dueDay: 1, paidCount: 0, note: 'Tenor 3 bulan' }
    ],
    months: {
      '2027-01': {
        extraIncomes: [],
        incomeStates: {
          'salary:2027-01': { received: true }
        },
        itemStates: {
          'rec:demo-kost': { paid: true },
          'debt:demo-d2': { paid: true }
        },
        customItems: [],
        pocketTransfers: {
          'pkt-bills': true
        }
      },
      '2027-04': {
        extraIncomes: [
          { id: 'demo-thr', name: 'THR Tahunan', amount: 6000000, note: 'Bonus tahunan' }
        ],
        itemStates: {},
        customItems: [],
        pocketTransfers: {}
      }
    },
    transactions: [
      { id: 'demo-tx-1', date: '2027-01-03', name: 'Makan Siang', amount: 28000, category: 'Biaya Hidup', note: 'Warteg' },
      { id: 'demo-tx-2', date: '2027-01-04', name: 'Bensin', amount: 15000, category: 'Biaya Hidup', note: 'SPBU' }
    ],
    goals: [
      {
        ...base.goals[0],
        name: 'Dana Darurat & Liburan 2027',
        targetAmount: 20000000
      }
    ],
    tripBudget: {
      title: 'Contoh Budget Liburan',
      durationLabel: '7 Hari 6 Malam',
      currencyCode: 'JPY',
      currencySymbol: '¥',
      exchangeRate: 105,
      items: [
        { id: 'dt-1', category: 'Transportasi Utama', name: 'Tiket Pesawat PP', qty: 1, unitIdr: 6000000, realizedIdr: 0, status: 'Belum', note: 'Promo LCC' },
        { id: 'dt-2', category: 'Akomodasi', name: 'Hostel 6 Malam', qty: 6, unitIdr: 350000, realizedIdr: 0, status: 'Belum', note: 'Booking jauh hari' },
        { id: 'dt-3', category: 'Makan & Minum', name: 'Makan Harian 7 Hari', qty: 7, unitIdr: 250000, realizedIdr: 0, status: 'Belum', note: 'Hemat-sedang' },
        { id: 'dt-4', category: 'Dana Darurat', name: 'Cadangan', qty: 1, unitIdr: 1500000, realizedIdr: 0, status: 'Belum', note: 'Jaga-jaga' }
      ]
    },
    ticketWatchlist: [
      { id: 'dw-1', checkedAt: '2027-01-05', monthLabel: 'Desember', departDate: '2027-12-26', returnDate: '2028-01-03', airline: 'Scoot', route: 'SIN - KIX Direct', ticketIdr: 6800000, baggageIdr: 500000, platform: 'Skyscanner', note: 'Contoh pantauan' }
    ]
  };
}
