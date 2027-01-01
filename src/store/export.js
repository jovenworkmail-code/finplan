import { computeMonthSummary, computeYearSummary } from '../engine/cashflow.js';
import { getNetSavingsForMonth } from '../engine/pockets.js';
import { computeDebtDashboard } from '../engine/debt.js';
import { simulateGoalScenarios } from '../engine/invest.js';
import { buildGroupedIcs, getReminderGroupsForScope } from '../engine/reminders.js';
import { formatIDR, monthLabel, parseYm, todayIso } from '../engine/format.js';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportBackupJson(state) {
  const stamped = {
    ...state,
    exportedAt: new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(stamped, null, 2)], { type: 'application/json' });
  const datePart = todayIso();
  triggerDownload(blob, `finplan-backup-${datePart}.json`);
}

export async function shareOrBackupJson(state) {
  const stamped = {
    ...state,
    exportedAt: new Date().toISOString()
  };
  const datePart = todayIso();
  const filename = `finplan-backup-${datePart}.json`;
  const jsonStr = JSON.stringify(stamped, null, 2);

  if (typeof navigator !== 'undefined' && typeof File !== 'undefined' && navigator.share) {
    try {
      const file = new File([jsonStr], filename, { type: 'application/json' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'Backup FinPlan',
          text: `Cadangan data FinPlan (${datePart})`,
          files: [file]
        });
        return 'shared';
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const blob = new Blob([jsonStr], { type: 'application/json' });
  triggerDownload(blob, filename);
  return 'downloaded';
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildYearCsv(state, year) {
  const summary = computeYearSummary(state, year);
  const lines = [
    ['Bulan', 'Pemasukan', 'Utang & Cicilan', 'Rutin Wajib', 'Biaya Hidup', 'Catatan Harian', 'Total Pengeluaran', 'Sisa Bersih', 'Uang Bebas Pakai', 'Setoran Tabungan', 'Tabungan Kumulatif'].join(',')
  ];

  for (const m of summary.months) {
    lines.push([
      monthLabel(m.ym),
      m.baseIncome,
      m.debtTotal,
      m.rutinTotal,
      m.hidupTotal,
      m.dailyTransactionsTotal,
      m.totalExpense,
      m.baseIncome - m.totalExpense,
      m.discretionaryAllowance,
      m.savingsAllocation,
      m.cumulativeSavings
    ].map(csvEscape).join(','));
  }

  const t = summary.totals;
  lines.push([
    `TOTAL ${year}`,
    t.totalIncome,
    t.totalDebt,
    t.totalRutin,
    t.totalHidup,
    t.totalDailyTx,
    t.totalExpense,
    t.totalRemainder,
    t.totalDiscretionary,
    t.totalSavings,
    t.totalSavings
  ].map(csvEscape).join(','));

  return '\uFEFF' + lines.join('\r\n');
}

export function exportYearCsv(state, year) {
  const csv = buildYearCsv(state, year);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `finplan-${year}.csv`);
}

function xmlEscape(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildExcelSpreadsheetXml(state, year) {
  const summary = computeYearSummary(state, year);
  const headers = [
    'Bulan', 'Pemasukan', 'Utang & Cicilan', 'Rutin Wajib', 'Biaya Hidup',
    'Catatan Harian', 'Total Pengeluaran', 'Sisa Bersih', 'Uang Bebas Pakai',
    'Setoran Tabungan', 'Tabungan Kumulatif'
  ];

  const rowsXml = [];
  rowsXml.push(
    `<Row>${headers.map((h) => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${xmlEscape(h)}</Data></Cell>`).join('')}</Row>`
  );

  for (const m of summary.months) {
    const nums = [
      m.baseIncome, m.debtTotal, m.rutinTotal, m.hidupTotal,
      m.dailyTransactionsTotal, m.totalExpense, m.baseIncome - m.totalExpense,
      m.discretionaryAllowance, m.savingsAllocation, m.cumulativeSavings
    ];
    rowsXml.push(
      `<Row><Cell><Data ss:Type="String">${xmlEscape(monthLabel(m.ym))}</Data></Cell>` +
      nums.map((n) => `<Cell ss:StyleID="num"><Data ss:Type="Number">${Math.round(n)}</Data></Cell>`).join('') +
      `</Row>`
    );
  }

  const t = summary.totals;
  const totNums = [
    t.totalIncome, t.totalDebt, t.totalRutin, t.totalHidup,
    t.totalDailyTx, t.totalExpense, t.totalRemainder,
    t.totalDiscretionary, t.totalSavings, t.totalSavings
  ];
  rowsXml.push(
    `<Row><Cell ss:StyleID="tot"><Data ss:Type="String">TOTAL ${year}</Data></Cell>` +
    totNums.map((n) => `<Cell ss:StyleID="totNum"><Data ss:Type="Number">${Math.round(n)}</Data></Cell>`).join('') +
    `</Row>`
  );

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1B365D" ss:Pattern="Solid"/></Style>
    <Style ss:ID="num"><NumberFormat ss:Format="&quot;Rp&quot;#,##0;-&quot;Rp&quot;#,##0;&quot;-&quot;"/></Style>
    <Style ss:ID="tot"><Font ss:Bold="1"/><Interior ss:Color="#E8EEF5" ss:Pattern="Solid"/></Style>
    <Style ss:ID="totNum"><Font ss:Bold="1"/><Interior ss:Color="#E8EEF5" ss:Pattern="Solid"/><NumberFormat ss:Format="&quot;Rp&quot;#,##0;-&quot;Rp&quot;#,##0;&quot;-&quot;"/></Style>
  </Styles>
  <Worksheet ss:Name="Ringkasan ${year}">
    <Table>${rowsXml.join('')}</Table>
  </Worksheet>
</Workbook>`;
}

export function exportYearExcel(state, year) {
  const xml = buildExcelSpreadsheetXml(state, year);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerDownload(blob, `finplan-${year}.xls`);
}

export function buildTextReport(state, scope = 'month') {
  const ym = state.activeMonth;
  const { year } = parseYm(ym);
  const debtDash = computeDebtDashboard(state.debts, ym, state.months);
  const activeGoal = (state.goals && state.goals[0]) || null;
  const yearSummary = computeYearSummary(state, year);
  const goalContribs = yearSummary.months.map((m) => ({ ym: m.ym, amount: m.savingsAllocation }));
  const goalSim = activeGoal ? simulateGoalScenarios(activeGoal, goalContribs) : null;
  const generated = todayIso();

  if (scope === 'year') {
    const t = yearSummary.totals;
    const lines = [
      `LAPORAN KEUANGAN TAHUNAN FINPLAN (${year})`,
      `Dibuat: ${generated}`,
      '',
      'RINGKASAN SETAHUN',
      `- Total Pemasukan     : ${formatIDR(t.totalIncome)}`,
      `- Total Pengeluaran   : ${formatIDR(t.totalExpense)}`,
      `- Total Sisa Bersih   : ${formatIDR(t.totalRemainder)}`,
      `- Total Tabungan      : ${formatIDR(t.totalSavings)}`,
      `- Target Bebas Utang  : ${debtDash.debtFreeMonth ? monthLabel(debtDash.debtFreeMonth, true) : 'Bebas Utang'}`,
      ''
    ];
    if (activeGoal && goalSim) {
      lines.push(
        `TARGET: ${activeGoal.name}`,
        `- Saldo Aktual        : ${formatIDR(activeGoal.actualBalance || 0)}`,
        `- Target Dana         : ${formatIDR(activeGoal.targetAmount || 0)}`,
        `- Proyeksi Akhir      : ${formatIDR(goalSim.selected.finalBalance)}`,
        ''
      );
    }
    lines.push('REKAP 12 BULAN');
    for (const m of yearSummary.months) {
      lines.push(
        `${monthLabel(m.ym)} | Masuk ${formatIDR(m.baseIncome)} | Keluar ${formatIDR(m.totalExpense)} | Sisa ${formatIDR(m.baseIncome - m.totalExpense)} | Tabung ${formatIDR(m.savingsAllocation)}`
      );
    }
    return lines.join('\n');
  }

  const m = computeMonthSummary(state, ym);
  const lines = [
    `LAPORAN KEUANGAN BULANAN FINPLAN (${monthLabel(ym, true)})`,
    `Dibuat: ${generated}`,
    '',
    'RINGKASAN BULAN INI',
    `- Pemasukan Diterima  : ${formatIDR(m.totalReceivedIncome)} (Rencana: ${formatIDR(m.totalIncome)})`,
    `- Total Pengeluaran   : ${formatIDR(m.totalExpense)} (${m.paidCount}/${m.totalBillsCount} pos lunas)`,
    `- Sisa Uang Real      : ${formatIDR(m.currentCashBalance)}`,
    `- Proyeksi Sisa Akhir : ${formatIDR(m.projectedRemainder)}`,
    `- Di Luar Rencana     : ${formatIDR(m.unplannedTotal)}`,
    `- Alokasi Tabungan    : ${formatIDR(m.savingsAllocation)}`,
    ''
  ];

  lines.push('RINCIAN PEMASUKAN');
  for (const inc of m.incomes) {
    lines.push(`- [${inc.received ? 'x' : ' '}] ${inc.name}: ${formatIDR(inc.amount)}`);
  }
  lines.push('', 'RINCIAN PENGELUARAN');
  for (const exp of m.expenses) {
    lines.push(`- [${exp.paid ? 'x' : ' '}] ${exp.name} (${exp.category}): ${formatIDR(exp.amount)}`);
  }

  if (m.transactions.length > 0) {
    lines.push('', 'CATATAN HARIAN & DI LUAR RENCANA');
    for (const tx of m.transactions) {
      const stLabel = tx.status === 'planned' ? 'Belum Bayar' : tx.status === 'cancelled' ? 'Dibatalkan' : 'Dibayar';
      lines.push(`- ${tx.date} | [${stLabel}] ${tx.name} (${tx.category || 'Di Luar Rencana'}): ${formatIDR(tx.amount)}`);
    }
  }

  lines.push(
    '',
    'STATUS UTANG & TARGET',
    `- Target Bebas Utang  : ${debtDash.debtFreeMonth ? monthLabel(debtDash.debtFreeMonth, true) : 'Bebas Utang'}`,
    `- Sisa Total Utang    : ${formatIDR(debtDash.totalRemainingAll)}`
  );
  if (activeGoal) {
    lines.push(`- ${activeGoal.name}: ${formatIDR(activeGoal.actualBalance || 0)} / ${formatIDR(activeGoal.targetAmount || 0)}`);
  }
  return lines.join('\n');
}

export function buildHtmlReport(state, scope = 'month') {
  const ym = state.activeMonth;
  const { year } = parseYm(ym);
  const debtDash = computeDebtDashboard(state.debts, ym, state.months);
  const yearSummary = computeYearSummary(state, year);
  const activeGoal = (state.goals && state.goals[0]) || null;
  const goalContribs = yearSummary.months.map((m) => ({
    ym: m.ym,
    amount: getNetSavingsForMonth(state, m.ym, m.savingsAllocation)
  }));
  const goalSim = activeGoal ? simulateGoalScenarios(activeGoal, goalContribs) : null;
  const title = scope === 'year'
    ? `Laporan Keuangan Tahunan ${year}`
    : `Laporan Keuangan ${monthLabel(ym, true)}`;

  let bodyHtml = '';

  if (scope === 'year') {
    const t = yearSummary.totals;
    bodyHtml = `
      <div class="grid">
        <div class="kpi"><div class="k">Total Pemasukan</div><div class="v">${xmlEscape(formatIDR(t.totalIncome))}</div></div>
        <div class="kpi"><div class="k">Total Pengeluaran</div><div class="v red">${xmlEscape(formatIDR(t.totalExpense))}</div></div>
        <div class="kpi"><div class="k">Total Sisa Bersih</div><div class="v green">${xmlEscape(formatIDR(t.totalRemainder))}</div></div>
        <div class="kpi"><div class="k">Total Tabungan</div><div class="v green">${xmlEscape(formatIDR(t.totalSavings))}</div></div>
      </div>
      <h2>Rekap 12 Bulan (${year})</h2>
      <table>
        <thead>
          <tr><th>Bulan</th><th class="num">Masuk</th><th class="num">Utang</th><th class="num">Wajib</th><th class="num">Hidup</th><th class="num">Keluar</th><th class="num">Sisa</th><th class="num">Tabung</th></tr>
        </thead>
        <tbody>
          ${yearSummary.months.map((m) => `
            <tr>
              <td>${xmlEscape(monthLabel(m.ym))}</td>
              <td class="num">${xmlEscape(formatIDR(m.baseIncome))}</td>
              <td class="num">${xmlEscape(formatIDR(m.debtTotal))}</td>
              <td class="num">${xmlEscape(formatIDR(m.rutinTotal))}</td>
              <td class="num">${xmlEscape(formatIDR(m.hidupTotal))}</td>
              <td class="num">${xmlEscape(formatIDR(m.totalExpense))}</td>
              <td class="num ${m.baseIncome >= m.totalExpense ? 'green' : 'red'}">${xmlEscape(formatIDR(m.baseIncome - m.totalExpense))}</td>
              <td class="num green">${xmlEscape(formatIDR(m.savingsAllocation))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else {
    const m = computeMonthSummary(state, ym);
    bodyHtml = `
      <div class="grid">
        <div class="kpi"><div class="k">Pemasukan Diterima</div><div class="v">${xmlEscape(formatIDR(m.totalReceivedIncome))}</div><div class="s">Rencana: ${xmlEscape(formatIDR(m.totalIncome))}</div></div>
        <div class="kpi"><div class="k">Total Pengeluaran</div><div class="v red">${xmlEscape(formatIDR(m.totalExpense))}</div><div class="s">${m.paidCount}/${m.totalBillsCount} pos lunas</div></div>
        <div class="kpi"><div class="k">Sisa Uang Real</div><div class="v green">${xmlEscape(formatIDR(m.currentCashBalance))}</div><div class="s">Di luar rencana: ${xmlEscape(formatIDR(m.unplannedTotal))}</div></div>
        <div class="kpi"><div class="k">Proyeksi Sisa Akhir</div><div class="v ${m.projectedRemainder >= 0 ? 'green' : 'red'}">${xmlEscape(formatIDR(m.projectedRemainder))}</div><div class="s">Tabungan: ${xmlEscape(formatIDR(m.savingsAllocation))}</div></div>
      </div>

      <h2>Pemasukan</h2>
      <table>
        <thead><tr><th>Sumber</th><th>Status</th><th class="num">Nominal</th></tr></thead>
        <tbody>
          ${m.incomes.map((inc) => `
            <tr>
              <td>${xmlEscape(inc.name)}</td>
              <td>${inc.received ? 'Sudah diterima' : 'Belum masuk'}</td>
              <td class="num">${xmlEscape(formatIDR(inc.amount))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <h2>Pengeluaran (${m.paidCount}/${m.totalBillsCount} Lunas)</h2>
      <table>
        <thead><tr><th>Pos</th><th>Kategori</th><th>Status</th><th class="num">Nominal</th></tr></thead>
        <tbody>
          ${m.expenses.map((exp) => `
            <tr>
              <td>${xmlEscape(exp.name)}</td>
              <td>${xmlEscape(exp.category)}</td>
              <td>${exp.paid ? 'Lunas' : 'Belum'}</td>
              <td class="num">${xmlEscape(formatIDR(exp.amount))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      ${m.transactions.length > 0 ? `
        <h2>Catatan Harian & Di Luar Rencana</h2>
        <table>
          <thead><tr><th>Tanggal</th><th>Keterangan</th><th>Kategori</th><th>Status</th><th class="num">Nominal</th></tr></thead>
          <tbody>
            ${m.transactions.map((tx) => {
              const stLabel = tx.status === 'planned' ? 'Belum Bayar' : tx.status === 'cancelled' ? 'Dibatalkan' : 'Dibayar';
              return `
              <tr>
                <td>${xmlEscape(tx.date)}</td>
                <td>${xmlEscape(tx.name)}</td>
                <td>${xmlEscape(tx.category || 'Di Luar Rencana')}</td>
                <td>${xmlEscape(stLabel)}</td>
                <td class="num">${xmlEscape(formatIDR(tx.amount))}</td>
              </tr>
            `;
            }).join('')}
          </tbody>
        </table>
      ` : ''}
    `;
  }

  const footerSummary = `
    <h2>Status Utang & Target</h2>
    <div class="grid">
      <div class="kpi"><div class="k">Target Bebas Utang</div><div class="v green">${xmlEscape(debtDash.debtFreeMonth ? monthLabel(debtDash.debtFreeMonth, true) : 'Bebas Utang')}</div><div class="s">Sisa: ${xmlEscape(formatIDR(debtDash.totalRemainingAll))}</div></div>
      ${activeGoal && goalSim ? `<div class="kpi"><div class="k">${xmlEscape(activeGoal.name)}</div><div class="v green">${xmlEscape(formatIDR(activeGoal.actualBalance || 0))}</div><div class="s">Target: ${xmlEscape(formatIDR(activeGoal.targetAmount || 0))} · Proyeksi: ${xmlEscape(formatIDR(goalSim.selected.finalBalance))}</div></div>` : ''}
    </div>
  `;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${xmlEscape(title)} - FinPlan</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #161b22; margin: 28px; font-size: 12px; line-height: 1.5; }
    .head { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #059669; padding-bottom: 10px; margin-bottom: 18px; }
    h1 { margin: 0; font-size: 19px; color: #0f172a; }
    .meta { color: #64748b; font-size: 11px; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: #059669; margin: 20px 0 8px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
    .k { font-size: 10.5px; color: #64748b; font-weight: 600; }
    .v { font-size: 15px; font-weight: 800; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .s { font-size: 10.5px; color: #64748b; margin-top: 2px; }
    .green { color: #059669; }
    .red { color: #dc2626; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums; }
    th, td { padding: 7px 6px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { font-size: 10.5px; color: #64748b; background: #f8fafc; }
    .num { text-align: right; white-space: nowrap; }
    @media print { body { margin: 14px; } }
  </style>
</head>
<body>
  <div class="head">
    <h1>${xmlEscape(title)}</h1>
    <div class="meta">FinPlan · Dicetak ${xmlEscape(todayIso())}</div>
  </div>
  ${bodyHtml}
  ${footerSummary}
</body>
</html>`;
}

export function printReport(state, scope = 'month') {
  const html = buildHtmlReport(state, scope);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) document.body.removeChild(iframe);
      }, 1500);
    }
  }, 150);
}

export function downloadHtmlReport(state, scope = 'month') {
  const html = buildHtmlReport(state, scope);
  const { year } = parseYm(state.activeMonth);
  const suffix = scope === 'year' ? String(year) : state.activeMonth;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  triggerDownload(blob, `finplan-report-${suffix}.html`);
}

export function exportGoogleCalendarIcs(state, scope = 'year', includeLiving = false) {
  const groups = getReminderGroupsForScope(state, scope, includeLiving);
  const ics = buildGroupedIcs(groups);
  const { year } = parseYm(state.activeMonth);
  const suffix = scope === 'year' ? String(year) : state.activeMonth;
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
  triggerDownload(blob, `finplan-google-calendar-${suffix}.ics`);
  return groups.length;
}
