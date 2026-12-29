import { monthShort, formatCompactIDR } from '../engine/format.js';

export function BarChart({ months, hidden }) {
  const maxVal = Math.max(
    1,
    ...months.map((m) => Math.max(m.totalIncome, m.totalExpense, m.savingsAllocation))
  );
  const w = 360;
  const h = 150;
  const padB = 24;
  const chartH = h - padB - 10;
  const groupW = w / Math.max(1, months.length);

  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} style="width:100%;height:auto;display:block">
        {months.map((m, idx) => {
          const x0 = idx * groupW + 3;
          const bw = Math.max(4, (groupW - 8) / 3);
          const hIn = (m.totalIncome / maxVal) * chartH;
          const hOut = (m.totalExpense / maxVal) * chartH;
          const hSav = (m.savingsAllocation / maxVal) * chartH;
          return (
            <g key={m.ym}>
              <rect x={x0} y={10 + chartH - hIn} width={bw} height={hIn} rx="2" fill="#38bdf8" />
              <rect x={x0 + bw + 1} y={10 + chartH - hOut} width={bw} height={hOut} rx="2" fill="#f87171" />
              <rect x={x0 + (bw + 1) * 2} y={10 + chartH - hSav} width={bw} height={hSav} rx="2" fill="#34d399" />
              <text
                x={x0 + groupW / 2 - 2}
                y={h - 6}
                text-anchor="middle"
                fill="#94a3b8"
                font-size="8.5"
              >
                {monthShort(m.ym)}
              </text>
            </g>
          );
        })}
      </svg>
      <div class="row" style="justify-content:center;gap:14px;margin-top:6px;font-size:11px;color:var(--text-muted)">
        <span><strong style="color:#38bdf8">■</strong> Masuk</span>
        <span><strong style="color:#f87171">■</strong> Keluar</span>
        <span><strong style="color:#34d399">■</strong> Tabungan</span>
        <span>Maks: {formatCompactIDR(maxVal, hidden)}</span>
      </div>
    </div>
  );
}
