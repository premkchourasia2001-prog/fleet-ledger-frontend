import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Truck,
  Search,
  Fuel,
  Gauge,
  MapPin,
  User,
  Wallet,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Route,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ownerApi } from '../../api/client';

const formatInr = (val) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Number(val) || 0);

function getVehicleStatus(v) {
  const raw = String(v?.status || v?.tripStatus || '').toUpperCase();
  if (
    raw === 'LIVE' ||
    raw === 'ON_TRIP' ||
    raw === 'EN_ROUTE' ||
    raw === 'ACTIVE_TRIP' ||
    raw === 'ACTIVE'
  ) {
    return 'LIVE';
  }
  if (raw === 'MAINTENANCE' || raw === 'INACTIVE') {
    return 'MAINTENANCE';
  }
  return 'NOT ASSIGNED';
}

function getFuelPercent(v) {
  const raw = v?.fuelPercent ?? v?.fuelLevelPercent ?? v?.fuelLevel;
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function getFastagBalance(v) {
  const raw = v?.fastagBalanceInr ?? v?.fastagBalance;
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function getSpeedKmh(v) {
  const raw = v?.speedKmph ?? v?.lastSpeedKmh ?? v?.speed;
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function getLocationLabel(v) {
  if (v?.currentLocation || v?.lastLocation) {
    return v.currentLocation || v.lastLocation;
  }
  const lat = v?.lat ?? v?.lastLat;
  const lng = v?.lng ?? v?.lastLng;
  if (lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    return `${Number(lat).toFixed(2)}°N, ${Number(lng).toFixed(2)}°E`;
  }
  return '—';
}

function ArcGauge({ percent, max = 100, strokeClass = 'stroke-emerald-500', label, valueText, isNight }) {
  const clamped = Math.max(0, Math.min(1, (Number(percent) || 0) / max));
  const radius = 16;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-7 w-12 flex items-end justify-center">
        <svg viewBox="0 0 44 24" className="w-12 h-7 overflow-visible">
          <path
            d="M 6 22 A 16 16 0 0 1 38 22"
            fill="none"
            stroke={isNight ? 'rgba(148,163,184,0.22)' : 'rgba(203,213,225,0.85)'}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 6 22 A 16 16 0 0 1 38 22"
            fill="none"
            className={strokeClass}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
      </div>
      <span className="text-[10px] font-bold font-mono leading-tight mt-0.5">{valueText}</span>
      <span className={`text-[9px] uppercase tracking-wider ${isNight ? 'text-slate-400' : 'text-slate-500'}`}>
        {label}
      </span>
    </div>
  );
}

export default function FleetTelemetryGrid({
  vehicles: propVehicles = null,
  isNight = true,
  onRefresh,
  onSelectVehicle,
}) {
  const navigate = useNavigate();
  const [internalVehicles, setInternalVehicles] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState(null);

  const [telemetryById, setTelemetryById] = useState({});
  const [loadingTelemetryId, setLoadingTelemetryId] = useState(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fuelFilter, setFuelFilter] = useState('ALL');
  const [expandedId, setExpandedId] = useState(null);

  const vehicles = useMemo(
    () => (Array.isArray(propVehicles) ? propVehicles : internalVehicles),
    [propVehicles, internalVehicles]
  );

  const loadVehicles = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await ownerApi.listVehicles();
      const list = Array.isArray(res)
        ? res
        : res?.content || res?.vehicles || res?.data || [];
      setInternalVehicles(Array.isArray(list) ? list : []);
    } catch (err) {
      setListError(err?.message || 'Failed to load vehicles from API');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!Array.isArray(propVehicles)) {
      loadVehicles();
    }
  }, [propVehicles, loadVehicles]);

  const handleToggleExpand = async (vehicle) => {
    const id = vehicle?.id ?? vehicle?.vehicleId ?? vehicle?.registrationNumber;
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }

    setExpandedId(id);

    if (vehicle?.id != null && typeof ownerApi.getVehicleTelemetry === 'function') {
      setLoadingTelemetryId(id);
      try {
        const data = await ownerApi.getVehicleTelemetry(vehicle.id);
        if (data && typeof data === 'object') {
          setTelemetryById((prev) => ({ ...prev, [id]: data }));
        }
      } catch {
        // Keep existing vehicle fields if per-vehicle telemetry endpoint is unavailable
      } finally {
        setLoadingTelemetryId((cur) => (cur === id ? null : cur));
      }
    }
  };

  const handleRefresh = () => {
    if (onRefresh) {
      onRefresh();
    } else {
      loadVehicles();
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      const status = getVehicleStatus(v);
      if (statusFilter === 'LIVE' && status !== 'LIVE') return false;
      if (statusFilter === 'UNASSIGNED' && status === 'LIVE') return false;

      const fuelType = String(v?.fuelType || '').toUpperCase();
      if (fuelFilter !== 'ALL' && fuelType !== fuelFilter) return false;

      if (!q) return true;
      return [
        v.registrationNumber,
        v.vehicleNumber,
        v.displayNumber,
        v.model,
        v.vehicleModel,
        v.driverName,
        v.assignedDriver?.name,
        v.currentLocation,
        v.lastLocation,
        v.routeLabel,
      ].some((f) => String(f || '').toLowerCase().includes(q));
    });
  }, [vehicles, search, statusFilter, fuelFilter]);

  const cardBase = isNight
    ? 'bg-gradient-to-b from-[#13203b]/85 to-[#0e172b]/85 border-white/[0.11] text-slate-100 hover:border-cyan-400/45 shadow-[0_14px_34px_-18px_rgba(2,6,23,0.9)]'
    : 'bg-white border-slate-200/90 text-slate-900 hover:border-blue-400/70 shadow-[0_10px_28px_-16px_rgba(15,23,42,0.16)]';

  const inputBase = isNight
    ? 'bg-slate-950/60 border-white/15 text-white placeholder:text-slate-400 focus:ring-cyan-400/40'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:ring-blue-500/30';

  const muted = isNight ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-extrabold tracking-tight">Fleet Live Dashboard</h2>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              isNight
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/25'
                : 'bg-blue-50 text-blue-700 border border-blue-200'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            {filtered.length} trucks
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className={`h-4 w-4 absolute left-3 top-2.5 ${muted}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search truck, driver, city..."
              className={`rounded-xl border pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 w-52 ${inputBase}`}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 ${inputBase}`}
          >
            <option value="ALL">Status: All</option>
            <option value="LIVE">Live Only</option>
            <option value="UNASSIGNED">Not Assigned</option>
          </select>

          <select
            value={fuelFilter}
            onChange={(e) => setFuelFilter(e.target.value)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 ${inputBase}`}
          >
            <option value="ALL">Fuel: All</option>
            <option value="DIESEL">Diesel</option>
            <option value="CNG">CNG</option>
            <option value="EV">Electric</option>
          </select>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={loadingList}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${inputBase}`}
            title="Refresh vehicles"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {listError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-400">
          {listError}
        </div>
      )}

      {loadingList && vehicles.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-10 text-center text-sm ${muted} ${
            isNight ? 'border-white/15' : 'border-slate-300'
          }`}
        >
          Loading vehicles from API...
        </div>
      ) : filtered.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-10 text-center text-sm ${muted} ${
            isNight ? 'border-white/15' : 'border-slate-300'
          }`}
        >
          No vehicles match the current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {filtered.map((rawV, idx) => {
            const id = rawV.id ?? rawV.vehicleId ?? rawV.registrationNumber ?? idx;
            const liveTelemetry = telemetryById[id];
            const v = liveTelemetry ? { ...rawV, ...liveTelemetry } : rawV;

            const plate = v.registrationNumber || v.vehicleNumber || v.displayNumber || `VEH-${id}`;
            const status = getVehicleStatus(v);
            const isLive = status === 'LIVE';
            const fuelPct = getFuelPercent(v);
            const fastag = getFastagBalance(v);
            const speed = getSpeedKmh(v);
            const locationLabel = getLocationLabel(v);
            const driverLabel = v.driverName || v.assignedDriver?.name || 'Unassigned';
            const isExpanded = expandedId === id;
            const isFetchingTelemetry = loadingTelemetryId === id;

            const fuelStroke =
              fuelPct == null
                ? 'stroke-slate-400/40'
                : fuelPct < 25
                ? 'stroke-rose-500'
                : fuelPct < 50
                ? 'stroke-amber-400'
                : 'stroke-emerald-500';

            const speedStroke =
              speed == null
                ? 'stroke-slate-400/40'
                : speed > 85
                ? 'stroke-rose-500'
                : 'stroke-cyan-400';

            return (
              <div
                key={id}
                className={`rounded-2xl border backdrop-blur-xl p-4 transition flex flex-col justify-between gap-3 ${cardBase}`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isLive
                          ? 'bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm'
                          : isNight
                          ? 'bg-white/10 text-cyan-300'
                          : 'bg-slate-900 text-white'
                      }`}
                    >
                      <Truck className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-extrabold text-sm font-mono truncate">{plate}</p>
                      <p className={`text-[11px] truncate ${muted}`}>
                        {v.model || v.vehicleModel || v.fuelType || 'Commercial Truck'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                      isLive
                        ? isNight
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : status === 'MAINTENANCE'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                        : isNight
                        ? 'bg-white/10 text-slate-300 border-white/15'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {isLive && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                    {status}
                  </span>
                </div>

                {/* FASTag + Mini Gauges */}
                <div className="space-y-2.5 text-xs">
                  <div
                    className={`flex items-center justify-between rounded-xl px-3 py-2 ${
                      isNight ? 'bg-slate-950/45 border border-white/[0.06]' : 'bg-slate-50 border border-slate-100'
                    }`}
                  >
                    <span className={`inline-flex items-center gap-1.5 ${muted}`}>
                      <Wallet className="h-3.5 w-3.5 text-cyan-400" />
                      FASTag
                    </span>
                    <span className="font-extrabold font-mono">
                      {fastag !== null ? `₹${formatInr(fastag)}` : '—'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <div
                      className={`rounded-xl px-2 py-1.5 border ${
                        isNight ? 'bg-white/[0.03] border-white/[0.06]' : 'bg-slate-50/70 border-slate-100'
                      }`}
                    >
                      <ArcGauge
                        percent={fuelPct ?? 0}
                        strokeClass={fuelStroke}
                        label="Fuel"
                        valueText={fuelPct !== null ? `${fuelPct}%` : '—'}
                        isNight={isNight}
                      />
                    </div>
                    <div
                      className={`rounded-xl px-2 py-1.5 border ${
                        isNight ? 'bg-white/[0.03] border-white/[0.06]' : 'bg-slate-50/70 border-slate-100'
                      }`}
                    >
                      <ArcGauge
                        percent={speed ?? 0}
                        max={110}
                        strokeClass={speedStroke}
                        label="Speed"
                        valueText={speed !== null ? `${speed} km/h` : '—'}
                        isNight={isNight}
                      />
                    </div>
                  </div>
                </div>

                {/* Expanded Telemetry */}
                {isExpanded && (
                  <div
                    className={`pt-3 mt-1 border-t space-y-2 text-xs ${
                      isNight ? 'border-white/10' : 'border-slate-100'
                    }`}
                  >
                    {isFetchingTelemetry && (
                      <p className={`text-[11px] ${muted}`}>Fetching live telemetry...</p>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1 ${muted}`}>
                        <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Location
                      </span>
                      <span className="font-semibold truncate max-w-[145px]">{locationLabel}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1 ${muted}`}>
                        <User className="h-3.5 w-3.5 text-cyan-400" /> Driver
                      </span>
                      <span className="font-semibold truncate max-w-[145px]">{driverLabel}</span>
                    </div>
                    {v.routeLabel && (
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1 ${muted}`}>
                          <Route className="h-3.5 w-3.5 text-blue-400" /> Route
                        </span>
                        <span className="font-semibold truncate max-w-[145px]">{v.routeLabel}</span>
                      </div>
                    )}
                    {v.etaLabel && (
                      <div className="flex items-center justify-between gap-2">
                        <span className={`inline-flex items-center gap-1 ${muted}`}>
                          <Clock className="h-3.5 w-3.5 text-amber-400" /> ETA
                        </span>
                        <span className="font-semibold truncate max-w-[145px]">{v.etaLabel}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      {onSelectVehicle && (
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(rawV)}
                          className={`flex-1 inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[11px] font-bold transition ${
                            isNight
                              ? 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                          }`}
                        >
                          <Gauge className="h-3.5 w-3.5" />
                          Inspect
                        </button>
                      )}
                      {v.activeTripId && (
                        <button
                          type="button"
                          onClick={() => navigate(`/owner/trips?tripId=${v.activeTripId}`)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:brightness-110 text-white py-1.5 text-[11px] font-bold transition"
                        >
                          Trip #{v.activeTripId}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleToggleExpand(rawV)}
                  className={`w-full inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                    isNight
                      ? 'bg-white/[0.06] hover:bg-white/[0.12] text-slate-200'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {isExpanded ? (
                    <>
                      Hide Details <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      <Fuel className="h-3 w-3 opacity-75" />
                      Live Telemetry <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}