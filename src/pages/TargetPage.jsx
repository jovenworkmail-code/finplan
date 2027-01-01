import { useState } from 'preact/hooks';
import { computeYearSummary } from '../engine/cashflow.js';
import { getNetSavingsForMonth } from '../engine/pockets.js';
import { simulateGoalScenarios, computeTripBudget } from '../engine/invest.js';
import { formatIDR, formatCompactIDR, formatForeign, formatPercent, monthLabel, parseYm, todayIso } from '../engine/format.js';
import { Icon } from '../components/Icons.jsx';
import { Modal } from '../components/Modal.jsx';

export function TargetPage({ state, onUpdate, notify }) {
  const hidden = state.settings.privacyMode;
  const [subTab, setSubTab] = useState('invest');
  const [bibitOpen, setBibitOpen] = useState(false);

  const goal = state.goals[0];
  const { year } = parseYm(state.activeMonth);
  const yearSummary = computeYearSummary(state, goal.targetYear || year);
  const contribs = yearSummary.months.map((m) => ({
    ym: m.ym,
    amount: getNetSavingsForMonth(state, m.ym, m.savingsAllocation)
  }));
  const sim = simulateGoalScenarios(goal, contribs);
  const trip = computeTripBudget(state.tripBudget, sim.selected.finalBalance);

  const [budgetModal, setBudgetModal] = useState(false);
  const [editingBudgetId, setEditingBudgetId] = useState(null);
  const [bCat, setBCat] = useState('Transportasi Utama');
  const [bName, setBName] = useState('');
  const [bQty, setBQty] = useState('1');
  const [bUnit, setBUnit] = useState('');
  const [bRealized, setBRealized] = useState('0');

  const [ticketModal, setTicketModal] = useState(false);
  const [tDepart, setTDepart] = useState('2027-12-26');
  const [tReturn, setTReturn] = useState('2028-01-05');
  const [tAirline, setTAirline] = useState('');
  const [tRoute, setTRoute] = useState('SIN - KIX');
  const [tPrice, setTPrice] = useState('');
  const [tBag, setTBag] = useState('500000');
  const [tNote, setTNote] = useState('');

  const updateGoal = (patch) => {
    onUpdate((prev) => ({
      ...prev,
      goals: prev.goals.map((g, idx) => (idx === 0 ? { ...g, ...patch } : g))
    }));
  };

  const updateTrip = (patch) => {
    onUpdate((prev) => ({
      ...prev,
      tripBudget: {
        ...prev.tripBudget,
        ...patch
      }
    }));
  };

  const openNewBudgetItem = () => {
    setEditingBudgetId(null);
    setBCat('Transportasi Utama');
    setBName('');
    setBQty('1');
    setBUnit('');
    setBRealized('0');
    setBudgetModal(true);
  };

  const openEditBudgetItem = (item) => {
    setEditingBudgetId(item.id);
    setBCat(item.category || 'Transportasi Utama');
    setBName(item.name || '');
    setBQty(String(item.qty || 1));
    setBUnit(String(item.unitIdr || 0));
    setBRealized(String(item.realizedIdr || 0));
    setBudgetModal(true);
  };

  const addBudgetItem = (e) => {
    e.preventDefault();
    const unit = Number(bUnit) || 0;
    const qty = Math.max(1, Number(bQty) || 1);
    const realized = Math.max(0, Number(bRealized) || 0);
    if (!bName.trim() || unit < 0) return;
    if (editingBudgetId) {
      updateTrip({
        items: (state.tripBudget.items || []).map((item) =>
          item.id === editingBudgetId
            ? { ...item, category: bCat, name: bName.trim(), qty, unitIdr: unit, realizedIdr: realized }
            : item
        )
      });
      notify('Item budget diperbarui');
    } else {
      updateTrip({
        items: [
          ...(state.tripBudget.items || []),
          {
            id: `tb-${Date.now()}`,
            category: bCat,
            name: bName.trim(),
            qty,
            unitIdr: unit,
            realizedIdr: realized,
            status: realized >= qty * unit && unit > 0 ? 'Lunas' : (realized > 0 ? 'DP / Sebagian' : 'Belum'),
            note: ''
          }
        ]
      });
      notify('Item budget ditambahkan');
    }
    setEditingBudgetId(null);
    setBName('');
    setBQty('1');
    setBUnit('');
    setBRealized('0');
    setBudgetModal(false);
  };

  const cycleBudgetStatus = (itemId) => {
    const order = ['Belum', 'DP / Sebagian', 'Lunas', 'Opsional'];
    updateTrip({
      items: (state.tripBudget.items || []).map((item) => {
        if (item.id !== itemId) return item;
        const next = order[(order.indexOf(item.status) + 1) % order.length];
        return {
          ...item,
          status: next,
          realizedIdr: next === 'Lunas' ? item.qty * item.unitIdr : (next === 'Belum' ? 0 : item.realizedIdr)
        };
      })
    });
  };

  const deleteBudgetItem = (itemId) => {
    updateTrip({
      items: (state.tripBudget.items || []).filter((x) => x.id !== itemId)
    });
  };

  const addTicket = (e) => {
    e.preventDefault();
    const price = Number(tPrice) || 0;
    if (!tAirline.trim() || price <= 0) return;
    onUpdate((prev) => ({
      ...prev,
      ticketWatchlist: [
        {
          id: `tk-${Date.now()}`,
          checkedAt: todayIso(),
          departDate: tDepart,
          returnDate: tReturn,
          airline: tAirline.trim(),
          route: tRoute.trim(),
          ticketIdr: price,
          baggageIdr: Number(tBag) || 0,
          note: tNote.trim()
        },
        ...(prev.ticketWatchlist || [])
      ]
    }));
    setTAirline('');
    setTPrice('');
    setTNote('');
    setTicketModal(false);
    notify('Harga tiket tersimpan');
  };

  const deleteTicket = (id) => {
    onUpdate((prev) => ({
      ...prev,
      ticketWatchlist: (prev.ticketWatchlist || []).filter((x) => x.id !== id)
    }));
  };

  const toggleBibitMonth = (targetYm, amount) => {
    const curDone = Boolean(state.months?.[targetYm]?.bibitDeposited);
    const nextDone = !curDone;
    onUpdate((prev) => {
      const m = prev.months[targetYm] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const captured = m.bibitDepositAmount ?? amount;
      const delta = nextDone ? amount : -captured;
      return {
        ...prev,
        months: {
          ...prev.months,
          [targetYm]: {
            ...m,
            bibitDeposited: nextDone,
            bibitDepositAmount: nextDone ? amount : null
          }
        },
        goals: prev.goals.map((g, idx) =>
          idx === 0 ? { ...g, actualBalance: Math.max(0, (Number(g.actualBalance) || 0) + delta) } : g
        )
      };
    });
    notify(
      nextDone
        ? `Setoran Bibit ${monthLabel(targetYm)} dicatat (+${formatCompactIDR(amount, hidden)})`
        : `Setoran Bibit ${monthLabel(targetYm)} dibatalkan`
    );
  };

  const savingsMonths = yearSummary.months
    .map((m) => ({ ...m, netSavings: getNetSavingsForMonth(state, m.ym, m.savingsAllocation) }))
    .filter((m) => m.netSavings > 0);
  const depositedMonthsCount = savingsMonths.filter((m) => Boolean(state.months?.[m.ym]?.bibitDeposited)).length;

  const actualBal = Number(goal.actualBalance) || 0;
  const pctGoal = goal.targetAmount > 0
    ? Math.min(100, Math.round((actualBal / goal.targetAmount) * 100))
    : 0;

  return (
    <>
      <div class="seg-control">
        <button type="button" class={`seg-btn ${subTab === 'invest' ? 'active' : ''}`} onClick={() => setSubTab('invest')}>
          Reksa Dana
        </button>
        <button type="button" class={`seg-btn ${subTab === 'budget' ? 'active' : ''}`} onClick={() => setSubTab('budget')}>
          Budget Trip
        </button>
        <button type="button" class={`seg-btn ${subTab === 'tickets' ? 'active' : ''}`} onClick={() => setSubTab('tickets')}>
          Tiket
        </button>
      </div>

      {subTab === 'invest' && (
        <>
          <div class="card card-hero hero-growth">
            <div class="row-between">
              <span class="hero-label">{goal.name} (Aktual)</span>
              <span class={`pill ${pctGoal >= 100 ? 'green' : 'gold'}`}>{pctGoal}% terkumpul</span>
            </div>
            <div class="hero-amount">{formatIDR(actualBal, hidden)}</div>
            <div class="hero-sub">
              <span class="pill">Target: {formatIDR(goal.targetAmount, hidden)}</span>
              <span class="pill green">
                Proyeksi Des: {formatIDR(sim.selected.finalBalance, hidden)}
              </span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style={`width:${pctGoal}%`} />
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Saldo Aktual (Bibit / Rekening)</h3>
              <span class="muted" style="white-space:nowrap;flex-shrink:0">Rencana vs Nyata</span>
            </div>
            <div class="grid-2">
              <div class="field" style="margin-bottom:0">
                <label>Saldo Aktual (Rp)</label>
                <input
                  class="input"
                  type="number"
                  inputMode="numeric"
                  value={goal.actualBalance || 0}
                  onInput={(e) => updateGoal({ actualBalance: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>Target Dana (Rp)</label>
                <input
                  class="input"
                  type="number"
                  inputMode="numeric"
                  value={goal.targetAmount || 0}
                  onInput={(e) => updateGoal({ targetAmount: Math.max(0, Number(e.target.value) || 0) })}
                />
              </div>
            </div>
            <div class="muted" style="margin-top:8px">
              Selisih ke target: <strong>{formatIDR(Math.max(0, (goal.targetAmount || 0) - (goal.actualBalance || 0)), hidden)}</strong> lagi dari saldo aktual saat ini.
            </div>
          </div>

          <div class="card">
            <button type="button" class="collapse-btn" onClick={() => setBibitOpen((v) => !v)}>
              <div>
                <h3 class="section-title">Checklist Setoran Bibit ({depositedMonthsCount}/{savingsMonths.length})</h3>
                <div class="muted">Centang saat selesai beli reksa dana, saldo aktual otomatis bertambah</div>
              </div>
              <Icon name={bibitOpen ? 'chev-up' : 'chev-down'} size={18} />
            </button>
            {bibitOpen && (
              <div class="list" style="margin-top:12px">
                {savingsMonths.map((m) => {
                  const done = Boolean(state.months?.[m.ym]?.bibitDeposited);
                  const mmAmt = Math.round(m.netSavings * (goal.mmAllocation ?? 0.7));
                  const eqAmt = Math.max(0, m.netSavings - mmAmt);
                  const isLastCash = goal.lastMonthCash !== false && m.ym === savingsMonths[savingsMonths.length - 1]?.ym;
                  return (
                    <div key={m.ym} class={`list-item ${done ? 'paid' : ''}`}>
                      <button
                        type="button"
                        class={`check-btn ${done ? 'checked' : ''}`}
                        onClick={() => toggleBibitMonth(m.ym, m.netSavings)}
                        aria-label={`Setoran Bibit ${monthLabel(m.ym)}`}
                      >
                        {done && <Icon name="check" size={14} />}
                      </button>
                      <div class="item-body">
                        <div class="item-title">{monthLabel(m.ym)}</div>
                        <div class="item-sub">
                          {isLastCash
                            ? 'Cash (bulan terakhir, tidak perlu diinvestasikan)'
                            : `PU ${Math.round((goal.mmAllocation ?? 0.7) * 100)}%: ${formatCompactIDR(mmAmt, hidden)} · Saham: ${formatCompactIDR(eqAmt, hidden)}`}
                        </div>
                      </div>
                      <div class="item-right">
                        <div class="item-amt">{formatIDR(m.netSavings, hidden)}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Alokasi & Parameter Reksa Dana</h3>
            </div>
            <div class="field">
              <label>Alokasi Pasar Uang: {Math.round(goal.mmAllocation * 100)}% · Saham: {Math.round((1 - goal.mmAllocation) * 100)}%</label>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={Math.round(goal.mmAllocation * 100)}
                onInput={(e) => updateGoal({ mmAllocation: Number(e.target.value) / 100 })}
                style="width:100%"
              />
            </div>
            <div class="grid-2">
              <div class="field">
                <label>Return PU / Thn (%)</label>
                <input
                  class="input"
                  type="number"
                  step="0.01"
                  value={Number(((goal.mmReturn || 0) * 100).toFixed(2))}
                  onInput={(e) => updateGoal({ mmReturn: (Number(e.target.value) || 0) / 100 })}
                />
              </div>
              <div class="field">
                <label>Skenario Aktif</label>
                <select
                  class="select"
                  value={goal.activeScenarioId}
                  onChange={(e) => updateGoal({ activeScenarioId: e.target.value })}
                >
                  {sim.activeScenarios.map((sc) => (
                    <option key={sc.id} value={sc.id}>{sc.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <label class="row" style="font-size:12px;cursor:pointer">
              <input
                type="checkbox"
                checked={goal.lastMonthCash !== false}
                onChange={(e) => updateGoal({ lastMonthCash: e.target.checked })}
              />
              Bulan terakhir (Desember) disimpan sebagai cash (0% return)
            </label>
          </div>

          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Perbandingan Skenario ({Math.round(goal.mmAllocation * 100)}/{Math.round((1 - goal.mmAllocation) * 100)})</h3>
            </div>
            {Math.round((1 - goal.mmAllocation) * 100) === 0 && (
              <div class="muted" style="margin-bottom:8px">
                Porsi saham 0%, jadi semua skenario mengikuti return 100% Pasar Uang ({formatPercent(goal.mmReturn)}).
              </div>
            )}
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Skenario</th>
                    <th>Est. Ret</th>
                    <th>Nilai Akhir</th>
                    <th>Untung</th>
                  </tr>
                </thead>
                <tbody>
                  {sim.activeScenarios.map((sc) => (
                    <tr key={sc.id} style={sc.id === goal.activeScenarioId ? 'font-weight:800' : ''}>
                      <td>{sc.label}</td>
                      <td>{formatPercent(sc.blendedRate)}</td>
                      <td>{formatIDR(sc.finalBalance, hidden)}</td>
                      <td style={`color:${sc.profit >= 0 ? 'var(--green)' : 'var(--red)'}`}>
                        {sc.profit >= 0 ? '+' : ''}{formatIDR(sc.profit, hidden)}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td><em>100% Pasar Uang</em></td>
                    <td>{formatPercent(goal.mmReturn)}</td>
                    <td>{formatIDR(sim.benchmarkMm.finalBalance, hidden)}</td>
                    <td style="color:var(--green)">+{formatIDR(sim.benchmarkMm.profit, hidden)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Pembanding 50% PU / 50% Saham</h3>
            </div>
            <div class="table-wrap">
              <table class="data-table compact-table">
                <thead>
                  <tr>
                    <th>Skenario</th>
                    <th>Nilai Akhir</th>
                    <th>Untung/Rugi</th>
                  </tr>
                </thead>
                <tbody>
                  {sim.fiftyFiftyScenarios.map((sc) => (
                    <tr key={sc.id}>
                      <td>{sc.label}</td>
                      <td>{formatIDR(sc.finalBalance, hidden)}</td>
                      <td style={`color:${sc.profit >= 0 ? 'var(--green)' : 'var(--red)'}`}>
                        {sc.profit >= 0 ? '+' : ''}{formatIDR(sc.profit, hidden)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === 'budget' && (
        <>
          <div class="card card-hero hero-trip">
            <div class="row-between">
              <span class="hero-label">{state.tripBudget.title}</span>
              <span class={`pill ${trip.isSurplus ? 'sakura' : 'red'}`}>
                {trip.isSurplus ? 'SURPLUS' : 'KURANG'}
              </span>
            </div>
            <div class="hero-amount">{formatIDR(trip.totalEstimatedIdr, hidden)}</div>
            <div class="hero-sub">
              <span class="pill">{formatForeign(trip.totalEstimatedForeign, trip.currencySymbol, hidden)}</span>
              <span class={`pill ${trip.isSurplus ? 'green' : 'red'}`}>
                Sisa: {formatIDR(trip.surplusIdr, hidden)}
              </span>
            </div>
            <div class="progress-track">
              <div
                class="progress-fill"
                style={`width:${trip.totalEstimatedIdr > 0 ? Math.min(100, Math.round((trip.totalRealizedIdr / trip.totalEstimatedIdr) * 100)) : 0}%`}
              />
            </div>
          </div>

          <div class="card">
            <div class="grid-2">
              <div class="field" style="margin-bottom:0">
                <label>Kurs 1 {trip.currencyCode} (Rp)</label>
                <input
                  class="input"
                  type="number"
                  value={trip.rate}
                  onInput={(e) => updateTrip({ exchangeRate: Math.max(1, Number(e.target.value) || 1) })}
                />
              </div>
              <div class="field" style="margin-bottom:0">
                <label>Sudah Dibayar</label>
                <div class="stat-val green" style="padding-top:6px">{formatIDR(trip.totalRealizedIdr, hidden)}</div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <div>
                <h3 class="section-title">Pos Pengeluaran ({trip.items.length})</h3>
                <div class="muted">Tap item untuk edit · tap badge untuk ubah status</div>
              </div>
              <button type="button" class="link-btn" onClick={openNewBudgetItem}>+ Item</button>
            </div>
            <div class="list">
              {trip.items.map((item) => (
                <div key={item.id} class={`list-item ${item.status === 'Lunas' ? 'paid' : ''}`}>
                  <div class="item-body" style="cursor:pointer" onClick={() => openEditBudgetItem(item)}>
                    <div class="item-title">{item.name}</div>
                    <div class="item-sub">
                      {item.category} · {item.qty}x {formatIDR(item.unitIdr, hidden)} ({formatForeign(item.totalForeign, trip.currencySymbol, hidden)})
                    </div>
                  </div>
                  <div class="row">
                    <div class="item-right">
                      <div class="item-amt">{formatIDR(item.totalIdr, hidden)}</div>
                      <button
                        type="button"
                        class={`pill ${item.status === 'Lunas' ? 'green' : item.status === 'Opsional' ? 'amber' : 'blue'}`}
                        style="border:none;cursor:pointer;margin-top:3px"
                        onClick={() => cycleBudgetStatus(item.id)}
                      >
                        {item.status}
                      </button>
                    </div>
                    <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => deleteBudgetItem(item.id)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {subTab === 'tickets' && (
        <div class="card">
          <div class="section-head">
            <h3 class="section-title">Pantau Harga Tiket</h3>
            <button type="button" class="link-btn" onClick={() => setTicketModal(true)}>+ Catat</button>
          </div>
          {(state.ticketWatchlist || []).length === 0 ? (
            <div class="muted">Belum ada catatan harga tiket. Tambahkan saat cek Google Flights atau Skyscanner.</div>
          ) : (
            <div class="list">
              {(state.ticketWatchlist || []).map((tk) => (
                <div key={tk.id} class="list-item">
                  <div class="item-body">
                    <div class="item-title">{tk.airline} · {tk.route}</div>
                    <div class="item-sub">{tk.departDate} → {tk.returnDate} · Cek {tk.checkedAt}</div>
                    {tk.note && <div class="item-sub">{tk.note}</div>}
                  </div>
                  <div class="row">
                    <div class="item-right">
                      <div class="item-amt">{formatIDR((tk.ticketIdr || 0) + (tk.baggageIdr || 0), hidden)}</div>
                      <div class="item-sub">Bagasi: {formatIDR(tk.baggageIdr || 0, hidden)}</div>
                    </div>
                    <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => deleteTicket(tk.id)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={budgetModal} title={editingBudgetId ? 'Edit Item Budget Trip' : 'Tambah Item Budget Trip'} onClose={() => setBudgetModal(false)}>
        <form onSubmit={addBudgetItem}>
          <div class="field">
            <label>Kategori</label>
            <select class="select" value={bCat} onChange={(e) => setBCat(e.target.value)}>
              <option value="Dokumen & Pra-Berangkat">Dokumen & Pra-Berangkat</option>
              <option value="Transportasi Utama">Transportasi Utama</option>
              <option value="Transportasi Lokal">Transportasi Lokal</option>
              <option value="Akomodasi">Akomodasi</option>
              <option value="Makan & Minum">Makan & Minum</option>
              <option value="Internet & Utilitas">Internet & Utilitas</option>
              <option value="Wisata & Belanja">Wisata & Belanja</option>
              <option value="Dana Darurat">Dana Darurat</option>
            </select>
          </div>
          <div class="field">
            <label>Nama Item</label>
            <input class="input" value={bName} onInput={(e) => setBName(e.target.value)} placeholder="Contoh: Jaket Winter & Heattech" required />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Qty / Hari</label>
              <input class="input" type="number" min="1" value={bQty} onInput={(e) => setBQty(e.target.value)} required />
            </div>
            <div class="field">
              <label>Harga Satuan (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={bUnit} onInput={(e) => setBUnit(e.target.value)} required />
            </div>
          </div>
          <div class="field">
            <label>Sudah Dibayar / Realisasi (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={bRealized} onInput={(e) => setBRealized(e.target.value)} />
          </div>
          <button type="submit" class="btn primary full">Simpan Item</button>
        </form>
      </Modal>

      <Modal open={ticketModal} title="Catat Pantauan Harga Tiket" onClose={() => setTicketModal(false)}>
        <form onSubmit={addTicket}>
          <div class="field">
            <label>Maskapai</label>
            <input class="input" value={tAirline} onInput={(e) => setTAirline(e.target.value)} placeholder="Scoot / AirAsia X" required />
          </div>
          <div class="field">
            <label>Rute</label>
            <input class="input" value={tRoute} onInput={(e) => setTRoute(e.target.value)} placeholder="SIN - KIX Direct" />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Tgl Pergi</label>
              <input class="input" type="date" value={tDepart} onInput={(e) => setTDepart(e.target.value)} />
            </div>
            <div class="field">
              <label>Tgl Pulang</label>
              <input class="input" type="date" value={tReturn} onInput={(e) => setTReturn(e.target.value)} />
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Tiket PP (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={tPrice} onInput={(e) => setTPrice(e.target.value)} required />
            </div>
            <div class="field">
              <label>Bagasi (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={tBag} onInput={(e) => setTBag(e.target.value)} />
            </div>
          </div>
          <div class="field">
            <label>Catatan</label>
            <input class="input" value={tNote} onInput={(e) => setTNote(e.target.value)} placeholder="Transit KUL 2 jam, Skyscanner" />
          </div>
          <button type="submit" class="btn primary full">Simpan Pantauan</button>
        </form>
      </Modal>
    </>
  );
}
