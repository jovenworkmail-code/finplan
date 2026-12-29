import { computeYearSummary } from '../engine/cashflow.js';
import { monthLabel } from '../engine/format.js';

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
  const datePart = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `finplan-backup-${datePart}.json`);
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
      m.totalIncome,
      m.debtTotal,
      m.rutinTotal,
      m.hidupTotal,
      m.dailyTransactionsTotal,
      m.totalExpense,
      m.projectedRemainder,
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
      m.totalIncome, m.debtTotal, m.rutinTotal, m.hidupTotal,
      m.dailyTransactionsTotal, m.totalExpense, m.projectedRemainder,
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
