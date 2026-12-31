import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw,
  Users,
  Truck,
  CreditCard,
  Tag,
  Activity,
  Navigation,
  ShieldCheck,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  TrendingUp,
  IndianRupee,
  ShoppingBag,
  Sun,
  Moon,
} from 'lucide-react';
import { superAdminApi } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const formatInr = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
};

function normalizeSeries(rawSeries) {
  const items = Array.isArray(rawSeries)
    ? rawSeries
    : rawSeries && typeof rawSeries === 'object'
    ? Object.values(rawSeries)
    : [];

  return items
    .map((row) => ({
      period: String(row?.period ?? ''),
      revenueInr: Number(row?.revenueInr ?? 0) || 0,
      orders: Number(row?.orders ?? 0) || 0,
    }))
    .filter((row) => row.period)
    .sort((a, b) => a.period.localeCompare(b.period));
}

function SalesHistoryChart({ series, metric, onHover, hoveredIndex, isNight }) {
  const [svgWidth, setSvgWidth] = useState(720);
  const containerRef = useRef(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;

    const update = () => setSvgWidth(Math.max(360, node.clientWidth || 720));
    update();

    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const height = 250;
  const pad = { top: 20, right: 18, bottom: 38, left: 62 };
  const plotW = Math.max(120, svgWidth - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;

  const maxVal = useMemo(() => {
    const peak = series.reduce(
      (max, item) => Math.max(max, metric === 'orders' ? item.orders : item.revenueInr),
      0
    );
    return peak > 0 ? peak : 1;
  }, [series, metric]);

  const points = useMemo(() => {
    if (!series.length) return [];
    const step = plotW / series.length;
    const barW = Math.min(48, Math.max(14, step * 0.56));
    return series.map((item, idx) => {
      const val = metric === 'orders' ? item.orders : item.revenueInr;
      const ratio = val / maxVal;
      const barH = Math.max(val > 0 ? 6 : 2, ratio * plotH);
      const cx = pad.left + idx * step + step / 2;
      const x = cx - barW / 2;
      const y = pad.top + plotH - barH;
      return { ...item, val, cx, x, y, barW, barH };
    });
  }, [series, metric, maxVal, plotW, plotH]);

  const linePath = useMemo(() => {
    if (!points.length) return '';
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.cx} ${p.y}`).join(' ');
  }, [points]);

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const gridStroke = isNight ? 'rgba(148, 163, 184, 0.18)' : '#e2e8f0';
  const lineStroke = isNight ? '#38bdf8' : '#0f172a';
  const dotFill = isNight ? '#38bdf8' : '#0f172a';
  const dotStroke = isNight ? '#0b1324' : '#ffffff';

  return (
    <div ref={containerRef} className="relative w-full">
      {series.length === 0 ? (
        <div
          className={`h-[250px] rounded-2xl border border-dashed flex flex-col items-center justify-center text-center px-4 ${
            isNight
              ? 'border-slate-700/70 bg-slate-900/40'
              : 'border-slate-300/80 bg-white/50'
          }`}
        >
          <TrendingUp
            className={`h-7 w-7 mb-2 ${isNight ? 'text-slate-500' : 'text-slate-400'}`}
          />
          <p className={`text-sm font-semibold ${isNight ? 'text-slate-200' : 'text-slate-700'}`}>
            No captured sales in this range yet
          </p>
          <p className={`text-xs mt-0.5 ${isNight ? 'text-slate-400' : 'text-slate-500'}`}>
            Paid, captured, or successful transactions in IST will appear here automatically.
          </p>
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${svgWidth} ${height}`}
          className="w-full h-[250px] select-none overflow-visible"
          role="img"
          aria-label="Sales history chart"
        >
          <defs>
            <linearGradient id="salesBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isNight ? '#38bdf8' : '#2563eb'} stopOpacity="0.95" />
              <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.45" />
            </linearGradient>
          </defs>

          {ticks.map((t) => {
            const y = pad.top + plotH - t * plotH;
            const tickVal = Math.round(maxVal * t);
            return (
              <g key={t}>
                <line
                  x1={pad.left}
                  x2={svgWidth - pad.right}
                  y1={y}
                  y2={y}
                  stroke={gridStroke}
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className={`text-[10px] font-mono ${
                    isNight ? 'fill-slate-400' : 'fill-slate-500'
                  }`}
                >
                  {metric === 'orders'
                    ? tickVal
                    : tickVal >= 1000
                    ? `₹${(tickVal / 1000).toFixed(tickVal >= 10000 ? 0 : 1)}k`
                    : `₹${tickVal}`}
                </text>
              </g>
            );
          })}

          {points.map((p, idx) => {
            const active = hoveredIndex === idx;
            const showLabel =
              points.length <= 10 ||
              idx % Math.ceil(points.length / 8) === 0 ||
              idx === points.length - 1;
            return (
              <g
                key={p.period}
                onMouseEnter={() => onHover(idx)}
                onMouseLeave={() => onHover(null)}
                className="cursor-pointer"
              >
                <rect
                  x={p.x}
                  y={p.y}
                  width={p.barW}
                  height={p.barH}
                  rx={6}
                  fill="url(#salesBarGrad)"
                  opacity={hoveredIndex === null || active ? 1 : 0.45}
                />
                {showLabel && (
                  <text
                    x={p.cx}
                    y={height - 12}
                    textAnchor="middle"
                    className={`text-[10px] font-mono ${
                      active
                        ? isNight
                          ? 'fill-cyan-300 font-bold'
                          : 'fill-blue-700 font-bold'
                        : isNight
                        ? 'fill-slate-400'
                        : 'fill-slate-500'
                    }`}
                  >
                    {p.period}
                  </text>
                )}
              </g>
            );
          })}

          {points.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke={lineStroke}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.8"
            />
          )}

          {points.map((p, idx) => (
            <circle
              key={`dot-${p.period}`}
              cx={p.cx}
              cy={p.y}
              r={hoveredIndex === idx ? 5 : 3}
              fill={hoveredIndex === idx ? '#60a5fa' : dotFill}
              stroke={dotStroke}
              strokeWidth="1.5"
              pointerEvents="none"
            />
          ))}
        </svg>
      )}
    </div>
  );
}

function useSafeTheme() {
  const [localNight, setLocalNight] = useState(() => {
    try {
      return localStorage.getItem('fleet_ledger_theme') !== 'day';
    } catch {
      return true;
    }
  });

  const ctx = useTheme();
  if (ctx) return ctx;

  const toggleTheme = () => {
    setLocalNight((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('fleet_ledger_theme', next ? 'night' : 'day');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  return { isNight: localNight, toggleTheme };
}

export default function SuperAdminOverview() {
  const { showToast } = useAuth();
  const { isNight, toggleTheme } = useSafeTheme();

  const [kpi, setKpi] = useState({});
  const [owners, setOwners] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [range, setRange] = useState('month');
  const [metric, setMetric] = useState('revenue');
  const [salesData, setSalesData] = useState({
    range: 'month',
    totalRevenueInr: 0,
    totalOrders: 0,
    series: [],
  });
  const [salesLoading, setSalesLoading] = useState(true);
  const [hoveredIndex, setHoveredIndex] = useState(null);

  const loadSales = useCallback(
    async (selectedRange) => {
      setSalesLoading(true);
      try {
        const res = await superAdminApi.getSalesHistory(selectedRange);
        const normalized = normalizeSeries(res?.series);
        const totalRevenueInr =
          res?.totalRevenueInr != null
            ? Number(res.totalRevenueInr) || 0
            : normalized.reduce((sum, r) => sum + r.revenueInr, 0);
        const totalOrders =
          res?.totalOrders != null
            ? Number(res.totalOrders) || 0
            : normalized.reduce((sum, r) => sum + r.orders, 0);

        setSalesData({
          range: res?.range || selectedRange,
          totalRevenueInr,
          totalOrders,
          series: normalized,
        });
      } catch (err) {
        showToast(err?.message || 'Failed to load sales history', 'error');
      } finally {
        setSalesLoading(false);
      }
    },
    [showToast]
  );

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, ownersRes, driversRes, plansRes, couponsRes] = await Promise.all([
        superAdminApi.getDashboard().catch(() => ({})),
        superAdminApi.listOwners().catch(() => []),
        superAdminApi.listDrivers().catch(() => []),
        superAdminApi.listPlans().catch(() => []),
        superAdminApi.listCoupons().catch(() => []),
      ]);
      setKpi(dash || {});
      setOwners(Array.isArray(ownersRes) ? ownersRes : []);
      setDrivers(Array.isArray(driversRes) ? driversRes : []);
      setPlans(Array.isArray(plansRes) ? plansRes : []);
      setCoupons(Array.isArray(couponsRes) ? couponsRes : []);
      setLastUpdated(new Date());
    } catch (err) {
      showToast(err?.message || 'Failed to load overview', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const handleRefresh = useCallback(async () => {
    await Promise.all([loadOverview(), loadSales(range)]);
  }, [loadOverview, loadSales, range]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    loadSales(range);
  }, [range, loadSales]);

  const totalOwners = kpi.totalOwners ?? owners.length;
  const totalDrivers = kpi.totalDrivers ?? drivers.length;
  const totalVehicles = kpi.totalVehicles ?? 0;
  const liveTrips = kpi.liveTrips ?? 0;
  const activeSubs = kpi.activeSubscriptions ?? 0;
  const trialSubs = kpi.trialSubscriptions ?? 0;
  const activeCoupons = coupons.filter((c) => c.active).length;

  const tripUtilization =
    totalVehicles > 0 ? Math.min(100, Math.round((liveTrips / totalVehicles) * 100)) : 0;
  const totalSubPool = activeSubs + trialSubs;
  const activeSubPct = totalSubPool > 0 ? Math.round((activeSubs / totalSubPool) * 100) : 0;

  const hoveredPoint =
    hoveredIndex !== null && salesData.series[hoveredIndex]
      ? salesData.series[hoveredIndex]
      : null;

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/75 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100'
    : 'relative rounded-3xl bg-white/80 backdrop-blur-2xl border border-white/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-900';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';
  const subtleBox = isNight
    ? 'bg-slate-950/45 border-white/[0.09]'
    : 'bg-slate-50/85 border-slate-200/80';

  const statCards = [
    {
      label: 'Total Owners',
      value: totalOwners,
      sub: `${activeSubs} active · ${trialSubs} trial`,
      icon: Users,
      bg: isNight ? 'bg-blue-500/15 text-cyan-300 ring-1 ring-cyan-400/20' : 'bg-blue-50 text-blue-600',
    },
    {
      label: 'Total Drivers',
      value: totalDrivers,
      sub: 'Registered fleet drivers',
      icon: ShieldCheck,
      bg: isNight ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/20' : 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Total Vehicles',
      value: totalVehicles,
      sub: `${tripUtilization}% currently on trip`,
      icon: Truck,
      bg: isNight ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/20' : 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Live Trips',
      value: liveTrips,
      sub: 'Active GPS telemetry',
      icon: Navigation,
      bg: isNight ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/20' : 'bg-sky-50 text-sky-600',
      live: true,
    },
    {
      label: 'Active Plans',
      value: plans.length,
      sub: 'Subscription tiers',
      icon: CreditCard,
      bg: isNight ? 'bg-purple-500/15 text-purple-300 ring-1 ring-purple-400/20' : 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'Discount Coupons',
      value: coupons.length,
      sub: `${activeCoupons} currently active`,
      icon: Tag,
      bg: isNight ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/20' : 'bg-amber-50 text-amber-600',
    },
  ];

  return (
    <div
      className={`relative min-h-full -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 space-y-6 transition-colors duration-300 ${
        isNight ? 'bg-[#0a101d] text-slate-100' : 'bg-[#eef3f9] text-slate-900'
      }`}
    >
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -top-36 -left-32 h-[440px] w-[440px] rounded-full blur-[125px] ${
            isNight ? 'bg-blue-600/20' : 'bg-blue-400/20'
          }`}
        />
        <div
          className={`absolute bottom-[-140px] right-[14%] h-[420px] w-[420px] rounded-full blur-[130px] ${
            isNight ? 'bg-cyan-500/15' : 'bg-cyan-300/25'
          }`}
        />
        <div
          className={`absolute inset-0 ${isNight ? 'opacity-[0.05]' : 'opacity-[0.035]'}`}
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.45) 1px, transparent 1px)',
            backgroundSize: '42px 42px',
          }}
        />
      </div>

      <div className="relative z-10 flex items-center justify-between gap-3">
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-xl border ${
            isNight
              ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300'
              : 'bg-white/80 border-emerald-200 text-emerald-700 shadow-sm'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          Connected
        </span>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isNight ? 'Switch to day mode' : 'Switch to night mode'}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold backdrop-blur-xl border transition-all shadow-md ${
            isNight
              ? 'bg-white/[0.08] border-white/15 text-amber-200 hover:bg-white/[0.14]'
              : 'bg-white/90 border-slate-200 text-slate-800 hover:bg-white'
          }`}
        >
          {isNight ? (
            <>
              <Sun className="h-4 w-4 text-amber-300" />
              <span>Day Mode</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 text-indigo-600" />
              <span>Night Mode</span>
            </>
          )}
        </button>
      </div>

      <div className="relative z-10 overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium text-blue-100 backdrop-blur-md mb-3">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Live Telemetry Snapshot
            </div>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">
              Super Admin Overview
            </h1>
            <p className="text-sm text-blue-100/80 mt-1">
              Monitor fleet owners, active trips, revenue history, and promo campaigns.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {lastUpdated && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-100/85 bg-white/10 border border-white/15 backdrop-blur-md px-3.5 py-2 rounded-xl">
                <Clock className="h-3.5 w-3.5" />
                Updated {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={loading || salesLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2 text-xs font-bold shadow-lg transition disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading || salesLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-cyan-400/20 blur-3xl" />
      </div>

      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {statCards.map(({ label, value, sub, icon: Icon, bg, live }) => (
          <div
            key={label}
            className={`${cardSurface} p-5 hover:-translate-y-0.5 transition duration-200 flex items-start justify-between overflow-hidden`}
          >
            <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
            <div>
              <div className="flex items-center gap-2">
                <p className={`text-xs font-semibold uppercase tracking-wide ${mutedText}`}>
                  {label}
                </p>
                {live && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    LIVE
                  </span>
                )}
              </div>
              <p className="text-3xl font-extrabold mt-2">{value}</p>
              <p className={`text-xs mt-1 ${mutedText}`}>{sub}</p>
            </div>
            <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${bg}`}>
              <Icon className="h-5 w-5" />
            </div>
          </div>
        ))}
      </div>

      <div className={`${cardSurface} p-6 space-y-5 overflow-hidden`}>
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <TrendingUp className={`h-5 w-5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
              Sales History (IST)
            </h2>
            <p className={`text-xs mt-0.5 ${mutedText}`}>
              Immutable historical buckets aggregated from captured payments
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex rounded-xl p-1 text-xs font-semibold border ${
                isNight ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200/80'
              }`}
            >
              {[
                { id: 'revenue', label: 'Revenue ₹' },
                { id: 'orders', label: 'Orders' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMetric(m.id)}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    metric === m.id
                      ? isNight
                        ? 'bg-white/15 text-white shadow-sm'
                        : 'bg-white text-slate-900 shadow-sm'
                      : mutedText
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div
              className={`inline-flex rounded-xl p-1 text-xs font-semibold border ${
                isNight ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200/80'
              }`}
            >
              {[
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
                { id: 'year', label: 'Year' },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    range === r.id
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                      : mutedText
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={`rounded-2xl border p-3.5 flex items-center justify-between ${subtleBox}`}>
            <div>
              <p className={`text-[11px] font-semibold uppercase ${mutedText}`}>Total Revenue</p>
              <p className="text-xl font-extrabold mt-0.5">
                {formatInr(salesData.totalRevenueInr)}
              </p>
            </div>
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                isNight ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              <IndianRupee className="h-4 w-4" />
            </div>
          </div>
          <div className={`rounded-2xl border p-3.5 flex items-center justify-between ${subtleBox}`}>
            <div>
              <p className={`text-[11px] font-semibold uppercase ${mutedText}`}>Captured Orders</p>
              <p className="text-xl font-extrabold mt-0.5">{salesData.totalOrders}</p>
            </div>
            <div
              className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                isNight ? 'bg-blue-500/15 text-cyan-300' : 'bg-blue-50 text-blue-600'
              }`}
            >
              <ShoppingBag className="h-4 w-4" />
            </div>
          </div>
          <div className={`rounded-2xl border p-3.5 flex items-center justify-between ${subtleBox}`}>
            <div>
              <p className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                {hoveredPoint ? `Period ${hoveredPoint.period}` : 'Active Bucket'}
              </p>
              <p className="text-sm font-bold mt-1">
                {hoveredPoint
                  ? `${formatInr(hoveredPoint.revenueInr)} · ${hoveredPoint.orders} orders`
                  : salesLoading
                  ? 'Loading...'
                  : 'Hover a bar to inspect'}
              </p>
            </div>
          </div>
        </div>

        <SalesHistoryChart
          series={salesData.series}
          metric={metric}
          onHover={setHoveredIndex}
          hoveredIndex={hoveredIndex}
          isNight={isNight}
        />

        {salesData.series.length > 0 && (
          <div
            className={`overflow-x-auto border-t pt-4 ${
              isNight ? 'border-white/10' : 'border-slate-200/80'
            }`}
          >
            <table className="w-full text-xs text-left">
              <thead className={`text-[11px] uppercase ${mutedText}`}>
                <tr>
                  <th className="py-2 pr-4">Period</th>
                  <th className="py-2 px-4 text-right">Orders</th>
                  <th className="py-2 pl-4 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
                {salesData.series
                  .slice(-6)
                  .reverse()
                  .map((row) => (
                    <tr key={row.period} className={isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50/70'}>
                      <td className="py-2 pr-4 font-mono font-semibold">{row.period}</td>
                      <td className={`py-2 px-4 text-right font-mono ${mutedText}`}>{row.orders}</td>
                      <td
                        className={`py-2 pl-4 text-right font-semibold ${
                          isNight ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                      >
                        {formatInr(row.revenueInr)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className={`${cardSurface} p-6 lg:col-span-2 space-y-5 overflow-hidden`}>
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Activity className={`h-5 w-5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
              Platform Utilization & Subscriptions
            </h2>
            <span className={`text-xs font-medium ${mutedText}`}>Live snapshot</span>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span>Fleet Trip Utilization</span>
                <span className={isNight ? 'text-cyan-300' : 'text-blue-600'}>
                  {liveTrips} / {totalVehicles} vehicles active ({tripUtilization}%)
                </span>
              </div>
              <div
                className={`h-2.5 w-full rounded-full overflow-hidden ${
                  isNight ? 'bg-slate-900/90' : 'bg-slate-200/80'
                }`}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-600 transition-all duration-500"
                  style={{ width: `${tripUtilization}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span>Paid Subscription Conversion</span>
                <span className={isNight ? 'text-emerald-300' : 'text-emerald-600'}>
                  {activeSubs} active · {trialSubs} trial ({activeSubPct}%)
                </span>
              </div>
              <div
                className={`h-2.5 w-full rounded-full overflow-hidden ${
                  isNight ? 'bg-slate-900/90' : 'bg-slate-200/80'
                }`}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-500"
                  style={{ width: `${activeSubPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className={`rounded-2xl border p-3 ${subtleBox}`}>
                <p className={`text-[11px] font-medium ${mutedText}`}>Active Subs</p>
                <p
                  className={`text-xl font-extrabold mt-0.5 ${
                    isNight ? 'text-emerald-300' : 'text-emerald-600'
                  }`}
                >
                  {activeSubs}
                </p>
              </div>
              <div className={`rounded-2xl border p-3 ${subtleBox}`}>
                <p className={`text-[11px] font-medium ${mutedText}`}>Trial Subs</p>
                <p
                  className={`text-xl font-extrabold mt-0.5 ${
                    isNight ? 'text-amber-300' : 'text-amber-600'
                  }`}
                >
                  {trialSubs}
                </p>
              </div>
              <div className={`rounded-2xl border p-3 ${subtleBox}`}>
                <p className={`text-[11px] font-medium ${mutedText}`}>Active Coupons</p>
                <p
                  className={`text-xl font-extrabold mt-0.5 ${
                    isNight ? 'text-cyan-300' : 'text-blue-600'
                  }`}
                >
                  {activeCoupons}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className={`${cardSurface} p-6 space-y-3 overflow-hidden`}>
          <h2 className="font-bold text-base mb-2">Quick Actions</h2>
          {[
            {
              to: '/super-admin/users',
              title: 'Manage Owners & Drivers',
              desc: 'Grant, extend, or cancel subscriptions',
              icon: Users,
              color: isNight ? 'bg-blue-500/15 text-cyan-300' : 'bg-blue-50 text-blue-600',
            },
            {
              to: '/super-admin/plans-coupons',
              title: 'Create Plan or Coupon',
              desc: 'Launch pricing tiers & promo codes',
              icon: Tag,
              color: isNight ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600',
            },
            {
              to: '/super-admin/otp-settings',
              title: 'Configure OTP Channel',
              desc: 'Email/SMS delivery & expiry rules',
              icon: ShieldCheck,
              color: isNight ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-600',
            },
          ].map(({ to, title, desc, icon: Icon, color }) => (
            <Link
              key={to}
              to={to}
              className={`group flex items-center gap-3 p-3.5 rounded-2xl border transition ${
                isNight
                  ? 'border-white/10 bg-white/[0.02] hover:border-cyan-400/40 hover:bg-white/[0.06]'
                  : 'border-slate-200/80 bg-white/50 hover:border-blue-300 hover:bg-blue-50/50'
              }`}
            >
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{title}</p>
                <p className={`text-xs truncate ${mutedText}`}>{desc}</p>
              </div>
              <ArrowUpRight className={`h-4 w-4 transition ${mutedText}`} />
            </Link>
          ))}
        </div>
      </div>

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`${cardSurface} p-5 overflow-x-auto`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-base">Recent Owners ({owners.length})</h2>
            <Link
              to="/super-admin/users"
              className={`text-xs font-semibold hover:underline ${
                isNight ? 'text-cyan-300' : 'text-blue-600'
              }`}
            >
              View all
            </Link>
          </div>
          {owners.length === 0 ? (
            <p className={`text-sm py-6 text-center ${mutedText}`}>No owners found.</p>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className={`text-[11px] uppercase ${mutedText}`}>
                <tr className={isNight ? 'bg-white/[0.04]' : 'bg-slate-50'}>
                  <th className="px-3 py-2.5 rounded-l-xl">Owner</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5 rounded-r-xl text-right">Status</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
                {owners.slice(0, 5).map((o) => (
                  <tr key={o.id} className={isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50/70'}>
                    <td className="px-3 py-2.5 font-semibold">{o.name || `Owner #${o.id}`}</td>
                    <td className={`px-3 py-2.5 text-xs ${mutedText}`}>{o.email}</td>
                    <td className="px-3 py-2.5 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isNight
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" /> Active
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className={`${cardSurface} p-5 overflow-x-auto`}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-base">Recent Drivers ({drivers.length})</h2>
            <Link
              to="/super-admin/users"
              className={`text-xs font-semibold hover:underline ${
                isNight ? 'text-cyan-300' : 'text-blue-600'
              }`}
            >
              View all
            </Link>
          </div>
          {drivers.length === 0 ? (
            <p className={`text-sm py-6 text-center ${mutedText}`}>No drivers found.</p>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className={`text-[11px] uppercase ${mutedText}`}>
                <tr className={isNight ? 'bg-white/[0.04]' : 'bg-slate-50'}>
                  <th className="px-3 py-2.5 rounded-l-xl">Driver</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5 rounded-r-xl text-right">Owner</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
                {drivers.slice(0, 5).map((d) => (
                  <tr key={d.id} className={isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50/70'}>
                    <td className="px-3 py-2.5 font-semibold">{d.name || `Driver #${d.id}`}</td>
                    <td className={`px-3 py-2.5 text-xs ${mutedText}`}>{d.email}</td>
                    <td className={`px-3 py-2.5 text-right font-mono text-xs ${mutedText}`}>
                      #{d.ownerId}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}