import { computeMonthSummary } from './cashflow.js';
import { daysInMonth, formatIDR, formatCompactIDR, monthLabel, addMonths, listYearMonths, parseYm } from './format.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatIcsDate(dateIso) {
  return String(dateIso).replace(/-/g, '');
}

function nextDayIso(dateIso) {
  const [y, m, d] = String(dateIso).split('-').map(Number);
  const dt = new Date(y, m - 1, d + 1);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function icsEscape(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function groupDueBillsByDate(state, ymList, options = {}) {
  const unpaidOnly = Boolean(options.unpaidOnly);
  const includeLiving = Boolean(options.includeLiving);
  const byDate = new Map();

  for (const ym of ymList) {
    const summary = computeMonthSummary(state, ym);
    const maxDay = daysInMonth(ym);
    for (const exp of summary.expenses) {
      if (exp.amount <= 0) continue;
      if (unpaidOnly && exp.paid) continue;
      if (!includeLiving && exp.category === 'Biaya Hidup') continue;
      const day = Math.max(1, Math.min(maxDay, Number(exp.dueDay) || 1));
      const dateIso = `${ym}-${pad2(day)}`;
      if (!byDate.has(dateIso)) {
        byDate.set(dateIso, { dateIso, ym, day, items: [] });
      }
      byDate.get(dateIso).items.push(unpaidOnly ? { ...exp, amount: exp.remainingBudget } : exp);
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
    .map((g) => {
      const totalAmount = g.items.reduce((sum, x) => sum + x.amount, 0);
      const count = g.items.length;
      const label = count === 1
        ? `FinPlan: ${g.items[0].name} (${formatCompactIDR(totalAmount)})`
        : `FinPlan: ${count} Tagihan Jatuh Tempo (${formatCompactIDR(totalAmount)})`;
      const lines = [
        `Tagihan jatuh tempo ${g.day} ${monthLabel(g.ym)}:`,
        ...g.items.map((x) => `- ${x.name} (${x.category}): ${formatIDR(x.amount)}`),
        '',
        `Total: ${formatIDR(totalAmount)}`,
        'Pengingat otomatis: H-7, H-3, dan H-1.'
      ];
      return {
        ...g,
        count,
        totalAmount,
        title: label,
        description: lines.join('\n')
      };
    });
}

export function getUpcomingReminders(state, referenceDate = new Date()) {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth();
  const today = new Date(y, m, referenceDate.getDate());
  const curYm = `${y}-${pad2(m + 1)}`;
  const ymSet = Array.from(new Set([curYm, addMonths(curYm, 1), state.activeMonth].filter(Boolean)));
  const groups = groupDueBillsByDate(state, ymSet, { unpaidOnly: true, includeLiving: false });

  return groups
    .map((g) => {
      const [gy, gm, gd] = g.dateIso.split('-').map(Number);
      const due = new Date(gy, gm - 1, gd);
      const daysLeft = Math.round((due - today) / 86400000);
      let badge = '';
      if (daysLeft === 0) badge = 'Hari ini';
      else if (daysLeft === 1) badge = 'H-1 (Besok)';
      else if (daysLeft <= 3) badge = `H-3 · ${daysLeft}h lagi`;
      else if (daysLeft <= 7) badge = `H-7 · ${daysLeft}h lagi`;
      return { ...g, daysLeft, badge };
    })
    .filter((g) => g.daysLeft >= 0 && g.daysLeft <= 7)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function buildGoogleCalendarUrl(group) {
  const start = formatIcsDate(group.dateIso);
  const end = formatIcsDate(nextDayIso(group.dateIso));
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: group.title,
    dates: `${start}/${end}`,
    details: group.description
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildGroupedIcs(groups) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FinPlan//Due Date Reminders//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:FinPlan Jatuh Tempo'
  ];

  for (const g of groups) {
    const start = formatIcsDate(g.dateIso);
    const end = formatIcsDate(nextDayIso(g.dateIso));
    const uid = `finplan-due-${g.dateIso}@finplan.local`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${icsEscape(g.title)}`,
      `DESCRIPTION:${icsEscape(g.description)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P7D',
      `DESCRIPTION:${icsEscape(`H-7: ${g.title}`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P3D',
      `DESCRIPTION:${icsEscape(`H-3: ${g.title}`)}`,
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P1D',
      `DESCRIPTION:${icsEscape(`H-1: ${g.title}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  const encoder = new TextEncoder();
  return lines.map((line) => {
    let result = '';
    let bytes = 0;
    for (const char of line) {
      const size = encoder.encode(char).length;
      if (bytes + size > 75) {
        result += '\r\n ';
        bytes = 1;
      }
      result += char;
      bytes += size;
    }
    return result;
  }).join('\r\n') + '\r\n';
}

export function getReminderGroupsForScope(state, scope = 'month', includeLiving = false) {
  const { year } = parseYm(state.activeMonth);
  const ymList = scope === 'year' ? listYearMonths(year) : [state.activeMonth];
  return groupDueBillsByDate(state, ymList, { unpaidOnly: false, includeLiving });
}
