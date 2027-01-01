import { setPayLaterPaid } from '../engine/paylater.js';
import { PayLaterForecast, PayLaterBillEditor } from '../components/PayLater.jsx';
import { useState } from 'preact/hooks';
import { computeMonthSummary, computeYearSummary } from '../engine/cashflow.js';
import { addMonths, formatIDR, formatCompactIDR, monthLabel, monthShort, parseYm, todayIso } from '../engine/format.js';
import { exportYearCsv, exportYearExcel } from '../store/export.js';
import { Icon } from '../components/Icons.jsx';
import { BrandIcon, IconPicker } from '../components/BrandIcon.jsx';
import { Modal } from '../components/Modal.jsx';
import { ReportModal } from '../components/ReportModal.jsx';
import { BarChart } from '../components/BarChart.jsx';
import { useDragTick } from '../components/useDragTick.js';

const BASE_CATEGORIES = ['Utang & Cicilan', 'Rutin Wajib', 'Biaya Hidup', 'Dana Darurat'];

const CATEGORY_META = {
  'Utang & Cicilan': { label: 'Utang & Cicilan', color: 'var(--red)' },
  'Rutin Wajib': { label: 'Rutin Wajib (Primer)', color: 'var(--amber)' },
  'Biaya Hidup': { label: 'Biaya Hidup', color: 'var(--green)' },
  'Dana Darurat': { label: 'Dana Darurat', color: '#fb7185' }
};

function getCategoryMeta(cat) {
  return CATEGORY_META[cat] || { label: cat || 'Lainnya', color: 'var(--purple)' };
}

export function MonthlyPage({ state, onUpdate, notify }) {
  const ym = state.activeMonth;
  const hidden = state.settings.privacyMode;
  const [viewMode, setViewMode] = useState('month');
  const [catFilter, setCatFilter] = useState('Semua');
  const [grouped, setGrouped] = useState(true);
  const expenseView = state.settings.expenseView || 'card';
  const toggleExpenseView = () => {
    const next = expenseView === 'card' ? 'list' : 'card';
    onUpdate((prev) => ({
      ...prev,
      settings: { ...prev.settings, expenseView: next }
    }));
  };

  const [incomeModal, setIncomeModal] = useState(false);
  const [incName, setIncName] = useState('');
  const [incAmt, setIncAmt] = useState('');
  const [incDate, setIncDate] = useState('');

  const [itemModal, setItemModal] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemAmt, setItemAmt] = useState('');
  const [itemCat, setItemCat] = useState('Rutin Wajib');
  const [itemType, setItemType] = useState('month_only');
  const [itemDue, setItemDue] = useState('1');
  const [itemDueConfirmed, setItemDueConfirmed] = useState(true);
  const [itemIcon, setItemIcon] = useState('');

  const [txModal, setTxModal] = useState(false);
  const [editingTxId, setEditingTxId] = useState(null);
  const [txFilterCat, setTxFilterCat] = useState('Semua');
  const [txFilterStatus, setTxFilterStatus] = useState('Semua');
  const [txSearch, setTxSearch] = useState('');
  const [txName, setTxName] = useState('');
  const [txAmt, setTxAmt] = useState('');
  const [txCat, setTxCat] = useState((state.categories && state.categories[0]) || 'Di Luar Rencana');
  const [txNewCat, setTxNewCat] = useState('');
  const [txDate, setTxDate] = useState(todayIso().startsWith(ym) ? todayIso() : `${ym}-01`);
  const [txBudgetEntry, setTxBudgetEntry] = useState('');
  const [txStatus, setTxStatus] = useState('paid');
  const [txNote, setTxNote] = useState('');

  const [editActual, setEditActual] = useState(null);
  const [editScope, setEditScope] = useState('month');
  const [actualVal, setActualVal] = useState('');
  const [editName, setEditName] = useState('');
  const [editCat, setEditCat] = useState('Rutin Wajib');
  const [editAmt, setEditAmt] = useState('');
  const [editMode, setEditMode] = useState('fixed');
  const [editDue, setEditDue] = useState('1');
  const [editDueConfirmed, setEditDueConfirmed] = useState(true);
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editIcon, setEditIcon] = useState('');

  const [editIncome, setEditIncome] = useState(null);
  const [editIncName, setEditIncName] = useState('');
  const [editIncAmt, setEditIncAmt] = useState('');
  const [editIncDate, setEditIncDate] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  const [payLaterEditor, setPayLaterEditor] = useState(null);
  const openExpenseEditor = (exp) => {
    if (exp.source === 'paylater') {
      setPayLaterEditor(state.payLaterPlatforms.find((p) => p.id === exp.refId));
      return;
    }
    setEditActual(exp);
    setEditScope(exp.source === 'custom' ? 'rule' : 'month');
    setActualVal(exp.actualAmount !== null ? String(exp.actualAmount) : String(exp.plannedAmount));
    if (exp.source === 'recurring') {
      const rec = (state.recurring || []).find((r) => r.id === exp.refId);
      setEditName(rec?.name || exp.name);
      setEditCat(rec?.category || exp.category || 'Rutin Wajib');
      setEditMode(rec?.mode || 'fixed');
      setEditAmt(String(rec?.mode === 'per_day' ? (rec?.dailyAmount || 0) : (rec?.amount || exp.plannedAmount)));
      setEditDue(String(rec?.dueDay || exp.dueDay || 10));
      setEditDueConfirmed(typeof rec?.dueConfirmed === 'boolean' ? rec.dueConfirmed : Boolean(exp.dueConfirmed));
      setEditStart(rec?.startMonth || '');
      setEditEnd(rec?.endMonth || '');
      setEditIcon(rec?.icon || '');
    } else if (exp.source === 'custom') {
      setEditName(exp.name);
      setEditCat(exp.category || 'Biaya Hidup');
      setEditMode('fixed');
      setEditAmt(String(exp.plannedAmount));
      setEditDue(String(exp.dueDay || 15));
      setEditDueConfirmed(Boolean(exp.dueConfirmed));
      setEditStart('');
      setEditEnd('');
      setEditIcon(exp.icon || '');
    }
  };

  const saveRuleEdit = (e) => {
    e.preventDefault();
    if (!editActual || !editName.trim()) return;
    const num = Math.max(0, Number(editAmt) || 0);
    if (editActual.source === 'recurring') {
      onUpdate((prev) => ({
        ...prev,
        recurring: (prev.recurring || []).map((r) => {
          if (r.id !== editActual.refId) return r;
          const next = {
            ...r,
            name: editName.trim(),
            category: editCat,
            dueDay: Math.max(1, Math.min(31, Number(editDue) || 10)),
            dueConfirmed: Boolean(editDueConfirmed),
            startMonth: editStart.trim() || r.startMonth,
            endMonth: editEnd.trim() || '',
            icon: editIcon || ''
          };
          if (r.mode === 'per_day') {
            next.dailyAmount = num;
          } else {
            next.amount = num;
          }
          return next;
        })
      }));
      notify('Aturan pos rutin diperbarui');
    } else if (editActual.source === 'custom') {
      onUpdate((prev) => {
        const m = prev.months[ym];
        if (!m) return prev;
        return {
          ...prev,
          months: {
            ...prev.months,
            [ym]: {
              ...m,
              customItems: (m.customItems || []).map((c) =>
                c.id === editActual.refId
                  ? {
                      ...c,
                      name: editName.trim(),
                      category: editCat,
                      amount: num,
                      dueDay: Math.max(1, Math.min(31, Number(editDue) || 15)),
                      dueConfirmed: Boolean(editDueConfirmed),
                      icon: editIcon || ''
                    }
                  : c
              )
            }
          }
        };
      });
      notify('Pos pengeluaran diperbarui');
    }
    setEditActual(null);
  };

  const deleteRecurringRule = () => {
    if (!editActual || editActual.source !== 'recurring') return;
    if (!confirm(`Hapus aturan rutin "${editActual.name}" untuk semua bulan?`)) return;
    onUpdate((prev) => ({
      ...prev,
      recurring: (prev.recurring || []).filter((r) => r.id !== editActual.refId)
    }));
    setEditActual(null);
    notify('Pos rutin dihapus');
  };

  const openIncomeEditor = (inc) => {
    setEditIncome(inc);
    setEditIncName(inc.name);
    setEditIncAmt(String(inc.amount));
    setEditIncDate(inc.receiveDate || '');
  };

  const saveIncomeEdit = (e) => {
    e.preventDefault();
    if (!editIncome) return;
    const amt = Math.max(0, Number(editIncAmt) || 0);
    if (editIncome.source === 'salary') {
      onUpdate((prev) => {
        const overrides = { ...(prev.settings.salaryOverrides || {}) };
        if (editIncAmt === '') {
          delete overrides[ym];
        } else {
          overrides[ym] = amt;
        }
        return {
          ...prev,
          settings: { ...prev.settings, salaryOverrides: overrides }
        };
      });
      notify(`Gaji ${monthLabel(ym)} diperbarui`);
    } else if (editIncome.source === 'extra') {
      if (!editIncName.trim()) return;
      onUpdate((prev) => {
        const m = prev.months[ym];
        if (!m) return prev;
        return {
          ...prev,
          months: {
            ...prev.months,
            [ym]: {
              ...m,
              extraIncomes: (m.extraIncomes || []).map((x) =>
                x.id === editIncome.id ? { ...x, name: editIncName.trim(), amount: amt, receiveDate: editIncDate || '' } : x
              )
            }
          }
        };
      });
      notify('Pemasukan tambahan diperbarui');
    }
    setEditIncome(null);
  };

  const summary = computeMonthSummary(state, ym);
  const { year } = parseYm(ym);
  const yearSummary = computeYearSummary(state, year);

  const extraCategories = state.categories || ['Di Luar Rencana', 'Lainnya'];
  const allCategories = Array.from(new Set([...BASE_CATEGORIES, ...extraCategories]));
  const filterCategories = Array.from(new Set(['Semua', 'Belum Lunas', ...BASE_CATEGORIES, ...summary.expenses.map((e) => e.category)]));
  const billProgress = summary.totalBillsCount > 0
    ? Math.round((summary.paidCount / summary.totalBillsCount) * 100)
    : 0;
  const quickAmounts = [10000, 25000, 50000, 100000];

  const changeMonth = (delta) => {
    onUpdate((prev) => ({ ...prev, activeMonth: addMonths(prev.activeMonth, delta) }));
  };

  const setIncomeReceived = (incomeId, value) => {
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, incomeStates: {}, customItems: [], pocketTransfers: {} };
      const cur = (m.incomeStates && m.incomeStates[incomeId]) || {};
      if (Boolean(cur.received) === Boolean(value)) return prev;
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            incomeStates: {
              ...(m.incomeStates || {}),
              [incomeId]: { ...cur, received: Boolean(value) }
            }
          }
        }
      };
    });
  };

  const setPaid = (entryId, value) => {
    if (entryId.startsWith('paylater:')) {
      onUpdate((prev) => setPayLaterPaid(prev, ym, entryId, value));
      return;
    }
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const cur = m.itemStates?.[entryId] || {};
      const nextTransactions = !value && !cur.paid
        ? (prev.transactions || []).filter((t) => !(String(t.date || '').startsWith(ym) && t.budgetEntryId === entryId))
        : prev.transactions;
      return {
        ...prev,
        transactions: nextTransactions,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            itemStates: {
              ...m.itemStates,
              [entryId]: { ...cur, paid: Boolean(value) }
            }
          }
        }
      };
    });
  };

  const incomeDrag = useDragTick('monthly-income', setIncomeReceived);
  const billDrag = useDragTick('monthly-bills', setPaid);

  const saveActualAmount = (e) => {
    e.preventDefault();
    if (!editActual) return;
    const num = Number(actualVal);
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const cur = m.itemStates?.[editActual.id] || {};
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            itemStates: {
              ...m.itemStates,
              [editActual.id]: {
                ...cur,
                actualAmount: actualVal === '' ? undefined : Math.max(0, num)
              }
            }
          }
        }
      };
    });
    setEditActual(null);
    notify('Nominal realisasi disimpan');
  };

  const addExtraIncome = (e) => {
    e.preventDefault();
    const amt = Number(incAmt) || 0;
    if (!incName.trim() || amt <= 0) return;
    onUpdate((prev) => {
      const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            extraIncomes: [
              ...(m.extraIncomes || []),
              { id: `inc-${Date.now()}`, name: incName.trim(), amount: amt, receiveDate: incDate || '' }
            ]
          }
        }
      };
    });
    setIncName('');
    setIncAmt('');
    setIncDate('');
    setIncomeModal(false);
    notify('Pemasukan tambahan disimpan');
  };

  const removeExtraIncome = (incId) => {
    onUpdate((prev) => {
      const m = prev.months[ym];
      if (!m) return prev;
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            extraIncomes: (m.extraIncomes || []).filter((x) => x.id !== incId)
          }
        }
      };
    });
  };

  const addExpenseItem = (e) => {
    e.preventDefault();
    const amt = Number(itemAmt) || 0;
    if (!itemName.trim() || amt <= 0) return;
    if (itemType === 'recurring') {
      onUpdate((prev) => ({
        ...prev,
        recurring: [
          ...(prev.recurring || []),
          {
            id: `rec-${Date.now()}`,
            name: itemName.trim(),
            category: itemCat,
            mode: 'fixed',
            amount: amt,
            startMonth: ym,
            dueDay: Number(itemDue) || 10,
            dueConfirmed: Boolean(itemDueConfirmed),
            icon: itemIcon || ''
          }
        ]
      }));
      notify('Pos rutin baru ditambahkan mulai bulan ini');
    } else {
      onUpdate((prev) => {
        const m = prev.months[ym] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
        return {
          ...prev,
          months: {
            ...prev.months,
            [ym]: {
              ...m,
              customItems: [
                ...(m.customItems || []),
                {
                  id: `cust-${Date.now()}`,
                  name: itemName.trim(),
                  category: itemCat,
                  amount: amt,
                  dueDay: Number(itemDue) || 15,
                  dueConfirmed: Boolean(itemDueConfirmed),
                  icon: itemIcon || ''
                }
              ]
            }
          }
        };
      });
      notify('Pos pengeluaran bulan ini ditambahkan');
    }
    setItemName('');
    setItemAmt('');
    setItemDueConfirmed(true);
    setItemIcon('');
    setItemModal(false);
  };

  const deleteCustomItem = (refId) => {
    onUpdate((prev) => {
      const m = prev.months[ym];
      if (!m) return prev;
      return {
        ...prev,
        months: {
          ...prev.months,
          [ym]: {
            ...m,
            customItems: (m.customItems || []).filter((x) => x.id !== refId)
          }
        }
      };
    });
  };

  const deleteTransaction = (txId) => {
    onUpdate((prev) => ({
      ...prev,
      transactions: (prev.transactions || []).filter((t) => t.id !== txId)
    }));
  };

  const cycleTxStatus = (tx) => {
    const prevStatus = tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid';
    const order = ['paid', 'planned', 'cancelled'];
    const nextStatus = order[(order.indexOf(prevStatus) + 1) % order.length];
    const labels = { paid: 'Sudah Dibayar', planned: 'Belum Dibayar', cancelled: 'Dibatalkan (Exclude)' };
    onUpdate((prev) => ({
      ...prev,
      transactions: (prev.transactions || []).map((t) => (t.id === tx.id ? { ...t, status: nextStatus } : t))
    }));
    notify(`Status "${tx.name}": ${labels[nextStatus]}`, () => {
      onUpdate((prev) => ({
        ...prev,
        transactions: (prev.transactions || []).map((t) => (t.id === tx.id ? { ...t, status: prevStatus } : t))
      }));
    });
  };

  const openNewTx = () => {
    setEditingTxId(null);
    setTxName('');
    setTxAmt('');
    setTxCat((state.categories && state.categories[0]) || 'Di Luar Rencana');
    setTxNewCat('');
    setTxDate(todayIso().startsWith(ym) ? todayIso() : `${ym}-01`);
    setTxBudgetEntry('');
    setTxStatus('paid');
    setTxNote('');
    setTxModal(true);
  };

  const openEditTx = (tx) => {
    setEditingTxId(tx.id);
    setTxName(tx.name || '');
    setTxAmt(String(tx.amount || 0));
    setTxCat(tx.category || 'Di Luar Rencana');
    setTxNewCat('');
    setTxDate(tx.date || `${ym}-01`);
    setTxBudgetEntry(tx.budgetEntryId || '');
    setTxStatus(tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid');
    setTxNote(tx.note || '');
    setTxModal(true);
  };

  const addUnplannedTx = (e) => {
    e.preventDefault();
    const amt = Number(txAmt) || 0;
    if (!txName.trim() || amt <= 0) return;
    const finalCat = (txCat === '__new__' ? txNewCat.trim() : txCat) || 'Di Luar Rencana';
    const finalDate = txDate && txDate.startsWith(ym) ? txDate : `${ym}-01`;
    const finalStatus = txStatus === 'planned' || txStatus === 'cancelled' ? txStatus : 'paid';
    if (editingTxId) {
      onUpdate((prev) => {
        const prevCats = prev.categories || [];
        const nextCats = prevCats.includes(finalCat) ? prevCats : [...prevCats, finalCat];
        return {
          ...prev,
          categories: nextCats,
          transactions: (prev.transactions || []).map((t) =>
            t.id === editingTxId
              ? {
                  ...t,
                  date: finalDate,
                  name: txName.trim(),
                  amount: amt,
                  category: finalCat,
                  budgetEntryId: txBudgetEntry || '',
                  status: finalStatus,
                  note: txNote.trim()
                }
              : t
          )
        };
      });
      notify('Catatan diperbarui');
    } else {
      onUpdate((prev) => {
        const prevCats = prev.categories || [];
        const nextCats = prevCats.includes(finalCat) ? prevCats : [...prevCats, finalCat];
        return {
          ...prev,
          categories: nextCats,
          transactions: [
            {
              id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              date: finalDate,
              name: txName.trim(),
              amount: amt,
              category: finalCat,
              budgetEntryId: txBudgetEntry || '',
              status: finalStatus,
              note: txNote.trim()
            },
            ...(prev.transactions || [])
          ]
        };
      });
      notify(`Tercatat di kategori ${finalCat}`);
    }
    setEditingTxId(null);
    setTxName('');
    setTxAmt('');
    setTxNewCat('');
    setTxBudgetEntry('');
    setTxStatus('paid');
    setTxNote('');
    setTxModal(false);
  };

  const copyCustomToNextMonth = () => {
    const nextYm = addMonths(ym, 1);
    const curCustom = (state.months[ym]?.customItems) || [];
    onUpdate((prev) => {
      const target = prev.months[nextYm] || { extraIncomes: [], itemStates: {}, customItems: [], pocketTransfers: {} };
      const existingNames = new Set((target.customItems || []).map((x) => x.name));
      const clones = curCustom
        .filter((x) => !existingNames.has(x.name))
        .map((x) => ({ ...x, id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` }));
      return {
        ...prev,
        activeMonth: nextYm,
        months: {
          ...prev.months,
          [nextYm]: {
            ...target,
            customItems: [...(target.customItems || []), ...clones]
          }
        }
      };
    });
    notify(`Pindah ke ${monthLabel(nextYm)} (pos rutin & cicilan otomatis aktif)`);
  };

  const filteredExpenses = catFilter === 'Semua'
    ? summary.expenses
    : catFilter === 'Belum Lunas'
      ? summary.expenses.filter((e) => !e.paid)
      : summary.expenses.filter((e) => e.category === catFilter);

  const txCategories = Array.from(new Set(['Semua', ...summary.transactions.map((t) => t.category || 'Di Luar Rencana')]));
  const filteredTransactions = summary.transactions.filter((tx) => {
    const st = tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid';
    if (txFilterStatus === 'Dibayar' && st !== 'paid') return false;
    if (txFilterStatus === 'Belum Bayar' && st !== 'planned') return false;
    if (txFilterStatus === 'Dibatalkan' && st !== 'cancelled') return false;
    if (txFilterCat !== 'Semua' && (tx.category || 'Di Luar Rencana') !== txFilterCat) return false;
    if (txSearch.trim()) {
      const q = txSearch.trim().toLowerCase();
      const hay = `${tx.name} ${tx.category || ''} ${tx.note || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const groupedExpenses = (() => {
    const order = Array.from(new Set([...BASE_CATEGORIES, ...filteredExpenses.map((e) => e.category)]));
    return order
      .map((cat) => {
        const items = filteredExpenses.filter((e) => e.category === cat);
        if (items.length === 0) return null;
        const meta = getCategoryMeta(cat);
        return {
          key: cat,
          label: meta.label,
          color: meta.color,
          total: items.reduce((sum, x) => sum + x.amount, 0),
          paidCount: items.filter((x) => x.paid).length,
          items
        };
      })
      .filter(Boolean);
  })();

  const renderExpenseCard = (exp) => (
    <div
      key={exp.id}
      role="button"
      tabIndex={0}
      class={`kanban-card ${exp.paid ? 'paid' : ''}`}
      onClick={() => setPaid(exp.id, !exp.paid)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setPaid(exp.id, !exp.paid);
        }
      }}
    >
      <div class="kanban-top">
        <BrandIcon name={exp.name} category={exp.category} icon={exp.icon} size={30} />
        <div class="row" style="gap:2px">
          <button
            type="button"
            class="kanban-mini-btn"
            aria-label={`Ubah nominal ${exp.name}`}
            onClick={(e) => {
              e.stopPropagation();
              openExpenseEditor(exp);
            }}
          >
            <Icon name="edit" size={13} />
          </button>
          {exp.source === 'custom' && (
            <button
              type="button"
              class="kanban-mini-btn"
              aria-label={`Hapus ${exp.name}`}
              onClick={(e) => {
                e.stopPropagation();
                deleteCustomItem(exp.refId);
              }}
            >
              <Icon name="trash" size={13} />
            </button>
          )}
        </div>
      </div>
      <div class="kanban-name">{exp.name}</div>
      <div class="kanban-foot">
        <div class="kanban-amt">
          {exp.loggedSpent > 0 && !exp.paid
            ? formatIDR(exp.remainingBudget, hidden)
            : formatIDR(exp.amount, hidden)}
        </div>
        <div class="kanban-foot-row">
          <div class="kanban-meta">
            {exp.loggedSpent > 0 && !exp.paid
              ? `sisa dr ${formatCompactIDR(exp.amount, hidden)}`
              : `Tgl ${exp.dueDay || 1}`}
          </div>
          {exp.paid && (
            <span class="kanban-done-tag">
              <Icon name="check" size={10} /> Lunas
            </span>
          )}
        </div>
      </div>
    </div>
  );

  const renderExpenseRow = (exp) => {
    const meta = getCategoryMeta(exp.category);
    return (
      <div key={exp.id} class={`list-item ${exp.paid ? 'paid' : ''}`} {...billDrag.bindRow(exp.id)}>
        <button
          type="button"
          class={`check-btn ${exp.paid ? 'checked' : ''}`}
          {...billDrag.bindCheck(exp.id, exp.paid)}
          aria-label="Toggle lunas"
        >
          {exp.paid && <Icon name="check" size={14} />}
        </button>
        <BrandIcon name={exp.name} category={exp.category} icon={exp.icon} size={28} />
        <div
          class="item-body"
          style="cursor:pointer"
          onClick={() => openExpenseEditor(exp)}
        >
          <div class="item-title">{exp.name}</div>
          <div class="item-sub" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span class="cat-dot" style={`background:${meta.color}`} />
            <span>
              {exp.category}
              {exp.actualAmount !== null && exp.actualAmount !== exp.plannedAmount
                ? ` · Rencana ${formatCompactIDR(exp.plannedAmount, hidden)}`
                : ''}
              {exp.loggedSpent > 0
                ? ` · Terpakai ${formatCompactIDR(exp.loggedSpent, hidden)} / ${formatCompactIDR(exp.amount, hidden)}`
                : ''}
            </span>
          </div>
        </div>
        <div class="row">
          <div class="item-right">
            <div class="item-amt">
              {exp.loggedSpent > 0 && !exp.paid
                ? formatIDR(exp.remainingBudget, hidden)
                : formatIDR(exp.amount, hidden)}
            </div>
            {exp.loggedSpent > 0 && !exp.paid && (
              <div class="item-sub">sisa jatah</div>
            )}
          </div>
          {exp.source === 'custom' && (
            <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => deleteCustomItem(exp.refId)}>
              <Icon name="trash" size={14} />
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div class="seg-control">
        <button type="button" class={`seg-btn ${viewMode === 'month' ? 'active' : ''}`} onClick={() => setViewMode('month')}>
          Bulan
        </button>
        <button type="button" class={`seg-btn ${viewMode === 'year' ? 'active' : ''}`} onClick={() => setViewMode('year')}>
          Tahun {year}
        </button>
      </div>

      {viewMode === 'month' && <PayLaterForecast state={state} mode="monthly" />}
      {payLaterEditor && <PayLaterBillEditor state={state} platform={payLaterEditor} ym={ym} onUpdate={onUpdate} notify={notify} onClose={() => setPayLaterEditor(null)} />}
      {viewMode === 'month' ? (
        <>
          <div class="month-bar">
            <button type="button" class="icon-btn" onClick={() => changeMonth(-1)} aria-label="Bulan sebelumnya">
              <Icon name="chev-left" size={18} />
            </button>
            <div class="month-bar-label">{monthLabel(ym, true)}</div>
            <button type="button" class="icon-btn" onClick={() => changeMonth(1)} aria-label="Bulan berikutnya">
              <Icon name="chev-right" size={18} />
            </button>
          </div>

          <div class="stat-strip rows-2">
            <div class="stat-cell accent-sky">
              <div class="stat-label">Pemasukan Diterima</div>
              <div class="stat-val blue">{formatIDR(summary.totalReceivedIncome, hidden)}</div>
              <div class="muted">Rencana {formatCompactIDR(summary.totalIncome, hidden)}</div>
            </div>
            <div class="stat-cell accent-coral">
              <div class="stat-label">Total Pengeluaran</div>
              <div class="stat-val red">{formatIDR(summary.totalExpense, hidden)}</div>
              <div class="muted">{summary.paidCount}/{summary.totalBillsCount} lunas</div>
            </div>
            <div class="stat-cell accent-emerald">
              <div class="stat-label">Sisa Uang Real</div>
              <div class={`stat-val ${summary.currentCashBalance >= 0 ? 'green' : 'red'}`}>
                {formatIDR(summary.currentCashBalance, hidden)}
              </div>
              <div class="muted">Lunas {formatCompactIDR(summary.paidBillsTotal, hidden)}</div>
            </div>
            <div class="stat-cell accent-gold">
              <div class="stat-label">Proyeksi Sisa</div>
              <div class={`stat-val ${summary.projectedRemainder >= 0 ? 'gold' : 'red'}`}>
                {formatIDR(summary.projectedRemainder, hidden)}
              </div>
              <div class="muted">Tabung {formatCompactIDR(summary.savingsAllocation, hidden)}</div>
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Pemasukan</h3>
              <div class="row" style="gap:4px">
                <button type="button" class="link-btn muted-link" onClick={() => setReportOpen(true)}>Laporan</button>
                <button type="button" class="link-btn" onClick={() => setIncomeModal(true)}>+ Tambah</button>
              </div>
            </div>
            <div class="list">
              {summary.incomes.map((inc) => (
                <div key={inc.id} class="list-item" {...incomeDrag.bindRow(inc.id)}>
                  <button
                    type="button"
                    class={`check-btn ${inc.received ? 'checked' : ''}`}
                    {...incomeDrag.bindCheck(inc.id, inc.received)}
                    aria-label="Toggle pemasukan diterima"
                  >
                    {inc.received && <Icon name="check" size={14} />}
                  </button>
                  <div class="item-body" style="cursor:pointer" onClick={() => openIncomeEditor(inc)}>
                    <div class="item-title">{inc.name}</div>
                    <div class="item-sub">
                      {inc.received ? 'Sudah diterima' : 'Belum masuk'} · {inc.note || 'Pemasukan tambahan'}
                    </div>
                  </div>
                  <div class="row">
                    <span class="item-amt" style={`color:${inc.received ? 'var(--green)' : 'var(--text-muted)'}`}>
                      {formatIDR(inc.amount, hidden)}
                    </span>
                    {inc.source === 'extra' && (
                      <button type="button" class="icon-btn" style="width:28px;height:28px" onClick={() => removeExtraIncome(inc.id)}>
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div class="card">
            <div class="section-head">
              <div>
                <h3 class="section-title">Pengeluaran</h3>
                <div class="muted">
                  {summary.paidCount}/{summary.totalBillsCount} lunas ({billProgress}%)
                  {expenseView === 'card' ? ' · tap kartu untuk lunas' : ''}
                </div>
              </div>
              <div class="row" style="gap:2px">
                <button
                  type="button"
                  class="link-btn muted-link"
                  onClick={toggleExpenseView}
                >
                  {expenseView === 'card' ? 'Card' : 'List'}
                </button>
                <button
                  type="button"
                  class={`link-btn ${grouped ? '' : 'muted-link'}`}
                  onClick={() => setGrouped((v) => !v)}
                >
                  {grouped ? 'Grup' : 'Polos'}
                </button>
                <button type="button" class="link-btn" onClick={() => setItemModal(true)}>+ Pos</button>
              </div>
            </div>
            <div class="progress-track" style="margin:0 0 12px">
              <div class="progress-fill" style={`width:${billProgress}%`} />
            </div>

            <div class="row pill-scroll" style="gap:4px;padding-bottom:4px;margin-bottom:8px">
              {filterCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  class={`filter-tab ${catFilter === cat ? 'active' : ''}`}
                  onClick={() => setCatFilter(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            {filteredExpenses.length === 0 ? (
              <div class="muted">Belum ada pos pengeluaran di kategori ini.</div>
            ) : grouped ? (
              <div class="group-stack">
                {groupedExpenses.map((grp) => (
                  <div key={grp.key} class="group-section">
                    <div class="group-head">
                      <div class="group-title">
                        <span class="cat-dot" style={`background:${grp.color}`} />
                        <span>{grp.label}</span>
                        <span class="group-count">{grp.paidCount}/{grp.items.length}</span>
                      </div>
                      <span class="group-total">{formatIDR(grp.total, hidden)}</span>
                    </div>
                    {expenseView === 'card' ? (
                      <div class="kanban-grid">
                        {grp.items.map(renderExpenseCard)}
                      </div>
                    ) : (
                      <div class="list">
                        {grp.items.map(renderExpenseRow)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : expenseView === 'card' ? (
              <div class="kanban-grid">
                {filteredExpenses.map(renderExpenseCard)}
              </div>
            ) : (
              <div class="list">
                {filteredExpenses.map(renderExpenseRow)}
              </div>
            )}
          </div>

          <div class="card">
            <div class="section-head">
              <div>
                <h3 class="section-title">Catatan Harian ({summary.transactions.length})</h3>
                <div class="muted">
                  Di luar rencana: {formatIDR(summary.unplannedTotal, hidden)} · tap status untuk ganti, tap nama untuk edit
                </div>
              </div>
              <button type="button" class="link-btn" onClick={openNewTx}>
                + Catat
              </button>
            </div>
            {summary.unplannedByCategory.length > 0 && (
              <div class="insight-list">
                {summary.unplannedByCategory.map((c) => {
                  const pct = summary.unplannedTotal > 0 ? Math.round((c.amount / summary.unplannedTotal) * 100) : 0;
                  return (
                    <div key={c.category} class="insight-row">
                      <div class="row-between">
                        <span class="insight-cat">{c.category}</span>
                        <span class="insight-val">{formatIDR(c.amount, hidden)} ({pct}%)</span>
                      </div>
                      <div class="timeline-track">
                        <div class="insight-bar-fill" style={`width:${Math.max(4, pct)}%`} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {summary.transactions.length > 0 && (
              <div class="row pill-scroll" style="gap:4px;padding-bottom:4px;margin-bottom:6px">
                {['Semua', 'Dibayar', 'Belum Bayar', 'Dibatalkan'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    class={`filter-tab ${txFilterStatus === st ? 'active' : ''}`}
                    onClick={() => setTxFilterStatus(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>
            )}
            {summary.transactions.length > 0 && txCategories.length > 2 && (
              <div class="row pill-scroll" style="gap:4px;padding-bottom:4px;margin-bottom:8px">
                {txCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    class={`filter-tab ${txFilterCat === cat ? 'active' : ''}`}
                    onClick={() => setTxFilterCat(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
            {summary.transactions.length > 3 && (
              <div style="margin-bottom:10px">
                <input
                  class="input"
                  value={txSearch}
                  onInput={(e) => setTxSearch(e.target.value)}
                  placeholder="Cari catatan harian..."
                />
              </div>
            )}
            {summary.transactions.length === 0 ? (
              <div class="muted">Belum ada pengeluaran tambahan bulan ini. Klik + Catat untuk input pengeluaran di luar rencana.</div>
            ) : filteredTransactions.length === 0 ? (
              <div class="muted">Tidak ada catatan yang cocok dengan filter ini.</div>
            ) : (
              <div class="list">
                {filteredTransactions.map((tx) => {
                  const st = tx.status === 'planned' || tx.status === 'cancelled' ? tx.status : 'paid';
                  const stLabel = st === 'planned' ? 'Belum Bayar' : st === 'cancelled' ? 'Batal' : 'Dibayar';
                  return (
                    <div key={tx.id} class={`list-item ${st === 'cancelled' ? 'tx-cancelled' : ''}`}>
                      <div class="item-body" style="cursor:pointer" onClick={() => openEditTx(tx)}>
                        <div class="item-title">{tx.name}</div>
                        <div class="item-sub">
                          {tx.date} · {tx.category || 'Di Luar Rencana'}
                          {tx.budgetEntryId ? ' (potong pos)' : ''}
                          {tx.note ? ` · ${tx.note}` : ''}
                        </div>
                      </div>
                      <div class="row" style="gap:6px">
                        <button
                          type="button"
                          class={`tx-status-pill ${st}`}
                          onClick={() => cycleTxStatus(tx)}
                          title="Tap untuk ubah status"
                        >
                          {stLabel}
                        </button>
                        <span class="item-amt">{formatIDR(tx.amount, hidden)}</span>
                        <button type="button" class="icon-btn" style="width:26px;height:26px" onClick={() => deleteTransaction(tx.id)} aria-label="Hapus permanen">
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Ringkasan {year}</h3>
              <div class="row" style="gap:4px">
                <button type="button" class="link-btn muted-link" onClick={() => exportYearCsv(state, year)}>CSV</button>
                <button type="button" class="link-btn muted-link" onClick={() => exportYearExcel(state, year)}>Excel</button>
                <button type="button" class="link-btn" onClick={() => setReportOpen(true)}>Laporan</button>
              </div>
            </div>
            <div class="grid-2" style="margin-bottom:12px">
              <div class="stat-card">
                <div class="stat-label">Total Masuk {year}</div>
                <div class="stat-val blue">{formatIDR(yearSummary.totals.totalIncome, hidden)}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Total Keluar {year}</div>
                <div class="stat-val red">{formatIDR(yearSummary.totals.totalExpense, hidden)}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Total Sisa Bersih</div>
                <div class="stat-val green">{formatIDR(yearSummary.totals.totalRemainder, hidden)}</div>
              </div>
              <div class="stat-card">
                <div class="stat-label">Setoran Tabungan</div>
                <div class="stat-val green">{formatIDR(yearSummary.totals.totalSavings, hidden)}</div>
              </div>
            </div>
            <BarChart months={yearSummary.months} hidden={hidden} />
          </div>

          <div class="card">
            <div class="section-head">
              <h3 class="section-title">Tabel 12 Bulan ({year})</h3>
              <span class="muted">Tap bulan untuk buka</span>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Bulan</th>
                    <th>Masuk</th>
                    <th>Keluar</th>
                    <th>Sisa</th>
                    <th>Tabung</th>
                  </tr>
                </thead>
                <tbody>
                  {yearSummary.months.map((m) => (
                    <tr
                      key={m.ym}
                      style="cursor:pointer"
                      onClick={() => {
                        onUpdate((prev) => ({ ...prev, activeMonth: m.ym }));
                        setViewMode('month');
                      }}
                    >
                      <td><strong>{monthShort(m.ym)}</strong></td>
                      <td>{formatCompactIDR(m.totalIncome, hidden)}</td>
                      <td>{formatCompactIDR(m.totalExpense, hidden)}</td>
                      <td style={`color:${m.projectedRemainder >= 0 ? 'var(--green)' : 'var(--red)'}`}>
                        {formatCompactIDR(m.projectedRemainder, hidden)}
                      </td>
                      <td style="color:var(--primary)">{formatCompactIDR(m.savingsAllocation, hidden)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal open={incomeModal} title={`Tambah Pemasukan (${monthLabel(ym)})`} onClose={() => setIncomeModal(false)}>
        <form onSubmit={addExtraIncome}>
          <div class="field">
            <label>Sumber Pemasukan</label>
            <input class="input" value={incName} onInput={(e) => setIncName(e.target.value)} placeholder="Contoh: Bonus / Freelance / Jastip" required />
          </div>
          <div class="field">
            <label>Nominal (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={incAmt} onInput={(e) => setIncAmt(e.target.value)} placeholder="1500000" required />
          </div>
          <div class="field">
            <label>Tanggal Cair (opsional)</label>
            <input class="input" type="date" value={incDate} onInput={(e) => setIncDate(e.target.value)} />
          </div>
          <button type="submit" class="btn primary full">Simpan Pemasukan</button>
        </form>
      </Modal>

      <Modal open={itemModal} title="Tambah Pos Pengeluaran" onClose={() => setItemModal(false)}>
        <form onSubmit={addExpenseItem}>
          <div class="field">
            <label>Nama Pos</label>
            <input class="input" value={itemName} onInput={(e) => setItemName(e.target.value)} placeholder="Contoh: WiFi / UKT / Servis" required />
          </div>
          <div class="field">
            <label>Nominal (Rp)</label>
            <input class="input" type="number" inputMode="numeric" value={itemAmt} onInput={(e) => setItemAmt(e.target.value)} placeholder="230000" required />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Kategori</label>
              <select class="select" value={itemCat} onChange={(e) => setItemCat(e.target.value)}>
                {allCategories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div class="field">
              <label>Tgl Jatuh Tempo</label>
              <input class="input" type="number" min="1" max="31" value={itemDue} onInput={(e) => setItemDue(e.target.value)} />
            </div>
          </div>
          {itemCat !== 'Biaya Hidup' && itemCat !== 'Dana Darurat' && (
            <label class="pl-check-row">
              <input type="checkbox" checked={itemDueConfirmed} onChange={(e) => setItemDueConfirmed(e.target.checked)} />
              Tanggal jatuh tempo sudah pasti
            </label>
          )}
          <div class="field">
            <label>Berlaku Untuk</label>
            <select class="select" value={itemType} onChange={(e) => setItemType(e.target.value)}>
              <option value="month_only">Bulan {monthLabel(ym)} saja</option>
              <option value="recurring">Rutin tiap bulan mulai {monthLabel(ym)}</option>
            </select>
          </div>
          <IconPicker value={itemIcon} onChange={setItemIcon} name={itemName} category={itemCat} />
          <button type="submit" class="btn primary full">Tambah Pos</button>
        </form>
      </Modal>

      <Modal open={txModal} title={editingTxId ? 'Edit Catatan Pengeluaran' : `Catat Pengeluaran Lainnya (${monthLabel(ym)})`} onClose={() => setTxModal(false)}>
        <form onSubmit={addUnplannedTx}>
          <div class="field">
            <label>Keterangan Pengeluaran</label>
            <input class="input" value={txName} onInput={(e) => setTxName(e.target.value)} placeholder="Contoh: Tambal ban / Nongkrong / Beli kabel" required />
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Nominal (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={txAmt} onInput={(e) => setTxAmt(e.target.value)} placeholder="50000" required />
            </div>
            <div class="field">
              <label>Tanggal</label>
              <input class="input" type="date" value={txDate} onInput={(e) => setTxDate(e.target.value)} />
            </div>
          </div>
          <div class="field" style="margin-top:-4px">
            <div class="chip-row">
              {quickAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  class="chip-btn"
                  onClick={() => setTxAmt(String((Number(txAmt) || 0) + amt))}
                >
                  +{formatCompactIDR(amt).replace('Rp', '')}
                </button>
              ))}
              {Number(txAmt) > 0 && (
                <button type="button" class="chip-btn" onClick={() => setTxAmt('')}>Reset</button>
              )}
            </div>
            {Number(txAmt) > 0 && (
              <div class="amount-preview">Total: {formatIDR(Number(txAmt))}</div>
            )}
          </div>
          <div class="field">
            <label>Kategori</label>
            <select class="select" value={txCat} onChange={(e) => setTxCat(e.target.value)}>
              {extraCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
              <option value="__new__">+ Buat kategori baru...</option>
            </select>
          </div>
          {txCat === '__new__' && (
            <div class="field">
              <label>Nama Kategori Baru</label>
              <input class="input" value={txNewCat} onInput={(e) => setTxNewCat(e.target.value)} placeholder="Contoh: Hobi / Kampus / Motor" required />
            </div>
          )}
          <div class="field">
            <label>Sifat Pengeluaran</label>
            <select class="select" value={txBudgetEntry} onChange={(e) => setTxBudgetEntry(e.target.value)}>
              <option value="">Di luar rencana (kurangi sisa akhir bulan)</option>
              {summary.expenses.map((exp) => (
                <option key={exp.id} value={exp.id}>Potong pos: {exp.name}</option>
              ))}
            </select>
          </div>
          <div class="field">
            <label>Status Catatan</label>
            <div class="tx-status-group" role="radiogroup" aria-label="Status catatan">
              {[
                { id: 'paid', label: 'Sudah Dibayar' },
                { id: 'planned', label: 'Belum Dibayar' },
                { id: 'cancelled', label: 'Dibatalkan' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={txStatus === opt.id}
                  class={`tx-status-opt ${opt.id} ${txStatus === opt.id ? 'active' : ''}`}
                  onClick={() => setTxStatus(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div class="field">
            <label>Catatan (opsional)</label>
            <input class="input" value={txNote} onInput={(e) => setTxNote(e.target.value)} placeholder="GoPay / Cash" />
          </div>
          <button type="submit" class="btn primary full">Simpan Pengeluaran</button>
        </form>
      </Modal>

      <Modal open={Boolean(editActual)} title={editActual?.source === 'custom' ? 'Edit Pos Pengeluaran' : 'Edit Pengeluaran'} onClose={() => setEditActual(null)}>
        {editActual && (
          <>
            {editActual.source === 'recurring' && (
              <div class="seg-control" style="margin-bottom:14px">
                <button
                  type="button"
                  class={`seg-btn ${editScope === 'month' ? 'active' : ''}`}
                  onClick={() => setEditScope('month')}
                >
                  Bulan ini saja
                </button>
                <button
                  type="button"
                  class={`seg-btn ${editScope === 'rule' ? 'active' : ''}`}
                  onClick={() => setEditScope('rule')}
                >
                  Aturan rutin
                </button>
              </div>
            )}

            {editScope === 'month' && editActual.source !== 'custom' ? (
              <form onSubmit={saveActualAmount}>
                <div class="muted" style="margin-bottom:10px">
                  {editActual.name} · Rencana awal: {formatIDR(editActual.plannedAmount, hidden)}
                </div>
                <div class="field">
                  <label>Nominal Aktual Bulan {monthLabel(ym)} (Rp)</label>
                  <input class="input" type="number" inputMode="numeric" value={actualVal} onInput={(e) => setActualVal(e.target.value)} />
                </div>
                {editActual.source === 'debt' && (
                  <div class="muted" style="margin-bottom:10px">
                    Untuk mengubah tenor atau cicilan permanen, edit dari tab Tagihan.
                  </div>
                )}
                <div class="row">
                  <button type="button" class="btn full" onClick={() => setActualVal('')}>
                    Reset Rencana
                  </button>
                  <button type="submit" class="btn primary full">Simpan</button>
                </div>
              </form>
            ) : (
              <form onSubmit={saveRuleEdit}>
                <div class="field">
                  <label>Nama Pos</label>
                  <input class="input" value={editName} onInput={(e) => setEditName(e.target.value)} required />
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label>{editMode === 'per_day' ? 'Tarif / Hari (Rp)' : 'Nominal (Rp)'}</label>
                    <input class="input" type="number" inputMode="numeric" value={editAmt} onInput={(e) => setEditAmt(e.target.value)} required />
                  </div>
                  <div class="field">
                    <label>Tgl Jatuh Tempo</label>
                    <input class="input" type="number" min="1" max="31" value={editDue} onInput={(e) => setEditDue(e.target.value)} />
                  </div>
                </div>
                {editCat !== 'Biaya Hidup' && editCat !== 'Dana Darurat' && (
                  <label class="pl-check-row">
                    <input type="checkbox" checked={editDueConfirmed} onChange={(e) => setEditDueConfirmed(e.target.checked)} />
                    Tanggal jatuh tempo sudah pasti
                  </label>
                )}
                <div class="field">
                  <label>Kategori</label>
                  <select class="select" value={editCat} onChange={(e) => setEditCat(e.target.value)}>
                    {allCategories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                {editActual.source === 'recurring' && (
                  <div class="grid-2">
                    <div class="field">
                      <label>Mulai (YYYY-MM)</label>
                      <input class="input" value={editStart} onInput={(e) => setEditStart(e.target.value)} placeholder="2027-01" />
                    </div>
                    <div class="field">
                      <label>Berakhir (opsional)</label>
                      <input class="input" value={editEnd} onInput={(e) => setEditEnd(e.target.value)} placeholder="Kosong = terus" />
                    </div>
                  </div>
                )}
                <IconPicker value={editIcon} onChange={setEditIcon} name={editName} category={editCat} />
                <div class="row">
                  {editActual.source === 'recurring' && (
                    <button type="button" class="btn danger full" onClick={deleteRecurringRule}>
                      Hapus Rutin
                    </button>
                  )}
                  <button type="submit" class="btn primary full">Simpan Perubahan</button>
                </div>
              </form>
            )}
          </>
        )}
      </Modal>

      <Modal open={Boolean(editIncome)} title={editIncome?.source === 'salary' ? `Override Gaji (${monthLabel(ym)})` : 'Edit Pemasukan Tambahan'} onClose={() => setEditIncome(null)}>
        {editIncome && (
          <form onSubmit={saveIncomeEdit}>
            {editIncome.source === 'extra' && (
              <div class="field">
                <label>Sumber Pemasukan</label>
                <input class="input" value={editIncName} onInput={(e) => setEditIncName(e.target.value)} required />
              </div>
            )}
            <div class="field">
              <label>Nominal (Rp)</label>
              <input class="input" type="number" inputMode="numeric" value={editIncAmt} onInput={(e) => setEditIncAmt(e.target.value)} required={editIncome.source === 'extra'} />
            </div>
            {editIncome.source === 'extra' && (
              <div class="field">
                <label>Tanggal Cair (opsional)</label>
                <input class="input" type="date" value={editIncDate} onInput={(e) => setEditIncDate(e.target.value)} />
              </div>
            )}
            {editIncome.source === 'salary' && (
              <div class="muted" style="margin-bottom:10px">
                Hanya berlaku untuk bulan {monthLabel(ym)}. Kosongkan lalu Simpan untuk kembali ke gaji standar.
              </div>
            )}
            <div class="row">
              {editIncome.source === 'salary' && (
                <button type="button" class="btn full" onClick={() => setEditIncAmt('')}>
                  Reset Standar
                </button>
              )}
              <button type="submit" class="btn primary full">Simpan</button>
            </div>
          </form>
        )}
      </Modal>
      <ReportModal
        open={reportOpen}
        state={state}
        initialScope={viewMode}
        onClose={() => setReportOpen(false)}
        notify={notify}
      />
    </>
  );
}
