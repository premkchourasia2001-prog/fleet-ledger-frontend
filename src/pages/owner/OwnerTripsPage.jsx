import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Navigation,
  MapPin,
  RefreshCw,
  Search,
  Truck,
  Users,
  Clock,
  Flag,
  CheckCircle2,
  Route,
  Radio,
  Plus,
  X,
  Receipt,
  IndianRupee,
  Gauge,
  AlertTriangle,
  Pencil,
  Trash2,
} from 'lucide-react';
import { ownerApi } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';
import { useLiveFleetTracking } from '../../hooks/useLiveFleetTracking';
import TripRouteMap from '../../components/owner/TripRouteMap';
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

function extractWaypoints(detail, timeline, latestLocation) {
  const candidates = [
    detail?.waypoints,
    detail?.routePoints,
    detail?.locationPings,
    detail?.pings,
    detail?.locations,
    detail?.trip?.waypoints,
    detail?.trip?.routePoints,
    detail?.trip?.locationPings,
    detail?.trip?.pings,
    detail?.trip?.locations,
  ];
  const found = candidates.find((arr) => Array.isArray(arr) && arr.length > 0);
  let list = found
    ? [...found]
    : asArray(timeline).filter((item) => {
        const lat = item?.lat ?? item?.latitude ?? item?.lastLatitude ?? item?.coords?.lat;
        const lng = item?.lng ?? item?.longitude ?? item?.lastLongitude ?? item?.coords?.lng;
        return (
          lat != null &&
          lng != null &&
          Number.isFinite(Number(lat)) &&
          Number.isFinite(Number(lng))
        );
      });

  const locLat = latestLocation?.lat ?? latestLocation?.latitude;
  const locLng = latestLocation?.lng ?? latestLocation?.longitude;
  if (
    latestLocation?.hasLocation !== false &&
    locLat != null &&
    locLng != null &&
    Number.isFinite(Number(locLat)) &&
    Number.isFinite(Number(locLng))
  ) {
    const exists = list.some(
      (pt) =>
        Number(pt?.lat ?? pt?.latitude) === Number(locLat) &&
        Number(pt?.lng ?? pt?.longitude) === Number(locLng) &&
        String(pt?.recordedAt || pt?.timestamp || '') ===
          String(latestLocation?.recordedAt || '')
    );
    if (!exists) {
      list = [
        ...list,
        {
          id: `loc-${latestLocation?.recordedAt || 'latest'}`,
          label: latestLocation?.vehicleNumber || latestLocation?.source || 'Latest Ping',
          lat: Number(locLat),
          lng: Number(locLng),
          recordedAt: latestLocation?.recordedAt,
          speedKmph: latestLocation?.speedKmph,
          raw: latestLocation,
        },
      ];
    }
  }

  return list;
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

function isLiveStatus(status) {
  return ['LIVE', 'IN_PROGRESS', 'ACTIVE', 'ONGOING'].includes(
    String(status || '').toUpperCase()
  );
}

const EMPTY_TRIP_FORM = {
  vehicleId: '',
  driverId: '',
  origin: '',
  destination: '',
  freightAmount: '',
};

const EMPTY_EDIT_FORM = {
  origin: '',
  destination: '',
  vehicleId: '',
  driverId: '',
  status: 'SCHEDULED',
  advanceGiven: '',
  freightAmount: '',
};

export default function OwnerTripsPage() {
  const { user, showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [trips, setTrips] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [selectedTripId, setSelectedTripId] = useState(null);
  const [tripDetailPayload, setTripDetailPayload] = useState(null);
  const [latestLocation, setLatestLocation] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [waypoints, setWaypoints] = useState([]);
  const [activeReceipt, setActiveReceipt] = useState(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [tripForm, setTripForm] = useState(EMPTY_TRIP_FORM);
  const [creating, setCreating] = useState(false);

  const [editingTrip, setEditingTrip] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_EDIT_FORM);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingTrip, setDeletingTrip] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const detailSeqRef = useRef(0);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const { transport, tripTelemetry, lastTick, refreshSnapshot } = useLiveFleetTracking({
    tripId: selectedTripId,
    enabled: Boolean(selectedTripId),
  });

  useEffect(() => {
    if (!tripTelemetry || typeof tripTelemetry !== 'object') return;

    if (Array.isArray(tripTelemetry.expenses) && tripTelemetry.expenses.length > 0) {
      setExpenses(tripTelemetry.expenses);
    }

    const lat = tripTelemetry.lat ?? tripTelemetry.latitude ?? null;
    const lng = tripTelemetry.lng ?? tripTelemetry.longitude ?? null;
    if (
      lat == null ||
      lng == null ||
      !Number.isFinite(Number(lat)) ||
      !Number.isFinite(Number(lng))
    ) {
      return;
    }

    const nextLoc = {
      ...tripTelemetry,
      lat: Number(lat),
      lng: Number(lng),
      hasLocation: tripTelemetry.hasLocation ?? true,
    };

    setLatestLocation(nextLoc);
    setWaypoints((prev) => {
      const exists = prev.some(
        (pt) =>
          Number(pt?.lat ?? pt?.latitude) === Number(lat) &&
          Number(pt?.lng ?? pt?.longitude) === Number(lng) &&
          String(pt?.recordedAt || pt?.timestamp || '') === String(nextLoc.recordedAt || '')
      );
      if (exists) return prev;
      return [
        ...prev,
        {
          id: `live-${nextLoc.recordedAt || Date.now()}`,
          label: nextLoc.vehicleNumber || nextLoc.source || 'Live Ping',
          lat: Number(lat),
          lng: Number(lng),
          recordedAt: nextLoc.recordedAt,
          speedKmph: nextLoc.speedKmph,
          raw: nextLoc,
        },
      ];
    });
  }, [tripTelemetry, lastTick]);

  const ownerId = user?.id ?? null;

  const ownerVehicles = useMemo(() => {
    const list = asArray(vehicles);
    if (!ownerId) return list;
    const scoped = list.filter(
      (v) => v.ownerId == null || String(v.ownerId) === String(ownerId)
    );
    return scoped.length > 0 ? scoped : list;
  }, [vehicles, ownerId]);

  const ownerDrivers = useMemo(() => {
    const list = asArray(drivers);
    const driversOnly = list.filter(
      (d) => !d.role || String(d.role).toUpperCase() === 'DRIVER'
    );
    if (!ownerId) return driversOnly;
    const scoped = driversOnly.filter(
      (d) => d.ownerId == null || String(d.ownerId) === String(ownerId)
    );
    return scoped.length > 0 ? scoped : driversOnly;
  }, [drivers, ownerId]);

  const loadTripsAndExpenses = useCallback(
    async (isManual = false, preferredTripId = null) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const [tripRes, dashRes, vehRes, drvRes] = await Promise.all([
          ownerApi.listTrips().catch(() => null),
          ownerApi.getDashboard().catch(() => ({})),
          ownerApi.listVehicles().catch(() => []),
          ownerApi.listDrivers().catch(() => []),
        ]);

        const dashTrips = asArray(dashRes?.liveTrips);
        const nextTrips = tripRes !== null ? asArray(tripRes) : dashTrips;
        const nextVehicles =
          asArray(vehRes).length > 0 ? asArray(vehRes) : asArray(dashRes?.vehicles);

        setTrips(nextTrips);
        setVehicles(nextVehicles);
        setDrivers(asArray(drvRes));
        setLastUpdated(new Date());

        setSelectedTripId((prev) => {
          const target = preferredTripId ?? prev;
          if (target && nextTrips.some((t) => String(t.id) === String(target))) {
            return target;
          }
          const live = nextTrips.find((t) => isLiveStatus(t.status));
          return live?.id ?? nextTrips[0]?.id ?? null;
        });
      } catch (err) {
        notify(err?.message || 'Failed to load trips', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    loadTripsAndExpenses(false);
  }, [loadTripsAndExpenses]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (!creating) setShowCreateModal(false);
      if (!savingEdit) setEditingTrip(null);
      if (!deleting) setDeletingTrip(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [creating, savingEdit, deleting]);

  const loadTripDetails = useCallback(async (tripId) => {
    const seq = ++detailSeqRef.current;
    if (!tripId) {
      setTripDetailPayload(null);
      setLatestLocation(null);
      setTimeline([]);
      setWaypoints([]);
      setExpenses([]);
      return;
    }

    setDetailLoading(true);
    try {
      const [detail, tl, loc, tripExp] = await Promise.all([
        ownerApi.getTripDetail(tripId).catch(() => null),
        typeof ownerApi.getTripTimeline === 'function'
          ? ownerApi.getTripTimeline(tripId).catch(() => [])
          : Promise.resolve([]),
        ownerApi.getTripLocation?.(tripId).catch(() => null) ?? Promise.resolve(null),
        ownerApi.getTripExpenses?.(tripId).catch(() => null) ?? Promise.resolve(null),
      ]);
      if (seq !== detailSeqRef.current) return;

      const tripObj = detail?.trip && typeof detail.trip === 'object' ? detail.trip : detail;
      const expFromEndpoint = asArray(tripExp);
      const expList = expFromEndpoint.length > 0 ? expFromEndpoint : asArray(detail?.expenses);
      const tlList = asArray(tl);
      const locObj = loc && typeof loc === 'object' ? loc : null;

      setTripDetailPayload((prev) => ({
        trip: tripObj ? { ...tripObj, id: tripObj.id ?? tripId } : prev?.trip || { id: tripId },
        totalExpense: detail?.totalExpense ?? prev?.totalExpense ?? null,
        expenseCount: detail?.expenseCount ?? expList.length,
        pendingReviewCount: detail?.pendingReviewCount ?? 0,
      }));
      if (locObj) setLatestLocation(locObj);
      setExpenses(expList);
      setTimeline(tlList);
      setWaypoints(extractWaypoints(detail, tlList, locObj || latestLocation));
    } catch {
      // Keep existing telemetry on transient network failures
    } finally {
      if (seq === detailSeqRef.current) setDetailLoading(false);
    }
  }, [latestLocation]);

  useEffect(() => {
    loadTripDetails(selectedTripId);
  }, [selectedTripId, loadTripDetails]);

  const handleRouteChange = useCallback(
    ({ origin, destination }) => {
      if (!selectedTripId) return;
      setTrips((prev) => {
        let changed = false;
        const next = prev.map((t) => {
          if (String(t.id) !== String(selectedTripId)) return t;
          const nextOrigin = origin ?? t.origin;
          const nextDest = destination ?? t.destination;
          if (nextOrigin === t.origin && nextDest === t.destination) return t;
          changed = true;
          return { ...t, origin: nextOrigin, destination: nextDest };
        });
        return changed ? next : prev;
      });
    },
    [selectedTripId]
  );

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      const status = String(t.status || 'SCHEDULED').toUpperCase();
      if (statusFilter === 'LIVE' && !isLiveStatus(status)) return false;
      if (statusFilter === 'COMPLETED' && status !== 'COMPLETED') return false;
      if (statusFilter === 'SCHEDULED' && (isLiveStatus(status) || status === 'COMPLETED')) {
        return false;
      }
      if (!q) return true;
      return [
        t.id,
        t.publicId,
        t.vehicleNumber,
        t.registrationNumber,
        t.driverName,
        t.origin,
        t.destination,
        t.partyName,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [trips, search, statusFilter]);

  const stats = useMemo(() => {
    const total = trips.length;
    const live = trips.filter((t) => isLiveStatus(t.status)).length;
    const completed = trips.filter(
      (t) => String(t.status || '').toUpperCase() === 'COMPLETED'
    ).length;
    const flaggedEvents = timeline.filter((e) => Boolean(e.flagged || e.flaggedForReview)).length;
    return { total, live, completed, flaggedEvents };
  }, [trips, timeline]);

  const selectedTrip = useMemo(() => {
    const listTrip = trips.find((t) => String(t.id) === String(selectedTripId)) || null;
    const detailTrip =
      tripDetailPayload?.trip &&
      String(tripDetailPayload.trip.id ?? selectedTripId) === String(selectedTripId)
        ? tripDetailPayload.trip
        : null;

    if (!listTrip && !detailTrip) return null;
    const merged = { ...(listTrip || {}), ...(detailTrip || {}) };

    const veh = vehicles.find((v) => String(v.id) === String(merged.vehicleId));
    const drv = drivers.find((d) => String(d.id) === String(merged.driverId));

    return {
      ...merged,
      vehicleNumber:
        latestLocation?.vehicleNumber ||
        merged.vehicleNumber ||
        merged.registrationNumber ||
        veh?.registrationNumber ||
        '',
      driverName: merged.driverName || drv?.name || drv?.fullName || '',
    };
  }, [tripDetailPayload, trips, selectedTripId, vehicles, drivers, latestLocation]);

  const tripSummary = useMemo(() => {
    const computedTotal = expenses.reduce(
      (sum, e) => sum + (Number(e.amount ?? e.amountInr ?? 0) || 0),
      0
    );
    const totalExpense =
      tripDetailPayload?.totalExpense != null && expenses.length === 0
        ? Number(tripDetailPayload.totalExpense) || 0
        : computedTotal;
    const pendingCount =
      tripDetailPayload?.pendingReviewCount ??
      expenses.filter((e) =>
        ['PENDING', 'PENDING_OWNER_APPROVAL'].includes(
          String(e.verificationStatus || e.status || '').toUpperCase()
        )
      ).length;
    const freight = Number(selectedTrip?.freightAmount ?? selectedTrip?.fareInr ?? 0) || 0;
    const advance = Number(selectedTrip?.advanceGiven ?? 0) || 0;

    return {
      totalExpense,
      expenseCount: expenses.length || tripDetailPayload?.expenseCount || 0,
      pendingCount,
      freight,
      advance,
      netProfit: freight - totalExpense,
      reimburseOrUdhaar: totalExpense - advance,
    };
  }, [tripDetailPayload, expenses, selectedTrip]);

  const mapCurrentLocation = useMemo(() => {
    if (!selectedTrip && !latestLocation) return null;
    const hasFreshPing =
      latestLocation &&
      latestLocation.hasLocation !== false &&
      latestLocation.lat != null &&
      latestLocation.lng != null;

    const latestPing = selectedTrip?.latestPing || selectedTrip?.currentLocation || null;
    const lat = hasFreshPing
      ? latestLocation.lat
      : selectedTrip?.lastLatitude ??
        selectedTrip?.latitude ??
        latestPing?.lat ??
        latestPing?.latitude ??
        null;
    const lng = hasFreshPing
      ? latestLocation.lng
      : selectedTrip?.lastLongitude ??
        selectedTrip?.longitude ??
        latestPing?.lng ??
        latestPing?.longitude ??
        null;

    if (lat == null && lng == null && !selectedTrip?.vehicleNumber) return null;

    const rawTime =
      (hasFreshPing ? latestLocation.recordedAt : null) ||
      latestPing?.recordedAt ||
      latestPing?.timestamp ||
      selectedTrip?.lastTelemetryAt ||
      selectedTrip?.startedAt;

    const speedPart =
      hasFreshPing && latestLocation.speedKmph != null
        ? `${Number(latestLocation.speedKmph).toFixed(0)} km/h`
        : '';
    const freshnessPart = hasFreshPing && latestLocation.freshness ? latestLocation.freshness : '';

    return {
      vehicleLabel:
        latestLocation?.vehicleNumber ||
        selectedTrip?.vehicleNumber ||
        `Vehicle #${selectedTrip?.vehicleId ?? ''}`,
      lat,
      lng,
      label:
        [speedPart, freshnessPart].filter(Boolean).join(' · ') ||
        latestPing?.location ||
        selectedTrip?.destination ||
        selectedTrip?.origin ||
        '',
      timestampLabel: rawTime
        ? new Date(rawTime).toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        : '',
    };
  }, [selectedTrip, latestLocation]);

  const handleCreateTrip = async (e) => {
    e.preventDefault();
    if (!tripForm.vehicleId) {
      notify('Please select a vehicle', 'error');
      return;
    }
    if (!tripForm.driverId) {
      notify('Please select a driver', 'error');
      return;
    }

    setCreating(true);
    try {
      const amount = tripForm.freightAmount ? Number(tripForm.freightAmount) : null;
      const createdRes = await ownerApi.createTrip({
        vehicleId: Number(tripForm.vehicleId),
        driverId: Number(tripForm.driverId),
        origin: tripForm.origin.trim() || null,
        destination: tripForm.destination.trim() || null,
        freightAmount: amount,
      });

      const created = createdRes?.trip || createdRes;
      notify(`Trip${created?.id ? ` #${created.id}` : ''} created & started`, 'success');
      setTripForm(EMPTY_TRIP_FORM);
      setShowCreateModal(false);
      await loadTripsAndExpenses(true, created?.id ?? null);
      refreshSnapshot?.();
    } catch (err) {
      notify(err?.message || 'Failed to create trip', 'error');
    } finally {
      setCreating(false);
    }
  };

  const openEditTripModal = (trip) => {
    if (!trip) return;
    setEditingTrip(trip);
    setEditForm({
      origin: trip.origin || '',
      destination: trip.destination || '',
      vehicleId: trip.vehicleId != null ? String(trip.vehicleId) : '',
      driverId: trip.driverId != null ? String(trip.driverId) : '',
      status: String(trip.status || 'SCHEDULED').toUpperCase(),
      advanceGiven: trip.advanceGiven != null ? String(trip.advanceGiven) : '',
      freightAmount:
        trip.freightAmount != null
          ? String(trip.freightAmount)
          : trip.fareInr != null
          ? String(trip.fareInr)
          : '',
    });
  };

  const handleUpdateTrip = async (e) => {
    e.preventDefault();
    if (!editingTrip?.id) return;

    setSavingEdit(true);
    try {
      const freightNum =
        editForm.freightAmount !== '' ? Number(editForm.freightAmount) : null;
      const advanceNum =
        editForm.advanceGiven !== '' ? Number(editForm.advanceGiven) : null;

      const payload = {
        origin: editForm.origin.trim() || null,
        destination: editForm.destination.trim() || null,
        vehicleId: editForm.vehicleId ? Number(editForm.vehicleId) : editingTrip.vehicleId ?? null,
        driverId: editForm.driverId ? Number(editForm.driverId) : editingTrip.driverId ?? null,
        status: editForm.status ? editForm.status.trim().toUpperCase() : editingTrip.status,
        advanceGiven: advanceNum,
        freightAmount: freightNum,
      };

      const updated = await ownerApi.updateTrip(editingTrip.id, payload);
      const rawNext = updated?.trip && typeof updated.trip === 'object' ? updated.trip : updated;

      const nextTrip = {
        ...editingTrip,
        ...(rawNext && typeof rawNext === 'object' ? rawNext : {}),
        origin: rawNext?.origin ?? payload.origin ?? editingTrip.origin,
        destination: rawNext?.destination ?? payload.destination ?? editingTrip.destination,
        status: rawNext?.status ?? payload.status ?? editingTrip.status,
        advanceGiven:
          rawNext?.advanceGiven ?? payload.advanceGiven ?? editingTrip.advanceGiven,
        freightAmount:
          rawNext?.freightAmount ?? payload.freightAmount ?? editingTrip.freightAmount,
        fareInr:
          rawNext?.fareInr ?? rawNext?.freightAmount ?? payload.freightAmount ?? editingTrip.fareInr,
      };

      setTrips((prev) =>
        prev.map((t) => (String(t.id) === String(editingTrip.id) ? { ...t, ...nextTrip } : t))
      );
      setTripDetailPayload((prev) => ({
        ...(prev || {}),
        trip: { ...(prev?.trip || {}), ...nextTrip },
      }));

      notify(`Trip #${editingTrip.id} updated`, 'success');
      setEditingTrip(null);

      await loadTripDetails(nextTrip.id);
      refreshSnapshot?.();
    } catch (err) {
      notify(err?.message || 'Failed to update trip', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteTrip = async () => {
    if (!deletingTrip?.id) return;
    const tripId = deletingTrip.id;
    setDeleting(true);
    try {
      await ownerApi.deleteTrip(tripId);
      notify(`Trip #${tripId} deleted`, 'success');
      setDeletingTrip(null);
      const remaining = trips.filter((t) => String(t.id) !== String(tripId));
      const fallbackId = remaining[0]?.id ?? null;
      await loadTripsAndExpenses(true, fallbackId);
      if (String(selectedTripId) === String(tripId)) {
        await loadTripDetails(fallbackId);
      }
      refreshSnapshot?.();
    } catch (err) {
      notify(err?.message || 'Failed to delete trip', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleFlagEvent = async (eventId, payload = { flagged: true }) => {
    if (!selectedTripId) return;
    setBusyId(`evt-${eventId}`);
    try {
      await ownerApi.flagTripEvent(selectedTripId, eventId, payload);
      notify('Trip event flagged for audit', 'info');
      await loadTripDetails(selectedTripId);
    } catch (err) {
      notify(err?.message || 'Failed to flag event', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveExpense = async (expenseId, payload = { decision: 'APPROVE' }) => {
    setBusyId(`exp-${expenseId}`);
    try {
      await ownerApi.approveExpense(expenseId, payload);
      notify('Expense approved', 'success');
      await loadTripDetails(selectedTripId);
    } catch (err) {
      notify(err?.message || 'Failed to approve expense', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/75 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100'
    : 'relative rounded-3xl bg-white/80 backdrop-blur-2xl border border-white/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-900';

  const inputSurface = isNight
    ? 'w-full rounded-xl bg-slate-950/55 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition'
    : 'w-full rounded-xl bg-white/90 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35 transition';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';

  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white font-bold text-xs px-4 py-2.5 shadow-[0_10px_28px_rgba(37,99,235,0.38)] transition disabled:opacity-60';

  const secondaryBtn = isNight
    ? 'inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/15 px-3.5 py-2 text-xs font-semibold transition'
    : 'inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 text-xs font-semibold shadow-sm transition';

  const dangerBtn =
    'inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs px-3.5 py-2 shadow-sm transition disabled:opacity-60';

  const activeReceiptId = activeReceipt?.id ?? activeReceipt?.expenseId ?? null;

  return (
    <div className="relative space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-medium text-blue-100 backdrop-blur-md mb-3">
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
              Transport: {String(transport || 'polling').toUpperCase()}
              {lastTick ? ` · ${lastTick.toLocaleTimeString()}` : ''}
            </div>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
              <Route className="h-7 w-7 text-cyan-300" />
              Trips &amp; Live Telemetry
            </h1>
            <p className="text-sm text-blue-100/80 mt-1">
              Click any trip to inspect full trip metadata, live route map, and all expenses logged so far.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {lastUpdated && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-100/85 bg-white/10 border border-white/15 backdrop-blur-md px-3.5 py-2 rounded-xl">
                <Clock className="h-3.5 w-3.5" />
                {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white px-4 py-2 text-xs font-bold backdrop-blur-md transition"
            >
              <Plus className="h-4 w-4" />
              Create Trip
            </button>
            <button
              type="button"
              onClick={async () => {
                await Promise.all([
                  loadTripsAndExpenses(true),
                  selectedTripId ? loadTripDetails(selectedTripId) : Promise.resolve(),
                  refreshSnapshot?.(),
                ]);
              }}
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
            label: 'Total Trips',
            value: stats.total,
            sub: 'All recorded dispatches',
            icon: Route,
            tone: isNight ? 'bg-blue-500/15 text-cyan-300' : 'bg-blue-50 text-blue-600',
          },
          {
            label: 'Live Trips',
            value: stats.live,
            sub: 'Streaming GPS telemetry',
            icon: Navigation,
            tone: isNight ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-600',
          },
          {
            label: 'Completed',
            value: stats.completed,
            sub: 'Delivered & closed',
            icon: CheckCircle2,
            tone: isNight ? 'bg-indigo-500/15 text-indigo-300' : 'bg-indigo-50 text-indigo-600',
          },
          {
            label: 'Flagged Events',
            value: stats.flaggedEvents,
            sub: 'In selected trip timeline',
            icon: Flag,
            tone: isNight ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600',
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

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className={`${cardSurface} p-5 space-y-4`}>
          <div className="relative">
            <Search className={`h-4 w-4 absolute left-3 top-3 ${mutedText}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trip, truck, driver, route..."
              className={`${inputSurface} pl-9`}
            />
          </div>

          <div
            className={`grid grid-cols-4 rounded-xl p-1 text-[11px] font-bold border ${
              isNight ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200/80'
            }`}
          >
            {[
              { id: 'ALL', label: 'All' },
              { id: 'LIVE', label: 'Live' },
              { id: 'SCHEDULED', label: 'Queued' },
              { id: 'COMPLETED', label: 'Done' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`py-1.5 rounded-lg transition ${
                  statusFilter === f.id
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                    : mutedText
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {filteredTrips.length === 0 ? (
              <p className={`text-sm py-10 text-center ${mutedText}`}>
                {loading ? 'Loading trips...' : 'No matching trips found.'}
              </p>
            ) : (
              filteredTrips.map((t) => {
                const active = String(t.id) === String(selectedTripId);
                const live = isLiveStatus(t.status);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTripId(t.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition ${
                      active
                        ? isNight
                          ? 'bg-blue-600/20 border-cyan-400/50 text-white'
                          : 'bg-blue-50 border-blue-400 text-slate-900'
                        : isNight
                        ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                        : 'bg-white/60 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm truncate">
                        Trip #{t.id}
                        {t.vehicleNumber || t.registrationNumber
                          ? ` · ${t.vehicleNumber || t.registrationNumber}`
                          : ''}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          live
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : isNight
                            ? 'bg-white/10 text-slate-300'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {t.status || 'SCHEDULED'}
                      </span>
                    </div>
                    <p className={`text-xs mt-1 truncate ${mutedText}`}>
                      <MapPin className="h-3 w-3 inline mr-1" />
                      {t.origin || 'Origin'} → {t.destination || 'Destination'}
                    </p>
                    <div className={`flex items-center justify-between text-[11px] mt-1.5 ${mutedText}`}>
                      <span className="truncate">{t.driverName || 'Assigned driver'}</span>
                      {(t.fareInr ?? t.freightAmount) != null && (
                        <span className="font-semibold">
                          {formatInr(t.fareInr ?? t.freightAmount)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className={`${cardSurface} p-5 xl:col-span-2 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold flex items-center gap-2">
                <Navigation
                  className={`h-5 w-5 ${isNight ? 'text-emerald-400' : 'text-emerald-600'}`}
                />
                {selectedTrip ? `Trip #${selectedTrip.id} Details & Route Map` : 'Route Map'}
                {detailLoading && (
                  <span className={`text-xs font-normal ${mutedText}`}>(loading...)</span>
                )}
              </h2>
              {selectedTrip && (
                <p className={`text-xs mt-0.5 ${mutedText}`}>
                  {selectedTrip.origin || 'Origin'} → {selectedTrip.destination || 'Destination'}
                  {selectedTrip.partyName ? ` · Party: ${selectedTrip.partyName}` : ''}
                  {selectedTrip.publicId ? ` · Ref: ${selectedTrip.publicId}` : ''}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className={`flex items-center gap-3 text-xs mr-1 ${mutedText}`}>
                {selectedTrip?.vehicleNumber && (
                  <span className="inline-flex items-center gap-1">
                    <Truck className="h-3.5 w-3.5" />
                    {selectedTrip.vehicleNumber}
                  </span>
                )}
                {selectedTrip?.driverName && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {selectedTrip.driverName}
                  </span>
                )}
              </div>
              {selectedTrip && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditTripModal(selectedTrip)}
                    className={secondaryBtn}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Trip
                  </button>
                  <button
                    type="button"
                    disabled={isLiveStatus(selectedTrip.status)}
                    title={
                      isLiveStatus(selectedTrip.status)
                        ? 'Mark trip COMPLETED or CANCELLED before deleting'
                        : 'Delete trip'
                    }
                    onClick={() => setDeletingTrip(selectedTrip)}
                    className={`${dangerBtn} disabled:opacity-45 disabled:cursor-not-allowed`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </>
              )}
            </div>
          </div>

          {selectedTrip && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div
                className={`rounded-2xl border p-3 ${
                  isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <p className={`text-[11px] font-semibold flex items-center gap-1 ${mutedText}`}>
                  <Receipt className="h-3.5 w-3.5 text-amber-400" /> Expenses Done
                </p>
                <p className="text-base font-extrabold mt-1">
                  {formatInr(tripSummary.totalExpense)}
                </p>
                <p className={`text-[10px] ${mutedText}`}>
                  {tripSummary.expenseCount} item(s) · {tripSummary.pendingCount} pending
                </p>
              </div>
              <div
                className={`rounded-2xl border p-3 ${
                  isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <p className={`text-[11px] font-semibold flex items-center gap-1 ${mutedText}`}>
                  <IndianRupee className="h-3.5 w-3.5 text-cyan-400" /> Freight / Advance
                </p>
                <p className="text-base font-extrabold mt-1">
                  {formatInr(tripSummary.freight)}
                </p>
                <p className={`text-[10px] ${mutedText}`}>
                  Advance: {formatInr(tripSummary.advance)}
                </p>
              </div>
              <div
                className={`rounded-2xl border p-3 ${
                  isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <p className={`text-[11px] font-semibold flex items-center gap-1 ${mutedText}`}>
                  <AlertTriangle className="h-3.5 w-3.5 text-emerald-400" /> Net Trip Margin
                </p>
                <p
                  className={`text-base font-extrabold mt-1 ${
                    tripSummary.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatInr(tripSummary.netProfit)}
                </p>
                <p className={`text-[10px] ${mutedText}`}>
                  {tripSummary.reimburseOrUdhaar >= 0
                    ? `Due to driver: ${formatInr(tripSummary.reimburseOrUdhaar)}`
                    : `Leftover advance: ${formatInr(Math.abs(tripSummary.reimburseOrUdhaar))}`}
                </p>
              </div>
              <div
                className={`rounded-2xl border p-3 ${
                  isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <p className={`text-[11px] font-semibold flex items-center gap-1 ${mutedText}`}>
                  <Gauge className="h-3.5 w-3.5 text-blue-400" /> Odometer
                </p>
                <p className="text-base font-extrabold mt-1 font-mono">
                  {selectedTrip.startOdometer ?? '—'} → {selectedTrip.endOdometer ?? 'LIVE'}
                </p>
                <p className={`text-[10px] ${mutedText}`}>
                  Status: {selectedTrip.status || 'SCHEDULED'}
                </p>
              </div>
            </div>
          )}

          <TripRouteMap
            trip={selectedTrip}
            waypoints={waypoints}
            timeline={timeline}
            expenses={expenses}
            currentLocation={mapCurrentLocation}
            isNight={isNight}
            onRouteChange={handleRouteChange}
          />
        </div>
      </div>

      <section className={`${cardSurface} p-5 sm:p-6 space-y-4`}>
        <div>
          <h2 className="text-base font-bold">
            All Trip Expenses &amp; Timeline{selectedTripId ? ` · Trip #${selectedTripId}` : ''}
          </h2>
          <p className={`text-xs mt-0.5 ${mutedText}`}>
            Every expense logged on this trip, OCR receipt previews, approvals, and anomaly flags.
          </p>
        </div>

        <ExpenseTimelineTable
          expenses={expenses}
          timeline={timeline}
          tripId={selectedTripId}
          isNight={isNight}
          busyId={busyId}
          onApproveExpense={handleApproveExpense}
          onFlagEvent={handleFlagEvent}
          onMutated={() => loadTripDetails(selectedTripId)}
          onViewReceipt={(item) => setActiveReceipt(item)}
        />
      </section>

      {showCreateModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !creating && setShowCreateModal(false)}
          >
            <form
              role="dialog"
              aria-modal="true"
              onSubmit={handleCreateTrip}
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-md p-6 space-y-4`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Route className="h-5 w-5 text-cyan-400" />
                  Create &amp; Start Trip
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className={`text-xs font-semibold ${mutedText}`}>Vehicle *</label>
                <select
                  className={inputSurface}
                  value={tripForm.vehicleId}
                  onChange={(e) => setTripForm({ ...tripForm, vehicleId: e.target.value })}
                  required
                >
                  <option value="">
                    {ownerVehicles.length > 0
                      ? 'Select your vehicle'
                      : 'No vehicles found under your fleet'}
                  </option>
                  {ownerVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registrationNumber || v.vehicleNumber || `Vehicle #${v.id}`}
                      {v.model ? ` · ${v.model}` : ''}
                      {v.status ? ` (${v.status})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className={`text-xs font-semibold ${mutedText}`}>Driver *</label>
                <select
                  className={inputSurface}
                  value={tripForm.driverId}
                  onChange={(e) => setTripForm({ ...tripForm, driverId: e.target.value })}
                  required
                >
                  <option value="">
                    {ownerDrivers.length > 0
                      ? 'Select driver under your fleet'
                      : 'No drivers found under your fleet'}
                  </option>
                  {ownerDrivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name || d.fullName || d.email || `Driver #${d.id}`}
                      {d.phone ? ` · ${d.phone}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Origin</label>
                  <input
                    className={inputSurface}
                    placeholder="e.g. Dhanbad"
                    value={tripForm.origin}
                    onChange={(e) => setTripForm({ ...tripForm, origin: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Destination</label>
                  <input
                    className={inputSurface}
                    placeholder="e.g. Ranchi"
                    value={tripForm.destination}
                    onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={`text-xs font-semibold ${mutedText}`}>Freight Amount (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  className={inputSurface}
                  placeholder="e.g. 25000"
                  value={tripForm.freightAmount}
                  onChange={(e) => setTripForm({ ...tripForm, freightAmount: e.target.value })}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className={secondaryBtn}
                >
                  Cancel
                </button>
                <button type="submit" disabled={creating} className={primaryBtn}>
                  {creating ? 'Creating...' : 'Create Trip'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {editingTrip &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !savingEdit && setEditingTrip(null)}
          >
            <form
              role="dialog"
              aria-modal="true"
              onSubmit={handleUpdateTrip}
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-md p-6 space-y-4`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Pencil className="h-5 w-5 text-cyan-400" />
                  Edit Trip #{editingTrip.id}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingTrip(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Origin</label>
                  <input
                    className={inputSurface}
                    value={editForm.origin}
                    onChange={(e) => setEditForm({ ...editForm, origin: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Destination</label>
                  <input
                    className={inputSurface}
                    value={editForm.destination}
                    onChange={(e) => setEditForm({ ...editForm, destination: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Vehicle</label>
                  <select
                    className={inputSurface}
                    value={editForm.vehicleId}
                    onChange={(e) => setEditForm({ ...editForm, vehicleId: e.target.value })}
                  >
                    <option value="">Keep current</option>
                    {ownerVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.registrationNumber || v.vehicleNumber || `Vehicle #${v.id}`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Driver</label>
                  <select
                    className={inputSurface}
                    value={editForm.driverId}
                    onChange={(e) => setEditForm({ ...editForm, driverId: e.target.value })}
                  >
                    <option value="">Keep current</option>
                    {ownerDrivers.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name || d.fullName || d.email || `Driver #${d.id}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Status</label>
                  <select
                    className={inputSurface}
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  >
                    <option value="SCHEDULED">SCHEDULED</option>
                    <option value="LIVE">LIVE</option>
                    <option value="COMPLETED">COMPLETED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Advance (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    className={inputSurface}
                    value={editForm.advanceGiven}
                    onChange={(e) => setEditForm({ ...editForm, advanceGiven: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Freight (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    className={inputSurface}
                    value={editForm.freightAmount}
                    onChange={(e) => setEditForm({ ...editForm, freightAmount: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingTrip(null)}
                  className={secondaryBtn}
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingEdit} className={primaryBtn}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {deletingTrip &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !deleting && setDeletingTrip(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-sm p-6 space-y-4`}
            >
              <div className="flex items-center gap-2.5 text-rose-400">
                <Trash2 className="h-5 w-5" />
                <h3 className="font-bold text-base">Delete Trip #{deletingTrip.id}?</h3>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>
                This permanently removes Trip #{deletingTrip.id} (
                {deletingTrip.origin || 'Origin'} → {deletingTrip.destination || 'Destination'})
                and its associated trip expenses.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingTrip(null)}
                  className={secondaryBtn}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteTrip}
                  className={dangerBtn}
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {activeReceipt &&
        createPortal(
          <ReceiptModal
            receipt={activeReceipt}
            expense={activeReceipt}
            isNight={isNight}
            onClose={() => setActiveReceipt(null)}
            onApprove={
              activeReceiptId
                ? () => handleApproveExpense(activeReceiptId, { decision: 'APPROVE' })
                : undefined
            }
          />,
          document.body
        )}
    </div>
  );
}