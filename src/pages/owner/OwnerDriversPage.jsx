import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Users,
  Search,
  RefreshCw,
  Plus,
  Phone,
  Mail,
  Truck,
  ShieldCheck,
  Navigation,
  X,
  CheckCircle2,
  Clock,
  FileText,
  Link2,
  Pencil,
  Trash2,
  Maximize2,
  MapPin,
  Calendar,
  Activity,
  BadgeCheck,
  Copy,
  Check,
} from 'lucide-react';
import { fetchMediaBlob, ownerApi, resolveApiUrl } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

function asArray(val) {
  if (Array.isArray(val)) return val;
  if (val && Array.isArray(val.content)) return val.content;
  if (val && Array.isArray(val.items)) return val.items;
  if (val && Array.isArray(val.data)) return val.data;
  return [];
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

function isLiveTripStatus(status) {
  return ['LIVE', 'IN_PROGRESS', 'ACTIVE', 'ONGOING', 'ON_TRIP'].includes(
    String(status || '').toUpperCase()
  );
}

function getRawDriverImage(driver) {
  if (!driver) return '';
  return (
    driver.photoUrl ||
    driver.photo_url ||
    driver.avatarUrl ||
    driver.profileImageUrl ||
    driver.imageUrl ||
    driver.photo ||
    driver.avatar ||
    ''
  );
}

function getVehicleLabel(vehicle) {
  if (!vehicle) return '';
  return (
    vehicle.registrationNumber ||
    vehicle.vehicleNumber ||
    vehicle.plateNumber ||
    `Vehicle #${vehicle.id}`
  );
}

function formatDateTime(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function useResolvedMediaBlob(src) {
  const [blobUrl, setBlobUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);

  const resolved = useMemo(() => resolveApiUrl(src), [src]);

  useEffect(() => {
    let active = true;
    let createdUrl = '';
    const controller = new AbortController();

    setFailed(false);
    setBlobUrl('');

    if (!resolved) {
      setLoading(false);
      return () => controller.abort();
    }

    if (resolved.startsWith('data:') || resolved.startsWith('blob:')) {
      setBlobUrl(resolved);
      setLoading(false);
      return () => controller.abort();
    }

    setLoading(true);
    fetchMediaBlob(resolved, { signal: controller.signal, timeoutMs: 25000 })
      .then((blob) => {
        if (!active) {
          if (blob) {
            const temp = URL.createObjectURL(blob);
            URL.revokeObjectURL(temp);
          }
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch((err) => {
        if (!active || err?.name === 'AbortError') return;
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [resolved]);

  return { blobUrl, failed, loading, hasSource: Boolean(resolved) };
}

function DriverAvatar({
  src,
  name,
  sizeClass = 'h-10 w-10',
  textClass = 'text-xs',
  isNight = true,
  onExpand,
}) {
  const { blobUrl, failed, hasSource } = useResolvedMediaBlob(src);

  const initials =
    String(name || 'D')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'D';

  const fallbackClass = isNight
    ? 'bg-gradient-to-br from-blue-500/25 to-cyan-500/20 text-cyan-200 border border-cyan-400/30'
    : 'bg-gradient-to-br from-blue-100 to-cyan-50 text-blue-700 border border-blue-200';

  if (!hasSource || failed || !blobUrl) {
    return (
      <div
        className={`${sizeClass} rounded-2xl flex items-center justify-center font-extrabold shrink-0 ${textClass} ${fallbackClass}`}
      >
        {initials}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onExpand ? () => onExpand(blobUrl, name || 'Driver') : undefined}
      disabled={!onExpand}
      className={`group relative ${sizeClass} rounded-2xl overflow-hidden shrink-0 border ${
        isNight ? 'border-white/15 bg-slate-900' : 'border-slate-200 bg-slate-100'
      } ${
        onExpand
          ? 'cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-blue-500/60'
          : 'cursor-default'
      }`}
      title={onExpand ? 'View full photo' : undefined}
    >
      <img
        src={blobUrl}
        alt={name || 'Driver'}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
    </button>
  );
}

function DriverProfileBannerPhoto({ src, name, isNight = true, onExpand }) {
  const { blobUrl, failed, loading, hasSource } = useResolvedMediaBlob(src);

  const initials =
    String(name || 'D')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'D';

  if (!hasSource || failed) {
    return (
      <div
        className={`h-36 sm:h-40 w-full rounded-2xl border border-dashed flex flex-col items-center justify-center gap-1.5 ${
          isNight
            ? 'border-white/15 bg-slate-950/60 text-slate-400'
            : 'border-slate-300 bg-slate-100/90 text-slate-600'
        }`}
      >
        <div
          className={`h-14 w-14 rounded-2xl flex items-center justify-center text-lg font-extrabold border ${
            isNight
              ? 'bg-blue-500/20 border-cyan-400/30 text-cyan-200'
              : 'bg-blue-100 border-blue-200 text-blue-700'
          }`}
        >
          {initials}
        </div>
        <span className="text-xs font-medium">No profile photo uploaded</span>
      </div>
    );
  }

  return (
    <div
      className={`group relative h-48 sm:h-56 w-full rounded-2xl border p-2 flex items-center justify-center overflow-hidden ${
        isNight
          ? 'border-white/15 bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.16),rgba(2,6,23,0.95))]'
          : 'border-slate-200 bg-slate-100'
      }`}
    >
      {loading && !blobUrl ? (
        <div
          className={`h-full w-full rounded-xl animate-pulse ${
            isNight ? 'bg-slate-800/60' : 'bg-slate-200'
          }`}
        />
      ) : (
        <img
          src={blobUrl}
          alt={name || 'Driver'}
          onClick={() => onExpand?.(blobUrl, name || 'Driver')}
          className="h-full w-full object-contain rounded-xl cursor-zoom-in transition-transform duration-300 group-hover:scale-[1.02]"
        />
      )}
      {blobUrl && onExpand && (
        <button
          type="button"
          onClick={() => onExpand(blobUrl, name || 'Driver')}
          className={`absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold backdrop-blur transition ${
            isNight
              ? 'bg-slate-950/85 hover:bg-slate-900 border-white/20 text-slate-100'
              : 'bg-white/95 hover:bg-white border-slate-300 text-slate-800 shadow-sm'
          }`}
        >
          <Maximize2 className={`h-3.5 w-3.5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
          Full Photo
        </button>
      )}
    </div>
  );
}

const EMPTY_DRIVER_FORM = {
  name: '',
  email: '',
  phone: '',
  licenseNumber: '',
  password: '',
};

const EMPTY_EDIT_FORM = {
  name: '',
  email: '',
  phone: '',
  licenseNumber: '',
  active: true,
};

export default function OwnerDriversPage() {
  const { showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [trips, setTrips] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [assigningVehicleId, setAssigningVehicleId] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [copiedField, setCopiedField] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(EMPTY_DRIVER_FORM);

  const [editingDriver, setEditingDriver] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_EDIT_FORM);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingDriver, setDeletingDriver] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const copyValue = useCallback(
    async (label, value) => {
      if (!value) return;
      try {
        await navigator.clipboard.writeText(String(value));
        setCopiedField(label);
        notify(`${label} copied`, 'success');
        setTimeout(() => setCopiedField(''), 1500);
      } catch {
        notify('Unable to copy', 'info');
      }
    },
    [notify]
  );

  const loadAll = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const [drvRes, vehRes, tripRes] = await Promise.all([
          ownerApi.listDrivers().catch(() => []),
          ownerApi.listVehicles().catch(() => []),
          ownerApi.listTrips().catch(() => []),
        ]);

        setDrivers(asArray(drvRes));
        setVehicles(asArray(vehRes));
        setTrips(asArray(tripRes));
        setLastUpdated(new Date());
      } catch (err) {
        notify(err?.message || 'Failed to load drivers', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (lightbox) {
        setLightbox(null);
        return;
      }
      if (!busy) {
        setSelectedDriverId(null);
        setShowAddModal(false);
      }
      if (!savingEdit) setEditingDriver(null);
      if (!deleting) setDeletingDriver(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, savingEdit, deleting, lightbox]);

  const enrichedDrivers = useMemo(() => {
    return drivers.map((d) => {
      const driverId = String(d.id ?? '');
      const driverEmail = String(d.email || '').toLowerCase();

      const driverTrips = trips
        .filter((t) => {
          const tDriverId = String(t.driverId ?? t.driver?.id ?? '');
          const tDriverEmail = String(t.driverEmail ?? t.driver?.email ?? '').toLowerCase();
          return (
            (driverId && tDriverId === driverId) ||
            (driverEmail && tDriverEmail && tDriverEmail === driverEmail)
          );
        })
        .sort((a, b) => {
          const aTime = new Date(a.updatedAt || a.createdAt || a.startTime || 0).getTime();
          const bTime = new Date(b.updatedAt || b.createdAt || b.startTime || 0).getTime();
          return bTime - aTime;
        });

      const liveTrip = driverTrips.find((t) => isLiveTripStatus(t.status)) || null;

      const assignedVehicle =
        vehicles.find((v) => {
          const vDriverId = String(v.driverId ?? v.assignedDriverId ?? v.driver?.id ?? '');
          const liveTripVehicleId = String(liveTrip?.vehicleId ?? liveTrip?.vehicle?.id ?? '');
          return (
            (driverId && vDriverId === driverId) ||
            (d.assignedVehicleId != null && String(v.id ?? '') === String(d.assignedVehicleId)) ||
            (liveTripVehicleId && String(v.id ?? '') === liveTripVehicleId)
          );
        }) || null;

      const rawStatus = String(d.status || '').toUpperCase();
      let status = 'AVAILABLE';
      if (liveTrip || isLiveTripStatus(rawStatus)) {
        status = 'ON_TRIP';
      } else if (d.active === false || rawStatus === 'INACTIVE' || rawStatus === 'SUSPENDED') {
        status = 'INACTIVE';
      } else if (assignedVehicle || rawStatus === 'ASSIGNED') {
        status = 'ASSIGNED';
      }

      const completedTrips = driverTrips.filter((t) =>
        ['COMPLETED', 'DONE', 'FINISHED'].includes(String(t.status || '').toUpperCase())
      ).length;

      return {
        ...d,
        licenseNumber: d.licenseNumber || d.drivingLicenseNumber || '',
        status,
        liveTrip,
        driverTrips,
        totalTrips: driverTrips.length,
        completedTrips,
        assignedVehicle,
      };
    });
  }, [drivers, vehicles, trips]);

  const selectedDriver = useMemo(
    () =>
      selectedDriverId == null
        ? null
        : enrichedDrivers.find((d) => String(d.id) === String(selectedDriverId)) || null,
    [enrichedDrivers, selectedDriverId]
  );

  useEffect(() => {
    setAssigningVehicleId(
      selectedDriver?.assignedVehicle?.id ? String(selectedDriver.assignedVehicle.id) : ''
    );
  }, [selectedDriver?.id, selectedDriver?.assignedVehicle?.id]);

  const filteredDrivers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedDrivers.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      return [
        d.id,
        d.name,
        d.email,
        d.phone,
        d.licenseNumber,
        getVehicleLabel(d.assignedVehicle),
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [enrichedDrivers, search, statusFilter]);

  const stats = useMemo(() => {
    const total = enrichedDrivers.length;
    const onTrip = enrichedDrivers.filter((d) => d.status === 'ON_TRIP').length;
    const assigned = enrichedDrivers.filter(
      (d) => d.status === 'ASSIGNED' || d.status === 'ON_TRIP' || Boolean(d.assignedVehicle)
    ).length;
    const activeAccounts = enrichedDrivers.filter((d) => d.status !== 'INACTIVE').length;
    return { total, onTrip, assigned, activeAccounts };
  }, [enrichedDrivers]);

  const handleAddDriver = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) {
      notify('Name and email are required', 'error');
      return;
    }
    if (typeof ownerApi.createDriver !== 'function') {
      notify('ownerApi.createDriver is not wired in src/api/client.js yet.', 'info');
      return;
    }

    setBusy(true);
    try {
      await ownerApi.createDriver({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || null,
        licenseNumber: form.licenseNumber.trim() || null,
        drivingLicenseNumber: form.licenseNumber.trim() || null,
        password: form.password || undefined,
      });
      notify(`Driver ${form.name.trim()} added`, 'success');
      setForm(EMPTY_DRIVER_FORM);
      setShowAddModal(false);
      await loadAll(true);
    } catch (err) {
      notify(err?.message || 'Failed to add driver', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openEditDriverModal = (driver) => {
    if (!driver) return;
    setEditingDriver(driver);
    setEditForm({
      name: driver.name || '',
      email: driver.email || '',
      phone: driver.phone || '',
      licenseNumber: driver.licenseNumber || driver.drivingLicenseNumber || '',
      active: driver.active !== false && driver.status !== 'INACTIVE',
    });
  };

  const handleUpdateDriver = async (e) => {
    e.preventDefault();
    if (!editingDriver?.id) return;
    if (!editForm.name.trim()) {
      notify('Driver name is required', 'error');
      return;
    }

    setSavingEdit(true);
    try {
      const payload = {
        name: editForm.name.trim(),
        email: editForm.email.trim().toLowerCase() || undefined,
        phone: editForm.phone.trim() || null,
        licenseNumber: editForm.licenseNumber.trim() || null,
        drivingLicenseNumber: editForm.licenseNumber.trim() || null,
        active: Boolean(editForm.active),
      };

      const updated = await ownerApi.updateDriver(editingDriver.id, payload);
      const nextDriver = updated?.driver || updated;

      setDrivers((prev) =>
        prev.map((d) =>
          String(d.id) === String(editingDriver.id)
            ? {
                ...d,
                ...(nextDriver && typeof nextDriver === 'object' ? nextDriver : {}),
                name: nextDriver?.name ?? payload.name,
                email: nextDriver?.email ?? payload.email ?? d.email,
                phone: nextDriver?.phone ?? payload.phone,
                drivingLicenseNumber:
                  nextDriver?.drivingLicenseNumber ?? payload.drivingLicenseNumber,
                licenseNumber: nextDriver?.licenseNumber ?? payload.licenseNumber,
                active: nextDriver?.active ?? payload.active,
              }
            : d
        )
      );

      notify(`Driver ${payload.name} updated`, 'success');
      setEditingDriver(null);
      await loadAll(true);
    } catch (err) {
      notify(err?.message || 'Failed to update driver', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDriver = async () => {
    if (!deletingDriver?.id) return;
    const driverId = deletingDriver.id;
    setDeleting(true);
    try {
      await ownerApi.deleteDriver(driverId);
      setDrivers((prev) => prev.filter((d) => String(d.id) !== String(driverId)));
      if (String(selectedDriverId) === String(driverId)) {
        setSelectedDriverId(null);
      }
      notify(`Driver #${driverId} deleted`, 'success');
      setDeletingDriver(null);
      await loadAll(true);
    } catch (err) {
      notify(err?.message || 'Failed to delete driver', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleAssignVehicle = async () => {
    if (!selectedDriver?.id || !assigningVehicleId) return;
    if (typeof ownerApi.assignDriverVehicle !== 'function') {
      notify('ownerApi.assignDriverVehicle is not wired in src/api/client.js yet.', 'info');
      return;
    }
    setBusy(true);
    try {
      await ownerApi.assignDriverVehicle(selectedDriver.id, Number(assigningVehicleId));
      notify('Vehicle assigned to driver', 'success');
      await loadAll(true);
    } catch (err) {
      notify(err?.message || 'Failed to assign vehicle', 'error');
    } finally {
      setBusy(false);
    }
  };

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/85 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100'
    : 'relative rounded-3xl bg-white/95 backdrop-blur-2xl border border-slate-200/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] text-slate-900';

  const subtlePanel = isNight
    ? 'rounded-2xl border border-white/10 bg-slate-950/50 text-slate-200'
    : 'rounded-2xl border border-slate-200/90 bg-slate-50/90 text-slate-800';

  const inputSurface = isNight
    ? 'w-full rounded-xl bg-slate-950/60 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition'
    : 'w-full rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35 transition';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';
  const bodyText = isNight ? 'text-slate-200' : 'text-slate-800';
  const accentText = isNight ? 'text-cyan-300' : 'text-blue-700';

  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white font-bold text-xs px-4 py-2.5 shadow-[0_10px_28px_rgba(37,99,235,0.35)] transition disabled:opacity-60';

  const secondaryBtn = isNight
    ? 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/15 px-3 py-2 text-xs font-semibold transition'
    : 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-3 py-2 text-xs font-semibold shadow-sm transition';

  const dangerBtn =
    'inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs px-3 py-2 shadow-sm transition disabled:opacity-45 disabled:cursor-not-allowed';

  const statusBadge = (status) => {
    if (status === 'ON_TRIP') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
          ON TRIP
        </span>
      );
    }
    if (status === 'ASSIGNED') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
          <Truck className="h-3 w-3" />
          ASSIGNED
        </span>
      );
    }
    if (status === 'INACTIVE') {
      return (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
            isNight
              ? 'bg-white/10 text-slate-300 border-white/15'
              : 'bg-slate-200/80 text-slate-700 border-slate-300'
          }`}
        >
          INACTIVE
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
          isNight
            ? 'bg-blue-500/15 text-cyan-300 border-cyan-400/30'
            : 'bg-blue-50 text-blue-700 border-blue-200'
        }`}
      >
        <CheckCircle2 className="h-3 w-3" />
        AVAILABLE
      </span>
    );
  };

  return (
    <div className="relative space-y-6 pb-8">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Fleet Workforce
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">
              Drivers Directory
            </h1>
            <p className="text-sm text-blue-100/85 mt-1">
              Click any driver to inspect their full profile, photo, assigned truck, and trip history.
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
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white px-4 py-2 text-xs font-bold backdrop-blur-md transition"
            >
              <Plus className="h-4 w-4" />
              Add Driver
            </button>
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

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Drivers',
            value: stats.total,
            sub: 'Registered under your fleet',
            icon: Users,
            tone: isNight ? 'bg-blue-500/15 text-cyan-300' : 'bg-blue-50 text-blue-600',
          },
          {
            label: 'On Active Trip',
            value: stats.onTrip,
            sub: 'Live GPS tracking active',
            icon: Navigation,
            tone: isNight ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-600',
          },
          {
            label: 'Assigned Vehicles',
            value: stats.assigned,
            sub: 'Linked to fleet trucks',
            icon: Truck,
            tone: isNight ? 'bg-indigo-500/15 text-indigo-300' : 'bg-violet-50 text-violet-600',
          },
          {
            label: 'Active Accounts',
            value: stats.activeAccounts,
            sub: 'Eligible for trip dispatch',
            icon: BadgeCheck,
            tone: isNight ? 'bg-cyan-500/15 text-cyan-300' : 'bg-cyan-50 text-cyan-700',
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

      {/* Directory Container */}
      <div className={`${cardSurface} overflow-hidden`}>
        <div
          className={`p-4 sm:p-5 border-b flex flex-col md:flex-row md:items-center justify-between gap-3 ${
            isNight ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <div className="relative flex-1 max-w-md">
            <Search className={`h-4 w-4 absolute left-3.5 top-3 ${mutedText}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, license, vehicle..."
              className={`${inputSurface} pl-10`}
            />
          </div>

          <div
            className={`inline-flex flex-wrap rounded-xl p-1 text-xs font-semibold border ${
              isNight ? 'bg-slate-950/60 border-white/10' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {[
              { id: 'ALL', label: 'All' },
              { id: 'ON_TRIP', label: 'On Trip' },
              { id: 'ASSIGNED', label: 'Assigned' },
              { id: 'AVAILABLE', label: 'Available' },
              { id: 'INACTIVE', label: 'Inactive' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg transition ${
                  statusFilter === f.id
                    ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-sm'
                    : mutedText
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile / Tablet Card Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 lg:hidden">
          {filteredDrivers.map((d) => (
            <div
              key={d.id}
              onClick={() => setSelectedDriverId(d.id)}
              className={`cursor-pointer rounded-2xl border p-4 space-y-3 transition ${
                isNight
                  ? 'border-white/10 bg-slate-950/45 hover:border-cyan-400/40'
                  : 'border-slate-200 bg-white hover:border-blue-400'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <DriverAvatar
                    src={getRawDriverImage(d)}
                    name={d.name}
                    sizeClass="h-12 w-12"
                    textClass="text-sm"
                    isNight={isNight}
                  />
                  <div className="min-w-0">
                    <p className="font-bold truncate">{d.name || `Driver #${d.id}`}</p>
                    <p className={`text-[11px] font-mono truncate ${mutedText}`}>
                      ID #{d.id}
                      {d.licenseNumber ? ` · DL ${d.licenseNumber}` : ''}
                    </p>
                  </div>
                </div>
                {statusBadge(d.status)}
              </div>

              <div className={`text-xs space-y-1 ${mutedText}`}>
                {d.email && (
                  <p className="flex items-center gap-1.5 truncate">
                    <Mail className="h-3.5 w-3.5 shrink-0" /> {d.email}
                  </p>
                )}
                {d.phone && (
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0" /> {d.phone}
                  </p>
                )}
                <p className={`flex items-center gap-1.5 font-medium ${bodyText}`}>
                  <Truck className={`h-3.5 w-3.5 shrink-0 ${accentText}`} />
                  {d.assignedVehicle ? getVehicleLabel(d.assignedVehicle) : 'Unassigned'}
                </p>
              </div>

              <div
                onClick={(e) => e.stopPropagation()}
                className={`flex items-center justify-between gap-2 pt-2 border-t ${
                  isNight ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <span className={`text-xs font-mono ${mutedText}`}>{d.totalTrips} trips</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditDriverModal(d)}
                    className={secondaryBtn}
                    title="Edit driver"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={d.status === 'ON_TRIP'}
                    onClick={() => setDeletingDriver(d)}
                    className={dangerBtn}
                    title="Delete driver"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead
              className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText} ${
                isNight ? 'bg-white/[0.04]' : 'bg-slate-50'
              }`}
            >
              <tr>
                <th className="px-5 py-3">Driver</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Assigned Vehicle</th>
                <th className="px-4 py-3">Trips</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-200/80'}`}>
              {filteredDrivers.map((d) => (
                <tr
                  key={d.id}
                  onClick={() => setSelectedDriverId(d.id)}
                  className={`cursor-pointer transition ${
                    isNight ? 'hover:bg-white/[0.05]' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <DriverAvatar
                        src={getRawDriverImage(d)}
                        name={d.name}
                        isNight={isNight}
                      />
                      <div>
                        <p className="font-bold">{d.name || `Driver #${d.id}`}</p>
                        <p className={`text-[11px] font-mono ${mutedText}`}>
                          ID #{d.id}
                          {d.licenseNumber ? ` · DL ${d.licenseNumber}` : ''}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={`px-4 py-3.5 text-xs space-y-0.5 ${mutedText}`}>
                    {d.email && (
                      <div className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate max-w-[220px]">{d.email}</span>
                      </div>
                    )}
                    {d.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span>{d.phone}</span>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-semibold">
                    {d.assignedVehicle ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Truck className={`h-3.5 w-3.5 ${accentText}`} />
                        {getVehicleLabel(d.assignedVehicle)}
                      </span>
                    ) : (
                      <span className={mutedText}>Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-mono font-semibold">
                    {d.totalTrips}{' '}
                    <span className={`font-sans font-normal ${mutedText}`}>
                      ({d.completedTrips} done)
                    </span>
                  </td>
                  <td className="px-4 py-3.5">{statusBadge(d.status)}</td>
                  <td
                    className="px-5 py-3.5 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedDriverId(d.id)}
                        className={secondaryBtn}
                      >
                        Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditDriverModal(d)}
                        className={secondaryBtn}
                        title="Edit driver"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={d.status === 'ON_TRIP'}
                        title={
                          d.status === 'ON_TRIP'
                            ? 'Complete or reassign the active trip before deleting'
                            : 'Delete driver'
                        }
                        onClick={() => setDeletingDriver(d)}
                        className={dangerBtn}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && filteredDrivers.length === 0 && (
                <tr>
                  <td colSpan={6} className={`px-5 py-10 text-center text-sm ${mutedText}`}>
                    No matching drivers found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full Driver Profile Modal */}
      {selectedDriver &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            onClick={() => setSelectedDriverId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 my-auto`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-xl">
                      {selectedDriver.name || `Driver #${selectedDriver.id}`}
                    </h3>
                    {statusBadge(selectedDriver.status)}
                  </div>
                  <p className={`text-xs font-mono ${mutedText}`}>
                    Driver ID #{selectedDriver.id}
                    {selectedDriver.role ? ` · ${selectedDriver.role}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDriverId(null)}
                  className={`p-2 rounded-xl transition ${
                    isNight
                      ? 'text-slate-400 hover:bg-white/10 hover:text-white'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <DriverProfileBannerPhoto
                src={getRawDriverImage(selectedDriver)}
                name={selectedDriver.name}
                isNight={isNight}
                onExpand={(src, alt) => setLightbox({ src, alt })}
              />

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className={`${subtlePanel} p-3.5`}>
                  <p className={mutedText}>Total Trips</p>
                  <p className="text-xl font-extrabold mt-0.5">{selectedDriver.totalTrips}</p>
                </div>
                <div className={`${subtlePanel} p-3.5`}>
                  <p className={mutedText}>Completed</p>
                  <p
                    className={`text-xl font-extrabold mt-0.5 ${
                      isNight ? 'text-emerald-300' : 'text-emerald-700'
                    }`}
                  >
                    {selectedDriver.completedTrips}
                  </p>
                </div>
                <div className={`${subtlePanel} p-3.5`}>
                  <p className={mutedText}>Account</p>
                  <p className="text-sm font-extrabold mt-1.5">
                    {selectedDriver.status === 'INACTIVE' ? 'Inactive' : 'Active'}
                  </p>
                </div>
              </div>

              <div className={`${subtlePanel} p-4 space-y-3 text-xs`}>
                <p className={`text-[11px] font-bold uppercase tracking-wider ${accentText}`}>
                  Contact &amp; Credentials
                </p>

                <div className="flex items-center justify-between gap-2">
                  <span className={`flex items-center gap-2 truncate ${bodyText}`}>
                    <Mail className={`h-4 w-4 shrink-0 ${mutedText}`} />
                    {selectedDriver.email || '—'}
                  </span>
                  {selectedDriver.email && (
                    <button
                      type="button"
                      onClick={() => copyValue('Email', selectedDriver.email)}
                      className={`p-1.5 rounded-lg transition ${
                        isNight
                          ? 'hover:bg-white/10 text-slate-400'
                          : 'hover:bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {copiedField === 'Email' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className={`flex items-center gap-2 ${bodyText}`}>
                    <Phone className={`h-4 w-4 shrink-0 ${mutedText}`} />
                    {selectedDriver.phone || '—'}
                  </span>
                  {selectedDriver.phone && (
                    <button
                      type="button"
                      onClick={() => copyValue('Phone', selectedDriver.phone)}
                      className={`p-1.5 rounded-lg transition ${
                        isNight
                          ? 'hover:bg-white/10 text-slate-400'
                          : 'hover:bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {copiedField === 'Phone' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className={`flex items-center gap-2 ${bodyText}`}>
                    <FileText className={`h-4 w-4 shrink-0 ${mutedText}`} />
                    License: {selectedDriver.licenseNumber || 'Not provided'}
                  </span>
                  {selectedDriver.licenseNumber && (
                    <button
                      type="button"
                      onClick={() => copyValue('License', selectedDriver.licenseNumber)}
                      className={`p-1.5 rounded-lg transition ${
                        isNight
                          ? 'hover:bg-white/10 text-slate-400'
                          : 'hover:bg-slate-200/80 text-slate-600'
                      }`}
                    >
                      {copiedField === 'License' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div
                  className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${
                    isNight ? 'border-white/10 text-slate-300' : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Truck className={`h-4 w-4 shrink-0 ${accentText}`} />
                    Vehicle:{' '}
                    <strong className={isNight ? 'text-white' : 'text-slate-900'}>
                      {getVehicleLabel(selectedDriver.assignedVehicle) || 'Unassigned'}
                    </strong>
                    {selectedDriver.assignedVehicle?.model
                      ? ` · ${selectedDriver.assignedVehicle.model}`
                      : ''}
                  </span>
                  {selectedDriver.createdAt && (
                    <span className={`flex items-center gap-1 text-[11px] ${mutedText}`}>
                      <Calendar className="h-3.5 w-3.5" />
                      Joined {formatDateTime(selectedDriver.createdAt)}
                    </span>
                  )}
                </div>

                {selectedDriver.liveTrip && (
                  <div
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                      isNight
                        ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Activity className="h-4 w-4" />
                      Active Trip #{selectedDriver.liveTrip.id}
                    </span>
                    <span className="text-[11px]">
                      {selectedDriver.liveTrip.origin || 'Origin'} →{' '}
                      {selectedDriver.liveTrip.destination || 'Destination'}
                    </span>
                  </div>
                )}
              </div>

              {/* Recent Trips */}
              <div className="space-y-2">
                <p className={`text-xs font-bold uppercase tracking-wider ${mutedText}`}>
                  Recent Trips ({selectedDriver.driverTrips.length})
                </p>
                {selectedDriver.driverTrips.length === 0 ? (
                  <div className={`${subtlePanel} border-dashed p-3.5 text-xs ${mutedText}`}>
                    No trips recorded for this driver yet.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {selectedDriver.driverTrips.slice(0, 6).map((trip) => (
                      <div
                        key={trip.id}
                        className={`${subtlePanel} px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2`}
                      >
                        <div className="min-w-0">
                          <p className="font-bold flex items-center gap-1.5">
                            <MapPin className={`h-3.5 w-3.5 shrink-0 ${accentText}`} />
                            #{trip.id} · {trip.origin || 'Origin'} → {trip.destination || 'Destination'}
                          </p>
                          <p className={`text-[11px] ${mutedText}`}>
                            {formatDateTime(trip.startTime || trip.createdAt)}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                            isNight
                              ? 'bg-white/10 border-white/15 text-slate-200'
                              : 'bg-white border-slate-300 text-slate-700'
                          }`}
                        >
                          {trip.status || 'UNKNOWN'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {typeof ownerApi.assignDriverVehicle === 'function' && vehicles.length > 0 && (
                <div
                  className={`space-y-2 pt-2 border-t ${
                    isNight ? 'border-white/10' : 'border-slate-200'
                  }`}
                >
                  <label className={`text-xs font-semibold flex items-center gap-1.5 ${mutedText}`}>
                    <Link2 className={`h-3.5 w-3.5 ${accentText}`} />
                    Assign / Reassign Vehicle
                  </label>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={assigningVehicleId}
                      onChange={(e) => setAssigningVehicleId(e.target.value)}
                      className={inputSurface}
                    >
                      <option value="">Select vehicle</option>
                      {vehicles.map((v) => (
                        <option key={v.id} value={String(v.id)}>
                          {getVehicleLabel(v)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !assigningVehicleId}
                      onClick={handleAssignVehicle}
                      className={primaryBtn}
                    >
                      Assign
                    </button>
                  </div>
                </div>
              )}

              <div
                className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${
                  isNight ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditDriverModal(selectedDriver)}
                    className={secondaryBtn}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={selectedDriver.status === 'ON_TRIP'}
                    onClick={() => setDeletingDriver(selectedDriver)}
                    className={dangerBtn}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDriverId(null)}
                  className={secondaryBtn}
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Lightbox for Full Photo */}
      {lightbox &&
        createPortal(
          <div
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[10000] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl rounded-3xl border border-slate-200/20 bg-white text-slate-900 p-4 sm:p-5 space-y-3 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-extrabold">{lightbox.alt}</p>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[75vh] w-full flex items-center justify-center rounded-2xl bg-slate-100 p-2 overflow-hidden">
                <img
                  src={lightbox.src}
                  alt={lightbox.alt}
                  className="max-h-[70vh] max-w-full object-contain rounded-xl"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Add Driver Modal */}
      {showAddModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !busy && setShowAddModal(false)}
          >
            <form
              role="dialog"
              aria-modal="true"
              onSubmit={handleAddDriver}
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-md p-6 space-y-4`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <ShieldCheck className={`h-5 w-5 ${accentText}`} />
                  Add Fleet Driver
                </h3>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className={`p-1.5 rounded-lg transition ${
                    isNight ? 'text-slate-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <input
                className={inputSurface}
                placeholder="Full Name *"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
              <input
                type="email"
                className={inputSurface}
                placeholder="Email Address *"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  className={inputSurface}
                  placeholder="Phone"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
                <input
                  className={inputSurface}
                  placeholder="License Number"
                  value={form.licenseNumber}
                  onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                />
              </div>
              <input
                type="password"
                className={inputSurface}
                placeholder="Temporary Password (optional)"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className={secondaryBtn}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={primaryBtn}>
                  {busy ? 'Adding...' : 'Add Driver'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Edit Driver Modal */}
      {editingDriver &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !savingEdit && setEditingDriver(null)}
          >
            <form
              role="dialog"
              aria-modal="true"
              onSubmit={handleUpdateDriver}
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-md p-6 space-y-4`}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Pencil className={`h-5 w-5 ${accentText}`} />
                  Edit Driver #{editingDriver.id}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingDriver(null)}
                  className={`p-1.5 rounded-lg transition ${
                    isNight ? 'text-slate-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label className={`text-xs font-semibold ${mutedText}`}>Full Name *</label>
                <input
                  className={inputSurface}
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className={`text-xs font-semibold ${mutedText}`}>Email Address</label>
                <input
                  type="email"
                  className={inputSurface}
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>Phone</label>
                  <input
                    className={inputSurface}
                    value={editForm.phone}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold ${mutedText}`}>License Number</label>
                  <input
                    className={inputSurface}
                    value={editForm.licenseNumber}
                    onChange={(e) => setEditForm({ ...editForm, licenseNumber: e.target.value })}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editForm.active}
                  onChange={(e) => setEditForm({ ...editForm, active: e.target.checked })}
                  className="rounded border-slate-400"
                />
                <span>Active account (can log in and receive trips)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDriver(null)}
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

      {/* Delete Driver Modal */}
      {deletingDriver &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => !deleting && setDeletingDriver(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className={`${cardSurface} w-full max-w-sm p-6 space-y-4`}
            >
              <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
                <Trash2 className="h-5 w-5" />
                <h3 className="font-bold text-base">Delete Driver #{deletingDriver.id}?</h3>
              </div>
              <p className={`text-xs leading-relaxed ${mutedText}`}>
                This permanently removes{' '}
                <span className={`font-semibold ${isNight ? 'text-white' : 'text-slate-900'}`}>
                  {deletingDriver.name || `Driver #${deletingDriver.id}`}
                </span>{' '}
                from your fleet.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingDriver(null)}
                  className={secondaryBtn}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteDriver}
                  className={dangerBtn}
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}