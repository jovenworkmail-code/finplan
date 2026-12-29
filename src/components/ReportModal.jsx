import { useState } from 'preact/hooks';
import { Modal } from './Modal.jsx';
import {
  buildTextReport,
  printReport,
  downloadHtmlReport,
  exportYearExcel,
  exportYearCsv
} from '../store/export.js';
import { monthLabel, parseYm } from '../engine/format.js';

export function ReportModal({ open, state, initialScope = 'month', onClose, notify }) {
  const [scope, setScope] = useState(initialScope);
  const { year } = parseYm(state.activeMonth);
  const previewText = open ? buildTextReport(state, scope) : '';

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(previewText);
      notify('Ringkasan laporan tersalin');
    } catch {
      notify('Gagal menyalin otomatis, coba salin dari preview');
    }
  };

  return (
    <Modal open={open} title="Generate Report" onClose={onClose}>
      <div class="seg-control" style="margin-bottom:14px">
        <button
          type="button"
          class={`seg-btn ${scope === 'month' ? 'active' : ''}`}
          onClick={() => setScope('month')}
        >
          Bulan ({monthLabel(state.activeMonth)})
        </button>
        <button
          type="button"
          class={`seg-btn ${scope === 'year' ? 'active' : ''}`}
          onClick={() => setScope('year')}
        >
          Tahun {year}
        </button>
      </div>

      <pre class="report-preview">{previewText}</pre>

      <div class="list" style="gap:8px;margin-top:14px">
        <button
          type="button"
          class="btn primary full"
          onClick={() => {
            printReport(state, scope);
            notify('Membuka dialog cetak / simpan PDF');
          }}
        >
          Cetak / Simpan PDF
        </button>
        <button type="button" class="btn full" onClick={copyText}>
          Salin Ringkasan Teks
        </button>
        <div class="grid-2">
          <button
            type="button"
            class="btn"
            onClick={() => {
              exportYearExcel(state, year);
              notify(`Excel ${year} diunduh`);
            }}
          >
            Excel {year}
          </button>
          <button
            type="button"
            class="btn"
            onClick={() => {
              exportYearCsv(state, year);
              notify(`CSV ${year} diunduh`);
            }}
          >
            CSV {year}
          </button>
        </div>
        <button
          type="button"
          class="link-btn muted-link"
          style="justify-content:center;padding:8px"
          onClick={() => {
            downloadHtmlReport(state, scope);
            notify('Laporan HTML diunduh');
          }}
        >
          Unduh Laporan HTML (bisa dibuka offline)
        </button>
      </div>
    </Modal>
  );
}
