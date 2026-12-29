const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const LONG_MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export function parseYm(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  return { year: y, month: m };
}

export function formatYm(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function daysInMonth(ym) {
  const { year, month } = parseYm(ym);
  return new Date(year, month, 0).getDate();
}

export function addMonths(ym, delta) {
  const { year, month } = parseYm(ym);
  const d = new Date(year, month - 1 + delta, 1);
  return formatYm(d.getFullYear(), d.getMonth() + 1);
}

export function diffMonths(startYm, targetYm) {
  const s = parseYm(startYm);
  const t = parseYm(targetYm);
  return (t.year - s.year) * 12 + (t.month - s.month);
}

export function listYearMonths(year) {
  const list = [];
  for (let m = 1; m <= 12; m += 1) {
    list.push(formatYm(year, m));
  }
  return list;
}

export function monthLabel(ym, long = false) {
  const { year, month } = parseYm(ym);
  const names = long ? LONG_MONTHS : SHORT_MONTHS;
  return `${names[month - 1] || ''} ${year}`;
}

export function monthShort(ym) {
  const { month } = parseYm(ym);
  return SHORT_MONTHS[month - 1] || '';
}

export function formatIDR(amount, hidden = false) {
  if (hidden) return 'Rp ••••••';
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  const absStr = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp${absStr}`;
}

export function formatCompactIDR(amount, hidden = false) {
  if (hidden) return 'Rp •••';
  const n = Number(amount) || 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1000000) {
    return `${sign}Rp${(abs / 1000000).toFixed(2).replace('.', ',')} jt`;
  }
  if (abs >= 1000) {
    return `${sign}Rp${Math.round(abs / 1000)} rb`;
  }
  return `${sign}Rp${Math.round(abs)}`;
}

export function formatForeign(amount, symbol = '¥', hidden = false) {
  if (hidden) return `${symbol}••••`;
  const n = Math.round(Number(amount) || 0);
  const sign = n < 0 ? '-' : '';
  const absStr = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${symbol}${absStr}`;
}

export function formatPercent(frac, decimals = 2) {
  const n = (Number(frac) || 0) * 100;
  return `${n.toFixed(decimals).replace('.', ',')}%`;
}

export function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLastWorkdayOfMonth(year, monthIndex) {
  const d = new Date(year, monthIndex + 1, 0);
  const dow = d.getDay();
  if (dow === 6) d.setDate(d.getDate() - 1);
  else if (dow === 0) d.setDate(d.getDate() - 2);
  return d;
}

export function getNextPaydayDate(paydayDay, referenceDate = new Date(), paydayMode = 'last_workday') {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth();
  const today = new Date(y, m, referenceDate.getDate());
  if (paydayMode === 'last_workday') {
    let target = getLastWorkdayOfMonth(y, m);
    if (target < today) {
      target = getLastWorkdayOfMonth(y, m + 1);
    }
    return target;
  }
  const lastDayCur = new Date(y, m + 1, 0).getDate();
  const targetDayCur = Math.min(paydayDay || 31, lastDayCur);
  let target = new Date(y, m, targetDayCur);
  if (target < today) {
    const lastDayNext = new Date(y, m + 2, 0).getDate();
    target = new Date(y, m + 1, Math.min(paydayDay || 31, lastDayNext));
  }
  return target;
}

export function daysUntilPayday(paydayDay, referenceDate = new Date(), paydayMode = 'last_workday') {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth();
  const today = new Date(y, m, referenceDate.getDate());
  const target = getNextPaydayDate(paydayDay, referenceDate, paydayMode);
  const diff = Math.round((target - today) / 86400000);
  return Math.max(0, diff);
}
