import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Truck,
  Plus,
  Pencil,
  Trash2,
  Fuel,
  Upload,
  RefreshCw,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Gauge,
  Droplets,
  Image as ImageIcon,
  Maximize2,
} from 'lucide-react';
import { fetchMediaBlob, ownerApi, resolveApiUrl } from '../../api/client';
import { useTheme } from '../../context/ThemeContext';

const EMPTY_FORM = {
  registrationNumber: '',
  model: '',
  status: 'NOT_ASSIGNED',
  fastagBalance: '',
  expectedMileageKmpl: '',
  tankCapacityLiters: '',
  preferredLanguage: 'ENGLISH',
  insuranceExpiryDate: '',
  permitExpiryDate: '',
  pucExpiryDate: '',
};

const LANGUAGE_OPTIONS = [
  'ENGLISH',
  'HINDI',
  'BENGALI',
  'MARATHI',
  'TAMIL',
  'TELUGU',
  'KANNADA',
  'GUJARATI',
  'PUNJABI',
];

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

function normalizeVehicles(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.content)) return payload.content;
  if (Array.isArray(payload?.vehicles)) return payload.vehicles;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function getVehicleId(v) {
  return v?.id ?? v?.vehicleId ?? null;
}

function toDateInputValue(val) {
  if (!val) return '';
  const str = String(val).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function formatShortDate(val) {
  const iso = toDateInputValue(val);
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

function getVehiclePhotoSource(v) {
  return (
    v?.photoUrl ||
    v?.photo_url ||
    v?.imageUrl ||
    v?.image_url ||
    v?.photoPath ||
    v?.imagePath ||
    v?.thumbnailUrl ||
    ''
  );
}

function VehiclePhoto({
  vehicle,
  alt,
  className = 'h-52 w-full',
  isNight = true,
  onExpand,
  showExpandButton = true,
}) {
  const rawSrc = getVehiclePhotoSource(vehicle);
  const [blobUrl, setBlobUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const [loadingImg, setLoadingImg] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';

    setFailed(false);
    setBlobUrl('');

    if (!rawSrc) return undefined;

    if (rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) {
      setBlobUrl(rawSrc);
      return undefined;
    }

    setLoadingImg(true);
    const controller = new AbortController();
    fetchMediaBlob(rawSrc, { signal: controller.signal, timeoutMs: 25000 })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (!active) return;
        setBlobUrl(resolveApiUrl(rawSrc));
      })
      .finally(() => {
        if (active) setLoadingImg(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [rawSrc]);

  if (!rawSrc || failed) {
    return (
      <div
        className={`${className} rounded-2xl border border-dashed flex flex-col items-center justify-center gap-1.5 ${
          isNight
            ? 'border-white/15 bg-slate-950/60 text-slate-400'
            : 'border-slate-300 bg-slate-100/90 text-slate-500'
        }`}
      >
        <ImageIcon className="h-6 w-6 opacity-70" />
        <span className="text-[11px] font-medium">No photo uploaded</span>
      </div>
    );
  }

  return (
    <div
      className={`group relative ${className} rounded-2xl border p-2 flex items-center justify-center overflow-hidden ${
        isNight
          ? 'border-white/10 bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.12),rgba(2,6,23,0.95))]'
          : 'border-slate-200 bg-slate-100'
      }`}
    >
      {loadingImg && !blobUrl ? (
        <div
          className={`h-full w-full animate-pulse rounded-xl ${
            isNight ? 'bg-slate-800/60' : 'bg-slate-200'
          }`}
        />
      ) : (
        <img
          src={blobUrl}
          alt={alt}
          onError={() => setFailed(true)}
          onClick={() => onExpand?.(blobUrl, alt)}
          className={`h-full w-full object-contain rounded-xl transition-transform duration-300 ${
            onExpand ? 'cursor-zoom-in group-hover:scale-[1.02]' : ''
          }`}
        />
      )}
      {showExpandButton && blobUrl && onExpand && (
        <button
          type="button"
          onClick={() => onExpand(blobUrl, alt)}
          title="View full photo"
          className={`absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold backdrop-blur opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition ${
            isNight
              ? 'bg-slate-950/85 hover:bg-slate-900 border-white/15 text-slate-100'
              : 'bg-white/95 hover:bg-white border-slate-300 text-slate-800 shadow-sm'
          }`}
        >
          <Maximize2 className="h-3 w-3" /> Full view
        </button>
      )}
    </div>
  );
}

export default function OwnerVehiclesPage() {
  const { isNight } = useSafeTheme();

  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [banner, setBanner] = useState({ type: '', text: '' });

  // Lightbox for full-screen vehicle photo inspection
  const [lightbox, setLightbox] = useState(null);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState(null);
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // FASTag recharge modal
  const [fastagTarget, setFastagTarget] = useState(null);
  const [fastagAmount, setFastagAmount] = useState('');
  const [fastagRef, setFastagRef] = useState('');
  const [recharging, setRecharging] = useState(false);

  // Photo upload busy ID (card quick-upload)
  const [uploadingId, setUploadingId] = useState(null);

  useEffect(() => {
    if (!selectedPhotoFile) {
      setSelectedPhotoPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(selectedPhotoFile);
    setSelectedPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedPhotoFile]);

  const loadVehicles = useCallback(async () => {
    setLoading(true);
    try {
      const data = await ownerApi.listVehicles();
      setVehicles(normalizeVehicles(data));
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load vehicles.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVehicles();
  }, [loadVehicles]);

  const stats = useMemo(() => {
    const total = vehicles.length;
    const live = vehicles.filter((v) => String(v?.status || '').toUpperCase() === 'LIVE').length;
    const fastagTotal = vehicles.reduce(
      (sum, v) => sum + (Number(v?.fastagBalance ?? v?.fastag_balance) || 0),
      0
    );
    return { total, live, fastagTotal };
  }, [vehicles]);

  const availableStatuses = useMemo(() => {
    const set = new Set();
    vehicles.forEach((v) => {
      const s = String(v?.status || '').trim().toUpperCase();
      if (s) set.add(s);
    });
    return Array.from(set).sort();
  }, [vehicles]);

  const languageChoices = useMemo(() => {
    const set = new Set(LANGUAGE_OPTIONS);
    const current = String(form.preferredLanguage || '').trim().toUpperCase();
    if (current) set.add(current);
    vehicles.forEach((v) => {
      const lang = String(v?.preferredLanguage || v?.preferred_language || '')
        .trim()
        .toUpperCase();
      if (lang) set.add(lang);
    });
    return Array.from(set);
  }, [form.preferredLanguage, vehicles]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      const status = String(v?.status || '').toUpperCase();
      if (statusFilter !== 'ALL' && status !== statusFilter) return false;
      if (!q) return true;
      return [
        v?.registrationNumber,
        v?.registration_number,
        v?.model,
        v?.publicId,
        v?.status,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [vehicles, search, statusFilter]);

  const closeFormModal = () => {
    setFormOpen(false);
    setEditingVehicle(null);
    setSelectedPhotoFile(null);
    setSelectedPhotoPreview('');
  };

  const openCreateModal = () => {
    setEditingVehicle(null);
    setSelectedPhotoFile(null);
    setSelectedPhotoPreview('');
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEditModal = (v) => {
    setEditingVehicle(v);
    setSelectedPhotoFile(null);
    setSelectedPhotoPreview('');
    setForm({
      registrationNumber: v?.registrationNumber || v?.registration_number || '',
      model: v?.model || '',
      status: String(v?.status || 'NOT_ASSIGNED').toUpperCase(),
      fastagBalance: v?.fastagBalance ?? v?.fastag_balance ?? '',
      expectedMileageKmpl: v?.expectedMileageKmpl ?? v?.expected_mileage_kmpl ?? '',
      tankCapacityLiters: v?.tankCapacityLiters ?? v?.tank_capacity_liters ?? '',
      preferredLanguage: String(
        v?.preferredLanguage || v?.preferred_language || 'ENGLISH'
      ).toUpperCase(),
      insuranceExpiryDate: toDateInputValue(
        v?.insuranceExpiryDate || v?.insurance_expiry_date
      ),
      permitExpiryDate: toDateInputValue(
        v?.permitExpiryDate || v?.permit_expiry_date
      ),
      pucExpiryDate: toDateInputValue(v?.pucExpiryDate || v?.puc_expiry_date),
    });
    setFormOpen(true);
  };

  const uploadPhotoForVehicle = async (vehicleId, file) => {
    const fd = new FormData();
    fd.append('file', file);
    await ownerApi.uploadVehiclePhoto(vehicleId, fd);
  };

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    setSaving(true);
    setBanner({ type: '', text: '' });

    const payload = {
      registrationNumber: form.registrationNumber.trim().toUpperCase(),
      model: form.model.trim() || null,
      status: String(form.status || 'NOT_ASSIGNED').trim().toUpperCase(),
      fastagBalance: form.fastagBalance === '' ? null : Number(form.fastagBalance),
      expectedMileageKmpl:
        form.expectedMileageKmpl === '' ? null : Number(form.expectedMileageKmpl),
      tankCapacityLiters:
        form.tankCapacityLiters === '' ? null : Number(form.tankCapacityLiters),
      preferredLanguage: String(form.preferredLanguage || 'ENGLISH').trim().toUpperCase(),
      insuranceExpiryDate: form.insuranceExpiryDate || null,
      permitExpiryDate: form.permitExpiryDate || null,
      pucExpiryDate: form.pucExpiryDate || null,
    };

    try {
      let targetId = editingVehicle ? getVehicleId(editingVehicle) : null;

      if (editingVehicle) {
        await ownerApi.updateVehicle(targetId, payload);
      } else {
        const created = await ownerApi.createVehicle(payload);
        targetId = getVehicleId(created);
      }

      let photoWarning = '';
      if (selectedPhotoFile) {
        if (targetId) {
          try {
            await uploadPhotoForVehicle(targetId, selectedPhotoFile);
          } catch (photoErr) {
            photoWarning = ` Photo upload failed: ${photoErr?.message || 'timed out'}`;
          }
        } else {
          photoWarning = ' No vehicle ID returned for photo upload.';
        }
      }

      await loadVehicles();
      setBanner({
        type: photoWarning ? 'error' : 'success',
        text: `${editingVehicle ? 'Updated' : 'Added'} ${payload.registrationNumber}.${photoWarning}`,
      });
      closeFormModal();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Could not save vehicle.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = getVehicleId(deleteTarget);
    setDeleting(true);
    setBanner({ type: '', text: '' });

    try {
      await ownerApi.deleteVehicle(id);
      setVehicles((prev) => prev.filter((item) => getVehicleId(item) !== id));
      setBanner({
        type: 'success',
        text: `Deleted ${deleteTarget.registrationNumber || `vehicle #${id}`}.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to delete vehicle.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleFastagRecharge = async (e) => {
    e.preventDefault();
    if (!fastagTarget) return;
    const id = getVehicleId(fastagTarget);
    const amount = Number(fastagAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setBanner({ type: 'error', text: 'Enter a valid recharge amount.' });
      return;
    }

    setRecharging(true);
    setBanner({ type: '', text: '' });
    try {
      await ownerApi.rechargeFastag(id, {
        amount,
        reference: fastagRef.trim() || undefined,
      });
      const fresh = await ownerApi.getVehicle(id).catch(() => null);
      setVehicles((prev) =>
        prev.map((item) => {
          if (getVehicleId(item) !== id) return item;
          if (fresh && typeof fresh === 'object') return { ...item, ...fresh };
          const nextBalance = Number(item?.fastagBalance ?? item?.fastag_balance ?? 0) + amount;
          return { ...item, fastagBalance: nextBalance, fastag_balance: nextBalance };
        })
      );
      setBanner({ type: 'success', text: `Recharged FASTag by ₹${amount}.` });
      setFastagTarget(null);
      setFastagAmount('');
      setFastagRef('');
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'FASTag recharge failed.' });
    } finally {
      setRecharging(false);
    }
  };

  const handlePhotoUpload = async (vehicle, file) => {
    if (!file || !vehicle) return;
    const id = getVehicleId(vehicle);
    setUploadingId(id);
    setBanner({ type: '', text: '' });

    try {
      await uploadPhotoForVehicle(id, file);
      const fresh = await ownerApi.getVehicle(id).catch(() => null);
      if (fresh && typeof fresh === 'object') {
        setVehicles((prev) =>
          prev.map((item) => (getVehicleId(item) === id ? { ...item, ...fresh } : item))
        );
      } else {
        await loadVehicles();
      }
      setBanner({ type: 'success', text: 'Vehicle photo uploaded.' });
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Photo upload failed.' });
    } finally {
      setUploadingId(null);
    }
  };

  const existingEditPhotoUrl = editingVehicle ? getVehiclePhotoSource(editingVehicle) : '';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';
  const labelText = isNight ? 'text-slate-300' : 'text-slate-700';
  const modalSurface = isNight
    ? 'border-white/15 bg-[#111c33] text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const modalInput = isNight
    ? 'w-full rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/40'
    : 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30';
  const ghostBtn = isNight
    ? 'rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 px-3.5 py-2 font-bold transition'
    : 'rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3.5 py-2 font-bold transition';

  return (
    <div
      className={`p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6 ${
        isNight ? 'text-slate-100' : 'text-slate-900'
      }`}
    >
      {/* Header + Stats */}
      <div
        className={`rounded-3xl border p-5 sm:p-6 shadow-xl ${
          isNight
            ? 'border-white/10 bg-gradient-to-br from-[#0f1c36] via-[#0d172b] to-[#091120] text-white'
            : 'border-blue-200/80 bg-gradient-to-br from-[#0f2957] via-[#123770] to-[#1d4ed8] text-white'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-400/15 border border-cyan-300/30 text-cyan-200">
                <Truck className="h-5 w-5" />
              </span>
              Fleet Vehicles
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/85 mt-1">
              Manage registrations, FASTag balances, compliance expiries, and full-frame photos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={loadVehicles}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 px-3.5 py-2.5 text-xs font-bold text-white transition"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2.5 text-xs font-extrabold shadow-lg transition"
            >
              <Plus className="h-4 w-4" /> Add Vehicle
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <div className="rounded-2xl border border-white/15 bg-slate-950/35 px-4 py-3 backdrop-blur-sm">
            <span className="text-[11px] uppercase tracking-wider text-blue-100/75">Total Fleet</span>
            <p className="text-xl font-extrabold text-white mt-0.5">{stats.total}</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-slate-950/35 px-4 py-3 backdrop-blur-sm">
            <span className="text-[11px] uppercase tracking-wider text-blue-100/75">Live on Trip</span>
            <p className="text-xl font-extrabold text-emerald-300 mt-0.5">{stats.live}</p>
          </div>
          <div className="rounded-2xl border border-white/15 bg-slate-950/35 px-4 py-3 backdrop-blur-sm">
            <span className="text-[11px] uppercase tracking-wider text-blue-100/75">Combined FASTag</span>
            <p className="text-xl font-extrabold font-mono text-amber-300 mt-0.5">
              ₹{stats.fastagTotal.toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      </div>

      {banner.text && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-semibold ${
            banner.type === 'error'
              ? isNight
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                : 'border-rose-300 bg-rose-50 text-rose-800'
              : isNight
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {banner.type === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner({ type: '', text: '' })}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className={`h-4 w-4 absolute left-3.5 top-3 ${mutedText}`} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search registration number, model, status..."
            className={`w-full rounded-2xl border pl-10 pr-4 py-2.5 text-xs sm:text-sm focus:outline-none focus:ring-2 transition ${
              isNight
                ? 'border-white/15 bg-slate-900/80 text-white placeholder:text-slate-500 focus:ring-cyan-400/40'
                : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:ring-blue-500/30 shadow-sm'
            }`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className={`rounded-2xl border px-4 py-2.5 text-xs sm:text-sm font-semibold ${
            isNight
              ? 'border-white/15 bg-slate-900/80 text-white'
              : 'border-slate-300 bg-white text-slate-900 shadow-sm'
          }`}
        >
          <option value="ALL">All Statuses</option>
          {availableStatuses.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Vehicle Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-80 rounded-3xl border animate-pulse ${
                isNight ? 'border-white/10 bg-slate-900/50' : 'border-slate-200 bg-slate-100'
              }`}
            />
          ))}
        </div>
      ) : filteredVehicles.length === 0 ? (
        <div
          className={`rounded-3xl border p-10 text-center text-sm ${
            isNight ? 'border-white/10 bg-slate-900/50 text-slate-400' : 'border-slate-200 bg-white text-slate-500'
          }`}
        >
          No vehicles match the current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredVehicles.map((v) => {
            const id = getVehicleId(v);
            const reg = v?.registrationNumber || v?.registration_number || `Vehicle #${id}`;
            const status = String(v?.status || '').toUpperCase();
            const fastag = v?.fastagBalance ?? v?.fastag_balance;
            const mileage = v?.expectedMileageKmpl ?? v?.expected_mileage_kmpl;
            const tank = v?.tankCapacityLiters ?? v?.tank_capacity_liters;
            const insExp = formatShortDate(v?.insuranceExpiryDate || v?.insurance_expiry_date);
            const perExp = formatShortDate(v?.permitExpiryDate || v?.permit_expiry_date);
            const pucExp = formatShortDate(v?.pucExpiryDate || v?.puc_expiry_date);

            return (
              <div
                key={id ?? reg}
                className={`group rounded-3xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition ${
                  isNight
                    ? 'border-white/12 bg-gradient-to-b from-[#13203b]/95 to-[#0d1629]/95 shadow-lg hover:border-cyan-400/35'
                    : 'border-slate-200/90 bg-white shadow-sm hover:border-blue-300'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className={`text-base font-extrabold tracking-wide ${isNight ? 'text-white' : 'text-slate-900'}`}>
                        {reg}
                      </p>
                      <p className={`text-xs ${mutedText}`}>{v?.model || 'Commercial Vehicle'}</p>
                    </div>
                    {status && (
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border uppercase tracking-wider ${
                          status === 'LIVE'
                            ? isNight
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : isNight
                            ? 'bg-slate-500/15 text-slate-300 border-slate-500/35'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {status}
                      </span>
                    )}
                  </div>

                  <VehiclePhoto
                    vehicle={v}
                    alt={reg}
                    className="h-52 w-full"
                    isNight={isNight}
                    onExpand={(src, alt) => setLightbox({ src, alt })}
                  />

                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div
                      className={`rounded-xl px-2.5 py-2 border ${
                        isNight ? 'bg-slate-950/65 border-white/5 text-slate-300' : 'bg-slate-50 border-slate-200/80 text-slate-700'
                      }`}
                    >
                      <span className={`flex items-center gap-1 text-[10px] ${mutedText}`}>
                        <Fuel className="h-3 w-3 text-amber-500" /> FASTag
                      </span>
                      <span className={`font-mono font-bold mt-0.5 block ${isNight ? 'text-white' : 'text-slate-900'}`}>
                        {fastag != null ? `₹${Number(fastag).toLocaleString('en-IN')}` : '—'}
                      </span>
                    </div>
                    <div
                      className={`rounded-xl px-2.5 py-2 border ${
                        isNight ? 'bg-slate-950/65 border-white/5 text-slate-300' : 'bg-slate-50 border-slate-200/80 text-slate-700'
                      }`}
                    >
                      <span className={`flex items-center gap-1 text-[10px] ${mutedText}`}>
                        <Gauge className="h-3 w-3 text-cyan-500" /> Mileage
                      </span>
                      <span className={`font-mono font-bold mt-0.5 block ${isNight ? 'text-white' : 'text-slate-900'}`}>
                        {mileage != null ? `${mileage} km/l` : '—'}
                      </span>
                    </div>
                    <div
                      className={`rounded-xl px-2.5 py-2 border ${
                        isNight ? 'bg-slate-950/65 border-white/5 text-slate-300' : 'bg-slate-50 border-slate-200/80 text-slate-700'
                      }`}
                    >
                      <span className={`flex items-center gap-1 text-[10px] ${mutedText}`}>
                        <Droplets className="h-3 w-3 text-blue-500" /> Tank
                      </span>
                      <span className={`font-mono font-bold mt-0.5 block ${isNight ? 'text-white' : 'text-slate-900'}`}>
                        {tank != null ? `${tank} L` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className={`flex flex-wrap items-center justify-between gap-1.5 text-[10px] px-1 ${mutedText}`}>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3 opacity-70" /> Ins: {insExp}
                    </span>
                    <span>Permit: {perExp}</span>
                    <span>PUC: {pucExp}</span>
                  </div>
                </div>

                <div
                  className={`grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t ${
                    isNight ? 'border-white/10' : 'border-slate-200/80'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openEditModal(v)}
                    className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      isNight
                        ? 'bg-blue-600/20 hover:bg-blue-600/35 text-blue-200'
                        : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFastagTarget(v);
                      setFastagAmount('');
                      setFastagRef('');
                    }}
                    className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      isNight
                        ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200'
                        : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    <Fuel className="h-3.5 w-3.5" /> FASTag
                  </button>
                  <label
                    className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold cursor-pointer transition ${
                      isNight
                        ? 'bg-white/10 hover:bg-white/15 text-slate-100'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200'
                    }`}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingId === id ? '...' : 'Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingId === id}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) handlePhotoUpload(v, f);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(v)}
                    className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                      isNight
                        ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightbox &&
        createPortal(
          <div
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`relative max-w-4xl w-full rounded-3xl border p-4 sm:p-5 space-y-3 shadow-2xl ${modalSurface}`}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-extrabold">{lightbox.alt}</p>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className={`rounded-xl p-1.5 transition ${
                    isNight ? 'bg-white/10 hover:bg-white/20 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div
                className={`max-h-[75vh] w-full flex items-center justify-center overflow-hidden rounded-2xl p-2 ${
                  isNight ? 'bg-black/50' : 'bg-slate-100'
                }`}
              >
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

      {/* Create / Edit Modal */}
      {formOpen &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 overflow-y-auto">
            <div className={`w-full max-w-xl rounded-3xl border p-5 sm:p-6 space-y-4 my-auto shadow-2xl ${modalSurface}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold">
                  {editingVehicle ? 'Update Vehicle' : 'Add Vehicle'}
                </h2>
                <button type="button" onClick={closeFormModal}>
                  <X className={`h-4 w-4 ${mutedText} hover:opacity-80`} />
                </button>
              </div>
              <form onSubmit={handleSaveVehicle} className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Registration Number</label>
                    <input
                      type="text"
                      required
                      value={form.registrationNumber}
                      onChange={(e) => setForm((f) => ({ ...f, registrationNumber: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Model</label>
                    <input
                      type="text"
                      value={form.model}
                      onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Status</label>
                    <input
                      type="text"
                      value={form.status}
                      onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>FASTag Balance (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.fastagBalance}
                      onChange={(e) => setForm((f) => ({ ...f, fastagBalance: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Language</label>
                    <select
                      value={form.preferredLanguage}
                      onChange={(e) => setForm((f) => ({ ...f, preferredLanguage: e.target.value }))}
                      className={modalInput}
                    >
                      {languageChoices.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Expected Mileage (km/l)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.expectedMileageKmpl}
                      onChange={(e) => setForm((f) => ({ ...f, expectedMileageKmpl: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Tank Capacity (L)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={form.tankCapacityLiters}
                      onChange={(e) => setForm((f) => ({ ...f, tankCapacityLiters: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Insurance Expiry</label>
                    <input
                      type="date"
                      style={{ colorScheme: isNight ? 'dark' : 'light' }}
                      value={form.insuranceExpiryDate}
                      onChange={(e) => setForm((f) => ({ ...f, insuranceExpiryDate: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>Permit Expiry</label>
                    <input
                      type="date"
                      style={{ colorScheme: isNight ? 'dark' : 'light' }}
                      value={form.permitExpiryDate}
                      onChange={(e) => setForm((f) => ({ ...f, permitExpiryDate: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                  <div>
                    <label className={`block font-bold mb-1 ${labelText}`}>PUC Expiry</label>
                    <input
                      type="date"
                      style={{ colorScheme: isNight ? 'dark' : 'light' }}
                      value={form.pucExpiryDate}
                      onChange={(e) => setForm((f) => ({ ...f, pucExpiryDate: e.target.value }))}
                      className={modalInput}
                    />
                  </div>
                </div>

                <div
                  className={`space-y-2.5 rounded-2xl border p-3.5 ${
                    isNight ? 'border-white/10 bg-slate-950/60' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className={`font-bold inline-flex items-center gap-1.5 ${labelText}`}>
                      <Upload className={`h-3.5 w-3.5 ${isNight ? 'text-cyan-400' : 'text-blue-600'}`} />{' '}
                      Vehicle Photo
                    </label>
                    {selectedPhotoFile && (
                      <button
                        type="button"
                        onClick={() => setSelectedPhotoFile(null)}
                        className={`text-[11px] hover:underline ${isNight ? 'text-rose-300' : 'text-rose-600'}`}
                      >
                        Remove selected file
                      </button>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setSelectedPhotoFile(e.target.files?.[0] || null)}
                    className={`block w-full text-[11px] file:mr-3 file:rounded-xl file:border-0 file:px-3.5 file:py-1.5 file:text-xs file:font-bold ${
                      isNight
                        ? 'text-slate-300 file:bg-blue-600/25 file:text-blue-200 hover:file:bg-blue-600/35'
                        : 'text-slate-700 file:bg-blue-100 file:text-blue-800 hover:file:bg-blue-200'
                    }`}
                  />
                  {selectedPhotoPreview ? (
                    <div
                      className={`h-60 w-full rounded-2xl border p-2 flex items-center justify-center overflow-hidden ${
                        isNight ? 'border-white/10 bg-slate-950/90' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <img
                        src={selectedPhotoPreview}
                        alt="Selected vehicle preview"
                        className="h-full w-full object-contain rounded-xl"
                      />
                    </div>
                  ) : (
                    editingVehicle && (
                      <VehiclePhoto
                        vehicle={editingVehicle}
                        alt={form.registrationNumber}
                        className="h-56 w-full"
                        isNight={isNight}
                        showExpandButton={false}
                      />
                    )
                  )}
                  {!selectedPhotoPreview && !existingEditPhotoUrl && (
                    <p className={`text-[11px] ${mutedText}`}>
                      Choose an image to upload with this vehicle.
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={closeFormModal} className={ghostBtn}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2 font-bold text-white disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : editingVehicle ? 'Save Changes' : 'Create Vehicle'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Modal */}
      {deleteTarget &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
            <div className={`w-full max-w-sm rounded-3xl border p-5 space-y-4 shadow-2xl ${modalSurface}`}>
              <h2 className={`text-sm font-extrabold ${isNight ? 'text-rose-300' : 'text-rose-700'}`}>
                Delete Vehicle?
              </h2>
              <p className={`text-xs ${labelText}`}>
                Remove{' '}
                <span className="font-bold">
                  {deleteTarget.registrationNumber || `#${getVehicleId(deleteTarget)}`}
                </span>{' '}
                permanently.
              </p>
              <div className="flex justify-end gap-2 text-xs">
                <button type="button" onClick={() => setDeleteTarget(null)} className={ghostBtn}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* FASTag Modal */}
      {fastagTarget &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
            <div className={`w-full max-w-sm rounded-3xl border p-5 space-y-4 shadow-2xl ${modalSurface}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">
                  Recharge FASTag · {fastagTarget.registrationNumber}
                </h2>
                <button type="button" onClick={() => setFastagTarget(null)}>
                  <X className={`h-4 w-4 ${mutedText} hover:opacity-80`} />
                </button>
              </div>
              <form onSubmit={handleFastagRecharge} className="space-y-3 text-xs">
                <div>
                  <label className={`block font-bold mb-1 ${labelText}`}>Amount (₹)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={fastagAmount}
                    onChange={(e) => setFastagAmount(e.target.value)}
                    className={modalInput}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${labelText}`}>Reference (optional)</label>
                  <input
                    type="text"
                    value={fastagRef}
                    onChange={(e) => setFastagRef(e.target.value)}
                    className={modalInput}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setFastagTarget(null)} className={ghostBtn}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={recharging}
                    className="rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50"
                  >
                    {recharging ? 'Recharging...' : 'Recharge'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}