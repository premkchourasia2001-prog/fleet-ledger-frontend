import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileBarChart2,
  RefreshCw,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Receipt,
  TrendingUp,
  Route,
  Clock,
  Wallet,
} from 'lucide-react';
import { apiRequest, ownerApi } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';
import * as ownerPdfUtils from '../../utils/ownerPdfSummary';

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
  if (val && typeof val === 'object') {
    for (const key of [
      'content',
      'items',
      'data',
      'trips',
      'liveTrips',
      'expenses',
      'pendingExpenses',
      'vehicles',
      'drivers',
    ]) {
      if (Array.isArray(val[key])) return val[key];
    }
  }
  return [];
}

function getTripRevenue(trip) {
  return Number(trip?.fareInr ?? trip?.freightAmount ?? trip?.amount ?? 0) || 0;
}

function getExpenseAmount(exp) {
  return Number(exp?.amountInr ?? exp?.amount ?? exp?.ocrAmountSnapshot ?? 0) || 0;
}

function getAdvanceAmount(trip) {
  return Number(trip?.advanceGiven ?? trip?.advanceInr ?? 0) || 0;
}

function getExpenseDriverId(exp) {
  return exp?.driverId ?? exp?.driver?.id ?? null;
}

function getTripDriverId(trip) {
  return trip?.driverId ?? trip?.driver?.id ?? null;
}

function useSafeTheme() {
  const [localNight] = useState(() => {
    try {
      return localStorage.getItem('fleet_ledger_theme') !== 'day';
    } catch {
      return true;
    }
  });

  const ctx = useTheme?.();
  return ctx || { isNight: localNight };
}

export default function OwnerReportsPage() {
  const { user, showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [range, setRange] = useState('30d');
  const [reportSummary, setReportSummary] = useState(null);
  const [dashboard, setDashboard] = useState({});
  const [trips, setTrips] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const requestSeqRef = useRef(0);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const loadReports = useCallback(
    async (isManual = false) => {
      const seq = ++requestSeqRef.current;
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const summaryFetcher =
          typeof ownerApi.getReportSummary === 'function'
            ? ownerApi.getReportSummary({ range }).catch(() => null)
            : Promise.resolve(null);

        const [summaryRes, dashRes, tripRes, pendingExpRes, allExpRes, drvRes, vehRes] =
          await Promise.all([
            summaryFetcher,
            ownerApi.getDashboard().catch(() => ({})),
            ownerApi.listTrips().catch(() => []),
            ownerApi.listExpenses().catch(() => []),
            apiRequest('/api/owner/expenses').catch(() => null),
            ownerApi.listDrivers().catch(() => []),
            ownerApi.listVehicles().catch(() => []),
          ]);

        if (seq !== requestSeqRef.current) return;

        const dashObj = dashRes && typeof dashRes === 'object' ? dashRes : {};
        const nextTrips =
          asArray(tripRes).length > 0 ? asArray(tripRes) : asArray(dashObj.liveTrips);
        const nextDrivers =
          asArray(drvRes).length > 0 ? asArray(drvRes) : asArray(dashObj.drivers);
        const nextVehicles =
          asArray(vehRes).length > 0 ? asArray(vehRes) : asArray(dashObj.vehicles);

        const expenseMap = new Map();
        const addExpense = (e, fallbackTripId = null) => {
          if (!e || typeof e !== 'object') return;
          const tripId = e.tripId ?? fallbackTripId;
          const key = String(e.expenseId ?? e.id ?? `${tripId ?? 'x'}-${Math.random()}`);
          expenseMap.set(key, { ...e, tripId });
        };

        asArray(dashObj.expenses).forEach((e) => addExpense(e));
        asArray(pendingExpRes).forEach((e) => addExpense(e));
        asArray(allExpRes).forEach((e) => addExpense(e));

        if (nextTrips.length > 0 && typeof ownerApi.getTripExpenses === 'function') {
          const perTripLists = await Promise.all(
            nextTrips.slice(0, 25).map((t) =>
              ownerApi
                .getTripExpenses(t.id)
                .then((res) => ({ tripId: t.id, list: asArray(res) }))
                .catch(() => ({ tripId: t.id, list: [] }))
            )
          );
          if (seq !== requestSeqRef.current) return;
          perTripLists.forEach(({ tripId, list }) => {
            list.forEach((e) => addExpense(e, tripId));
          });
        }

        setReportSummary(summaryRes && typeof summaryRes === 'object' ? summaryRes : null);
        setDashboard(dashObj);
        setTrips(nextTrips);
        setExpenses(Array.from(expenseMap.values()));
        setDrivers(nextDrivers);
        setVehicles(nextVehicles);
        setLastUpdated(new Date());
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        notify(err?.message || 'Failed to load reports', 'error');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [range, notify]
  );

  useEffect(() => {
    loadReports(false);
  }, [loadReports]);

  useEffect(() => {
    if (typeof ownerApi.streamRealtime !== 'function') return undefined;
    const controller = new AbortController();
    ownerApi
      .streamRealtime({
        signal: controller.signal,
        onEvent: (evt) => {
          const name = String(evt?.event || '');
          if (
            name.includes('trip') ||
            name.includes('expense') ||
            name.includes('dashboard') ||
            name.includes('vehicle')
          ) {
            loadReports(true);
          }
        },
        onError: () => {},
      })
      .catch(() => {});
    return () => controller.abort();
  }, [loadReports]);

  const rangedTrips = useMemo(() => {
    if (range === 'all') return trips;
    const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const filtered = trips.filter((t) => {
      const raw = t?.createdAt || t?.startedAt || t?.updatedAt;
      if (!raw) return true;
      const ms = new Date(raw).getTime();
      return !Number.isFinite(ms) || ms >= cutoff;
    });
    return filtered.length > 0 || trips.length === 0 ? filtered : trips;
  }, [trips, range]);

  const rangedTripIds = useMemo(
    () => new Set(rangedTrips.map((t) => String(t.id ?? ''))),
    [rangedTrips]
  );

  const rangedExpenses = useMemo(() => {
    if (range === 'all') return expenses;
    const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const filtered = expenses.filter((e) => {
      if (e?.tripId != null && rangedTripIds.has(String(e.tripId))) return true;
      const raw = e?.createdAt || e?.recordedAt || e?.timestamp;
      if (!raw) return true;
      const ms = new Date(raw).getTime();
      return !Number.isFinite(ms) || ms >= cutoff;
    });
    return filtered.length > 0 || expenses.length === 0 ? filtered : expenses;
  }, [expenses, rangedTripIds, range]);

  const metrics = useMemo(() => {
    const computedRevenue = rangedTrips.reduce((sum, t) => sum + getTripRevenue(t), 0);
    const computedExpenses = rangedExpenses.reduce((sum, e) => sum + getExpenseAmount(e), 0);
    const computedAdvances = rangedTrips.reduce((sum, t) => sum + getAdvanceAmount(t), 0);

    const totalRevenue =
      reportSummary?.totalRevenueInr != null
        ? Number(reportSummary.totalRevenueInr) || 0
        : computedRevenue > 0
        ? computedRevenue
        : Number(
            dashboard.totalRevenueInr ??
              dashboard.revenueInr ??
              dashboard.totalRevenue ??
              0
          ) || 0;

    const totalExpenses =
      reportSummary?.totalExpensesInr != null
        ? Number(reportSummary.totalExpensesInr) || 0
        : computedExpenses > 0
        ? computedExpenses
        : Number(
            dashboard.totalExpensesInr ??
              dashboard.expensesInr ??
              dashboard.totalExpenses ??
              0
          ) || 0;

    const totalAdvances =
      reportSummary?.totalAdvancesInr != null
        ? Number(reportSummary.totalAdvancesInr) || 0
        : computedAdvances;

    const netMargin =
      reportSummary?.netMarginInr != null
        ? Number(reportSummary.netMarginInr) || 0
        : totalRevenue - totalExpenses;

    const totalTrips =
      reportSummary?.totalTrips != null
        ? Number(reportSummary.totalTrips) || 0
        : rangedTrips.length > 0
        ? rangedTrips.length
        : Number(dashboard.totalTrips ?? 0) || 0;

    return {
      totalRevenue,
      totalExpenses,
      netMargin,
      totalAdvances,
      totalTrips,
      liveTrips: Number(reportSummary?.liveTrips ?? 0) || 0,
      completedTrips: Number(reportSummary?.completedTrips ?? 0) || 0,
      pendingReviewCount: Number(reportSummary?.pendingReviewCount ?? 0) || 0,
      flaggedExpensesCount: Number(reportSummary?.flaggedExpensesCount ?? 0) || 0,
    };
  }, [reportSummary, dashboard, rangedTrips, rangedExpenses]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map();
    for (const e of rangedExpenses) {
      const cat = String(e.category || e.type || 'OTHER').toUpperCase();
      const amt = getExpenseAmount(e);
      const prev = map.get(cat) || { category: cat, count: 0, amount: 0 };
      prev.count += 1;
      prev.amount += amt;
      map.set(cat, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [rangedExpenses]);

  const driverPerformance = useMemo(() => {
    const tripById = new Map(rangedTrips.map((t) => [String(t.id ?? ''), t]));
    return drivers
      .map((d) => {
        const id = String(d.id ?? '');
        const dTrips = rangedTrips.filter((t) => String(getTripDriverId(t) ?? '') === id);
        const dExpenses = rangedExpenses.filter((e) => {
          const eid = String(getExpenseDriverId(e) ?? '');
          if (eid && eid === id) return true;
          const parentTrip = e?.tripId != null ? tripById.get(String(e.tripId)) : null;
          return parentTrip && String(getTripDriverId(parentTrip) ?? '') === id;
        });

        const fare = dTrips.reduce((sum, t) => sum + getTripRevenue(t), 0);
        const expAmt = dExpenses.reduce((sum, e) => sum + getExpenseAmount(e), 0);
        const advance = dTrips.reduce((sum, t) => sum + getAdvanceAmount(t), 0);

        return {
          id: d.id,
          name: d.name || d.fullName || `Driver #${d.id}`,
          tripsCount: dTrips.length,
          fare,
          expenses: expAmt,
          advance,
        };
      })
      .sort((a, b) => b.fare - a.fare);
  }, [drivers, rangedTrips, rangedExpenses]);

  const handleDownloadPdf = async () => {
    const exporter =
      ownerPdfUtils.downloadOwnerPdfSummary ||
      ownerPdfUtils.exportOwnerPdfSummary ||
      ownerPdfUtils.generateOwnerPdfSummary ||
      ownerPdfUtils.default;

    if (typeof exporter !== 'function') {
      notify('PDF exporter not found in src/utils/ownerPdfSummary.js', 'error');
      return;
    }

    try {
      await exporter({
        owner: user,
        range,
        stats: metrics,
        vehicles,
        trips: rangedTrips,
        drivers,
        expenses: rangedExpenses,
      });
      notify('Exported PDF summary', 'success');
    } catch (err) {
      notify(err?.message || 'Failed to export PDF', 'error');
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Category', 'Claim Count', 'Amount INR'],
      ...categoryBreakdown.map((c) => [c.category, c.count, c.amount]),
      [],
      ['Driver', 'Trips', 'Fare INR', 'Expenses INR', 'Advance INR'],
      ...driverPerformance.map((d) => [d.name, d.tripsCount, d.fare, d.expenses, d.advance]),
    ];

    const csv = rows
      .map((r) =>
        r
          .map((cell) => {
            const str = String(cell ?? '');
            return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
          })
          .join(',')
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fleet-ledger-report-${range}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Downloaded CSV report', 'success');
  };

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/80 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.85)] text-slate-100'
    : 'relative rounded-3xl bg-white/95 backdrop-blur-2xl border border-slate-200/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] text-slate-900';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="relative space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Analytics &amp; Exports
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
              <FileBarChart2 className="h-7 w-7 text-cyan-300" />
              Fleet Reports
            </h1>
            <p className="text-sm text-blue-100/85 mt-1">
              Review revenue vs. expenses, category breakdowns, driver output, and downloadable summaries.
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
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white px-4 py-2 text-xs font-bold backdrop-blur-md transition"
            >
              <FileSpreadsheet className="h-4 w-4" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white px-4 py-2 text-xs font-bold backdrop-blur-md transition"
            >
              <Download className="h-4 w-4" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => loadReports(true)}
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={`inline-flex flex-wrap rounded-xl p-1 text-xs font-bold border ${
            isNight ? 'bg-[#111b31]/80 border-white/10' : 'bg-white border-slate-200'
          }`}
        >
          {[
            { id: '7d', label: 'Last 7 Days' },
            { id: '30d', label: 'Last 30 Days' },
            { id: '90d', label: 'Last 90 Days' },
            { id: 'all', label: 'All Time' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`px-3.5 py-1.5 rounded-lg transition ${
                range === item.id
                  ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                  : mutedText
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {[
          {
            label: 'Trip Revenue',
            value: formatInr(metrics.totalRevenue),
            icon: IndianRupee,
            tone: isNight ? 'bg-blue-500/15 text-cyan-300' : 'bg-blue-50 text-blue-600',
          },
          {
            label: 'Expenses',
            value: formatInr(metrics.totalExpenses),
            icon: Receipt,
            tone: isNight ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600',
          },
          {
            label: 'Net Margin',
            value: formatInr(metrics.netMargin),
            icon: TrendingUp,
            tone:
              metrics.netMargin >= 0
                ? isNight
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-emerald-50 text-emerald-700'
                : 'bg-rose-500/15 text-rose-500',
          },
          {
            label: 'Trips',
            value: metrics.totalTrips,
            icon: Route,
            tone: isNight ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-600',
          },
          {
            label: 'Advances Given',
            value: formatInr(metrics.totalAdvances),
            icon: Wallet,
            tone: isNight ? 'bg-cyan-500/15 text-cyan-300' : 'bg-cyan-50 text-cyan-700',
          },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className={`${cardSurface} p-5 flex items-start justify-between`}>
            <div className="min-w-0">
              <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
                {label}
              </p>
              <p className="text-xl lg:text-2xl font-extrabold mt-2 truncate">{value}</p>
            </div>
            <div className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${tone}`}>
              <Icon className="h-5 w-5" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className={`${cardSurface} overflow-hidden`}>
          <div className={`p-5 border-b ${isNight ? 'border-white/10' : 'border-slate-200'}`}>
            <h2 className="font-bold text-base">Expense Categories</h2>
            <p className={`text-xs mt-0.5 ${mutedText}`}>Spend distribution by claim type</p>
          </div>
          <div className="p-5 space-y-3.5">
            {categoryBreakdown.length === 0 ? (
              <p className={`text-sm py-8 text-center ${mutedText}`}>
                {loading ? 'Loading categories...' : 'No expenses recorded in this period.'}
              </p>
            ) : (
              categoryBreakdown.map((c) => {
                const pct =
                  metrics.totalExpenses > 0
                    ? Math.min(100, Math.round((c.amount / metrics.totalExpenses) * 100))
                    : 0;
                return (
                  <div key={c.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold">{c.category}</span>
                      <span className="font-mono">
                        {formatInr(c.amount)} ({pct}%)
                      </span>
                    </div>
                    <div
                      className={`h-2 rounded-full overflow-hidden ${
                        isNight ? 'bg-white/10' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className={`${cardSurface} xl:col-span-2 overflow-hidden`}>
          <div className={`p-5 border-b ${isNight ? 'border-white/10' : 'border-slate-200'}`}>
            <h2 className="font-bold text-base">Driver Performance</h2>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              Trips, generated fare, expense claims, and advances given
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 md:hidden">
            {driverPerformance.map((d) => (
              <div
                key={d.id ?? d.name}
                className={`rounded-2xl border p-4 space-y-2 ${
                  isNight ? 'border-white/10 bg-slate-950/45' : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-sm">{d.name}</p>
                  <span className={`text-xs font-mono ${mutedText}`}>{d.tripsCount} trips</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                  <div>
                    <span className={`block text-[10px] font-sans ${mutedText}`}>Fare</span>
                    {formatInr(d.fare)}
                  </div>
                  <div>
                    <span className={`block text-[10px] font-sans ${mutedText}`}>Expenses</span>
                    {formatInr(d.expenses)}
                  </div>
                  <div>
                    <span className={`block text-[10px] font-sans ${mutedText}`}>Advance</span>
                    <span className={isNight ? 'text-amber-300' : 'text-amber-700'}>
                      {formatInr(d.advance)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead
                className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText} ${
                  isNight ? 'bg-white/[0.04]' : 'bg-slate-50'
                }`}
              >
                <tr>
                  <th className="px-5 py-3">Driver</th>
                  <th className="px-4 py-3 text-right">Trips</th>
                  <th className="px-4 py-3 text-right">Fare</th>
                  <th className="px-4 py-3 text-right">Expenses</th>
                  <th className="px-5 py-3 text-right">Advance</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-200/80'}`}>
                {driverPerformance.map((d) => (
                  <tr
                    key={d.id ?? d.name}
                    className={isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50'}
                  >
                    <td className="px-5 py-3.5 font-bold">{d.name}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs">{d.tripsCount}</td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs">
                      {formatInr(d.fare)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs">
                      {formatInr(d.expenses)}
                    </td>
                    <td
                      className={`px-5 py-3.5 text-right font-bold text-xs ${
                        isNight ? 'text-amber-300' : 'text-amber-700'
                      }`}
                    >
                      {formatInr(d.advance)}
                    </td>
                  </tr>
                ))}
                {!loading && driverPerformance.length === 0 && (
                  <tr>
                    <td colSpan={5} className={`px-5 py-10 text-center text-sm ${mutedText}`}>
                      No driver report rows available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}