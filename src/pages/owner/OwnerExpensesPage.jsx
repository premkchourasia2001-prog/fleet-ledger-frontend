import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Receipt,
  IndianRupee,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wallet,
  Route,
  XCircle,
} from 'lucide-react';
import { apiRequest, ownerApi } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';
import ExpenseTimelineTable from '../../components/owner/ExpenseTimelineTable';
import ReceiptModal from '../../components/owner/ReceiptModal';

const formatInr = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
};

function asArray(val) {
  if (Array.isArray(val)) return val;
  if (val && Array.isArray(val.content)) return val.content;
  if (val && Array.isArray(val.items)) return val.items;
  if (val && Array.isArray(val.data)) return val.data;
  if (val && Array.isArray(val.expenses)) return val.expenses;
  return [];
}

function getExpenseAmount(e) {
  const raw = e?.amountInr ?? e?.amount ?? e?.ocrAmountSnapshot ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function getExpenseStatus(e) {
  return String(e?.verificationStatus || e?.status || 'PENDING').toUpperCase();
}

function normalizeReceiptItem(item) {
  if (!item || typeof item !== 'object') return null;
  const receiptUrl =
    item.receiptImageUrl ||
    item.receiptUrl ||
    item.ocrReceiptUrl ||
    item.documentUrl ||
    item.attachmentUrl ||
    item.imageUrl ||
    item.raw?.receiptImageUrl ||
    item.raw?.receiptUrl ||
    item.raw?.imageUrl ||
    '';

  return {
    ...item,
    id: item.expenseId ?? item.id,
    receiptImageUrl: receiptUrl,
    receiptUrl,
    ocrText: item.ocrText || item.ocrRawText || item.raw?.ocrRawText || '',
    ocrAmount: item.ocrAmountSnapshot ?? item.amountInr ?? item.amount ?? null,
  };
}

function useSafeTheme() {
  const [localNight] = useState(() => {
    try {
      return localStorage.getItem('fleet_ledger_theme') !== 'day';
    } catch {
      return true;
    }
  });

  const ctx = useTheme();
  if (ctx) return ctx;

  return { isNight: localNight };
}

export default function OwnerExpensesPage() {
  const { showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [pendingExpenses, setPendingExpenses] = useState([]);
  const [reviewCache, setReviewCache] = useState(() => new Map());
  const [tripExpenses, setTripExpenses] = useState([]);
  const [allTripExpensesById, setAllTripExpensesById] = useState(() => new Map());
  const [selectedTripId, setSelectedTripId] = useState('ALL');

  const [drivers, setDrivers] = useState([]);
  const [trips, setTrips] = useState([]);
  const [selectedTripTimeline, setSelectedTripTimeline] = useState([]);

  const [activeTab, setActiveTab] = useState('EXPENSES'); // 'EXPENSES' | 'ADVANCES'
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [activeReceipt, setActiveReceipt] = useState(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const loadTripScopedData = useCallback(async (tripId) => {
    if (!tripId || tripId === 'ALL') {
      setTripExpenses([]);
      setSelectedTripTimeline([]);
      return;
    }
    const [tlRes, expRes, detailRes] = await Promise.all([
      typeof ownerApi.getTripTimeline === 'function'
        ? ownerApi.getTripTimeline(tripId).catch(() => [])
        : Promise.resolve([]),
      ownerApi.getTripExpenses?.(tripId).catch(() => null) ?? Promise.resolve(null),
      ownerApi.getTripDetail(tripId).catch(() => null),
    ]);
    setSelectedTripTimeline(asArray(tlRes));
    const list =
      asArray(expRes).length > 0 ? asArray(expRes) : asArray(detailRes?.expenses);
    setTripExpenses(list);
    setAllTripExpensesById((prev) => {
      const next = new Map(prev);
      next.set(String(tripId), list);
      return next;
    });
  }, []);

  const loadAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const [pendingRes, allExpRes, drvRes, tripRes] = await Promise.all([
          ownerApi.listExpenses().catch(() => []),
          apiRequest('/api/owner/expenses').catch(() => null),
          ownerApi.listDrivers().catch(() => []),
          ownerApi.listTrips().catch(() => []),
        ]);

        const nextPending = asArray(pendingRes);
        const nextAll = allExpRes ? asArray(allExpRes) : [];
        const nextDrivers = asArray(drvRes);
        const nextTrips = asArray(tripRes);

        setPendingExpenses(nextPending);
        setDrivers(nextDrivers);
        setTrips(nextTrips);
        setLastUpdated(new Date());

        setReviewCache((prev) => {
          const next = new Map(prev);
          for (const item of [...nextAll, ...nextPending]) {
            const id = item?.expenseId ?? item?.id;
            const st = getExpenseStatus(item);
            if (id != null && (st === 'APPROVED' || st === 'REJECTED')) {
              next.set(String(id), { ...item, status: st, verificationStatus: st });
            }
          }
          return next;
        });

        const advanceTrips = nextTrips.filter((t) => (Number(t.advanceGiven ?? 0) || 0) > 0);
        if (advanceTrips.length > 0 && typeof ownerApi.getTripExpenses === 'function') {
          const entries = await Promise.all(
            advanceTrips.map(async (t) => {
              const list = await ownerApi.getTripExpenses(t.id).catch(() => []);
              return [String(t.id), asArray(list)];
            })
          );
          setAllTripExpensesById(new Map(entries));
        }

        const defaultTripId =
          selectedTripId !== 'ALL'
            ? selectedTripId
            : nextTrips.find((t) => String(t.status || '').toUpperCase().includes('LIVE'))?.id ??
              'ALL';

        if (defaultTripId !== 'ALL') {
          setSelectedTripId(String(defaultTripId));
          await loadTripScopedData(defaultTripId);
        }
      } catch (err) {
        notify(err?.message || 'Failed to load expenses and advances', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify, selectedTripId, loadTripScopedData]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleTripSelect = async (val) => {
    setSelectedTripId(val);
    await loadTripScopedData(val);
  };

  const driverMap = useMemo(() => {
    const map = new Map();
    for (const d of drivers) {
      map.set(String(d.id), d);
    }
    return map;
  }, [drivers]);

  const combinedExpenses = useMemo(() => {
    const baseList = selectedTripId !== 'ALL' ? tripExpenses : pendingExpenses;
    const map = new Map();

    for (const item of baseList) {
      const id = String(item?.expenseId ?? item?.id ?? Math.random());
      map.set(id, item);
    }

    for (const [id, item] of reviewCache.entries()) {
      if (selectedTripId === 'ALL' || String(item?.tripId ?? '') === String(selectedTripId)) {
        const st = getExpenseStatus(item);
        if (!map.has(id)) {
          map.set(id, item);
        } else {
          map.set(id, { ...map.get(id), status: st, verificationStatus: st });
        }
      }
    }

    return Array.from(map.values());
  }, [selectedTripId, tripExpenses, pendingExpenses, reviewCache]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedExpenses.filter((e) => {
      const status = getExpenseStatus(e);
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      if (!q) return true;
      const driver = driverMap.get(String(e.driverId ?? ''));
      return [
        e.category,
        e.type,
        e.notes,
        e.description,
        e.driverName,
        driver?.name,
        e.vehicleNumber,
        e.tripId,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [combinedExpenses, search, statusFilter, driverMap]);

  const advanceRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips
      .filter((t) => (Number(t.advanceGiven ?? 0) || 0) > 0)
      .map((t) => {
        const driver = driverMap.get(String(t.driverId ?? ''));
        const advance = Number(t.advanceGiven ?? 0) || 0;
        const scopedList = allTripExpensesById.get(String(t.id)) || [];
        const tripExpTotal = scopedList.reduce((sum, e) => sum + getExpenseAmount(e), 0);
        const balance = Math.max(0, tripExpTotal - advance);
        return {
          id: `adv-${t.id}`,
          tripId: t.id,
          driverName: t.driverName || driver?.name || `Driver #${t.driverId ?? '—'}`,
          driverPhone: driver?.phone || '',
          note: `Trip #${t.id} (${t.origin || 'Origin'} → ${t.destination || 'Destination'})`,
          advance,
          tripExpTotal,
          balance,
          status: t.status || 'SCHEDULED',
        };
      })
      .filter((row) => {
        if (statusFilter === 'OVER_ADVANCE' && row.balance <= 0) return false;
        if (statusFilter === 'COVERED' && row.balance > 0) return false;
        if (!q) return true;
        return [row.driverName, row.driverPhone, row.note].some((v) =>
          String(v || '').toLowerCase().includes(q)
        );
      });
  }, [trips, allTripExpensesById, driverMap, search, statusFilter]);

  const stats = useMemo(() => {
    const allItems = Array.from(
      new Map(
        [...pendingExpenses, ...Array.from(reviewCache.values())].map((e) => [
          String(e?.expenseId ?? e?.id ?? Math.random()),
          e,
        ])
      ).values()
    );
    const totalExpenseInr = allItems.reduce((sum, e) => sum + getExpenseAmount(e), 0);
    const pendingExpenseCount = allItems.filter(
      (e) => getExpenseStatus(e) === 'PENDING'
    ).length;
    const approvedExpenseInr = allItems
      .filter((e) => getExpenseStatus(e) === 'APPROVED')
      .reduce((sum, e) => sum + getExpenseAmount(e), 0);
    const totalAdvancesInr = trips.reduce(
      (sum, t) => sum + (Number(t.advanceGiven ?? 0) || 0),
      0
    );

    return {
      totalExpenseInr,
      pendingExpenseCount,
      approvedExpenseInr,
      totalAdvancesInr,
    };
  }, [pendingExpenses, reviewCache, trips]);

  const handleReviewExpense = async (expenseId, payload = { decision: 'APPROVE' }) => {
    if (!expenseId) return;
    const isReject = String(payload?.decision || '').toUpperCase() === 'REJECT';
    const nextStatus = isReject ? 'REJECTED' : 'APPROVED';

    setBusyId(`exp-${expenseId}`);
    try {
      await ownerApi.reviewExpense(expenseId, {
        decision: isReject ? 'REJECT' : 'APPROVE',
        status: nextStatus,
        adjustedAmount: payload?.adjustedAmount ?? null,
        reason: payload?.reason ?? (isReject ? 'Rejected by owner' : null),
      });

      const target =
        combinedExpenses.find((e) => String(e?.expenseId ?? e?.id) === String(expenseId)) ||
        activeReceipt || { id: expenseId };

      setReviewCache((prev) => {
        const next = new Map(prev);
        next.set(String(expenseId), {
          ...target,
          id: expenseId,
          status: nextStatus,
          verificationStatus: nextStatus,
        });
        return next;
      });
      setPendingExpenses((prev) =>
        prev.map((e) =>
          String(e?.expenseId ?? e?.id) === String(expenseId)
            ? { ...e, status: nextStatus, verificationStatus: nextStatus }
            : e
        )
      );
      setActiveReceipt(null);
      notify(isReject ? 'Expense rejected' : 'Expense approved', isReject ? 'info' : 'success');
      if (selectedTripId !== 'ALL') await loadTripScopedData(selectedTripId);
    } catch (err) {
      notify(err?.message || 'Failed to update expense review', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleFlagEvent = async (eventId, payload = { flagged: true }) => {
    const matchingExpense = combinedExpenses.find(
      (e) => String(e?.id ?? e?.expenseId) === String(eventId)
    );
    const liveTrip = trips.find((t) => String(t.status || '').toUpperCase().includes('LIVE'));
    const targetTripId =
      payload?.tripId ??
      matchingExpense?.tripId ??
      (selectedTripId !== 'ALL' ? selectedTripId : null) ??
      liveTrip?.id ??
      trips[0]?.id;

    if (!targetTripId) {
      notify('No trip ID found to flag this entry.', 'error');
      return;
    }

    if (typeof ownerApi.flagTripEvent !== 'function') {
      notify('Trip event flagging endpoint is not configured.', 'info');
      return;
    }

    setBusyId(`evt-${eventId}`);
    try {
      await ownerApi.flagTripEvent(targetTripId, eventId, {
        flagged: payload?.flagged ?? true,
        reason: payload?.reason || 'Flagged for anomaly review',
      });
      notify(payload?.flagged === false ? 'Flag cleared' : 'Event flagged for audit', 'info');
      await loadTripScopedData(targetTripId);
    } catch (err) {
      notify(err?.message || 'Failed to flag event', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/80 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.85)] text-slate-100'
    : 'relative rounded-3xl bg-white/95 backdrop-blur-2xl border border-slate-200/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] text-slate-900';

  const inputSurface = isNight
    ? 'w-full rounded-xl bg-slate-950/60 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition'
    : 'w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35 transition';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="relative space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Reimbursements &amp; Trip Ledger
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">
              Expenses &amp; Driver Advances
            </h1>
            <p className="text-sm text-blue-100/85 mt-1">
              Audit OCR receipts, approve or reject fuel/toll claims, and track pre-trip advances.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {lastUpdated && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-100/90 bg-white/10 border border-white/15 backdrop-blur-md px-3.5 py-2 rounded-xl">
                <Clock className="h-3.5 w-3.5" />
                {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2 text-xs font-bold shadow-lg transition disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-cyan-400/20 blur-3xl" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Expenses',
            value: formatInr(stats.totalExpenseInr),
            sub: `${Math.max(pendingExpenses.length, reviewCache.size)} tracked claims`,
            icon: Receipt,
            tone: isNight ? 'bg-blue-500/15 text-cyan-300' : 'bg-blue-50 text-blue-600',
          },
          {
            label: 'Pending Approval',
            value: stats.pendingExpenseCount,
            sub: 'Needs owner review',
            icon: AlertTriangle,
            tone: isNight ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600',
          },
          {
            label: 'Approved Reimbursements',
            value: formatInr(stats.approvedExpenseInr),
            sub: 'Cleared trip expenses',
            icon: CheckCircle2,
            tone: isNight ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-600',
          },
          {
            label: 'Trip Advances Given',
            value: formatInr(stats.totalAdvancesInr),
            sub: `${trips.filter((t) => (Number(t.advanceGiven ?? 0) || 0) > 0).length} trips with advance`,
            icon: IndianRupee,
            tone: isNight ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-600',
          },
        ].map(({ label, value, sub, icon: Icon, tone }) => (
          <div key={label} className={`${cardSurface} p-5 flex items-start justify-between`}>
            <div>
              <p className={`text-xs font-semibold uppercase tracking-wide ${mutedText}`}>
                {label}
              </p>
              <p className="text-2xl lg:text-3xl font-extrabold mt-2">{value}</p>
              <p className={`text-xs mt-1 ${mutedText}`}>{sub}</p>
            </div>
            <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${tone}`}>
              <Icon className="h-5 w-5" />
            </div>
          </div>
        ))}
      </div>

      <div className={`${cardSurface} p-4 sm:p-5 space-y-4`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex rounded-xl p-1 text-xs font-bold border ${
                isNight ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveTab('EXPENSES');
                  setStatusFilter('ALL');
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
                  activeTab === 'EXPENSES'
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                    : mutedText
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                Expenses ({filteredExpenses.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('ADVANCES');
                  setStatusFilter('ALL');
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg transition ${
                  activeTab === 'ADVANCES'
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                    : mutedText
                }`}
              >
                <Wallet className="h-3.5 w-3.5" />
                Trip Advances ({advanceRows.length})
              </button>
            </div>

            {activeTab === 'EXPENSES' && (
              <div className="inline-flex items-center gap-1.5">
                <Route className={`h-3.5 w-3.5 ${mutedText}`} />
                <select
                  value={selectedTripId}
                  onChange={(e) => handleTripSelect(e.target.value)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                    isNight
                      ? 'bg-slate-950/60 border-white/15 text-white'
                      : 'bg-white border-slate-300 text-slate-800'
                  }`}
                >
                  <option value="ALL">All Trips</option>
                  {trips.map((t) => (
                    <option key={t.id} value={String(t.id)}>
                      Trip #{t.id} · {t.origin || 'Origin'} → {t.destination || 'Dest'}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:flex-initial min-w-[210px]">
              <Search className={`h-4 w-4 absolute left-3 top-3 ${mutedText}`} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === 'EXPENSES'
                    ? 'Search category, driver, truck, trip...'
                    : 'Search driver or trip...'
                }
                className={`${inputSurface} pl-9`}
              />
            </div>

            <div
              className={`inline-flex rounded-xl p-1 text-xs font-semibold border ${
                isNight ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {activeTab === 'EXPENSES'
                ? [
                    { id: 'ALL', label: 'All' },
                    { id: 'PENDING', label: 'Pending' },
                    { id: 'APPROVED', label: 'Approved' },
                    { id: 'REJECTED', label: 'Rejected' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg transition ${
                        statusFilter === f.id
                          ? isNight
                            ? 'bg-white/15 text-white'
                            : 'bg-white text-slate-900 shadow-sm'
                          : mutedText
                      }`}
                    >
                      {f.label}
                    </button>
                  ))
                : [
                    { id: 'ALL', label: 'All' },
                    { id: 'OVER_ADVANCE', label: 'Over Advance' },
                    { id: 'COVERED', label: 'Covered' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg transition ${
                        statusFilter === f.id
                          ? isNight
                            ? 'bg-white/15 text-white'
                            : 'bg-white text-slate-900 shadow-sm'
                          : mutedText
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
            </div>
          </div>
        </div>

        {activeTab === 'EXPENSES' ? (
          <ExpenseTimelineTable
            expenses={filteredExpenses}
            timeline={selectedTripTimeline}
            tripId={selectedTripId !== 'ALL' ? selectedTripId : null}
            isNight={isNight}
            busyId={busyId}
            onApproveExpense={(id, payload) =>
              handleReviewExpense(id, { ...payload, decision: 'APPROVE' })
            }
            onRejectExpense={(id, payload) =>
              handleReviewExpense(id, { ...payload, decision: 'REJECT' })
            }
            onFlagEvent={handleFlagEvent}
            onMutated={() => loadAll(true)}
            onViewReceipt={(item) => setActiveReceipt(normalizeReceiptItem(item))}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead
                className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText} ${
                  isNight ? 'bg-white/[0.04]' : 'bg-slate-50'
                }`}
              >
                <tr>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3">Trip</th>
                  <th className="px-4 py-3 text-right">Advance Given</th>
                  <th className="px-4 py-3 text-right">Trip Expenses</th>
                  <th className="px-4 py-3 text-right">Net Due</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-200/80'}`}>
                {advanceRows.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition ${
                      isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-bold">{row.driverName}</p>
                      {row.driverPhone && (
                        <p className={`text-[11px] ${mutedText}`}>{row.driverPhone}</p>
                      )}
                    </td>
                    <td className={`px-4 py-3.5 text-xs ${mutedText}`}>{row.note}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs">
                      {formatInr(row.advance)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs">
                      {formatInr(row.tripExpTotal)}
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right font-bold ${
                        row.balance > 0
                          ? isNight
                            ? 'text-amber-300'
                            : 'text-amber-700'
                          : isNight
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                      }`}
                    >
                      {formatInr(row.balance)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
                          row.balance > 0
                            ? isNight
                              ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                            : isNight
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {row.balance > 0 ? (
                          <XCircle className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {row.balance > 0 ? 'OVER ADVANCE' : 'COVERED'}
                      </span>
                    </td>
                  </tr>
                ))}
                {!loading && advanceRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className={`px-4 py-10 text-center text-sm ${mutedText}`}>
                      No trip advances recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          expense={activeReceipt}
          isNight={isNight}
          onClose={() => setActiveReceipt(null)}
          onApprove={
            activeReceipt.id
              ? () => handleReviewExpense(activeReceipt.id, { decision: 'APPROVE' })
              : undefined
          }
        />
      )}
    </div>
  );
}