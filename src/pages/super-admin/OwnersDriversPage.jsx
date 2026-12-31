import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  Users,
  Truck,
  Search,
  Calendar,
  Sparkles,
  XCircle,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Plus,
  X,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  ArrowUpRight,
  CreditCard,
  Car,
} from 'lucide-react';
import { superAdminApi, apiRequest } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const IMAGE_KEYS = [
  'avatarUrl',
  'photoUrl',
  'profileImageUrl',
  'profilePictureUrl',
  'imageUrl',
  'avatar',
  'photo',
  'image',
];

function pickFirst(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of keys) {
    if (key.includes('.')) {
      const parts = key.split('.');
      let cur = obj;
      for (const p of parts) {
        cur = cur?.[p];
      }
      if (cur !== undefined && cur !== null && cur !== '') return cur;
    } else if (obj[key] !== undefined && obj[key] !== null && obj[key] !== '') {
      return obj[key];
    }
  }
  return undefined;
}

function getProfileImage(person) {
  const raw = pickFirst(person, IMAGE_KEYS);
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

function getInitials(name, fallback = 'U') {
  const clean = String(name || '').trim();
  if (!clean) return fallback;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function parseDate(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDate(raw) {
  const d = parseDate(raw);
  if (!d) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function toDateInputValue(raw) {
  const d = parseDate(raw) || new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

function getDaysForCycle(cycle) {
  return String(cycle).toUpperCase() === 'ANNUAL' ? 365 : 30;
}

function getPlanPriceForCycle(plan, cycle) {
  if (!plan) return 0;
  if (String(cycle).toUpperCase() === 'ANNUAL') {
    return plan.annualPriceInr ?? plan.monthlyPriceInr ?? 0;
  }
  return plan.monthlyPriceInr ?? 0;
}

function normalizeSubRecord(sub, planFallbackName = null) {
  if (!sub || typeof sub !== 'object') return null;
  const planName =
    pickFirst(sub, ['planName', 'plan.displayName', 'plan.planCode']) || planFallbackName || null;
  return {
    status: String(pickFirst(sub, ['status', 'subscriptionStatus']) || '').toUpperCase(),
    planName,
    startDate: pickFirst(sub, ['startedAt', 'startDate', 'validFrom']),
    endDate: pickFirst(sub, ['validUntil', 'endDate', 'expiresAt']),
    lockedPriceInr: pickFirst(sub, ['lockedPriceInr', 'customPriceInr']),
    adminNote: pickFirst(sub, ['adminNote']) || '',
  };
}

function getSubscriptionMeta(owner, overrideSub, isNight = true) {
  const ownerSubObj =
    overrideSub ||
    (owner && typeof owner.subscription === 'object' ? owner.subscription : null);

  const startRaw =
    pickFirst(ownerSubObj, ['startedAt', 'startDate', 'validFrom']) ||
    pickFirst(owner, [
      'subscriptionStartDate',
      'subscriptionStartedAt',
      'subStartDate',
      'startDate',
      'validFrom',
    ]);

  const endRaw =
    pickFirst(ownerSubObj, ['validUntil', 'endDate', 'expiresAt']) ||
    pickFirst(owner, [
      'subscriptionEndDate',
      'subscriptionExpiresAt',
      'subscriptionExpiryDate',
      'subEndDate',
      'endDate',
      'expiresAt',
      'validUntil',
    ]);

  const planName =
    pickFirst(ownerSubObj, ['planName', 'plan.displayName', 'plan.planCode']) ||
    pickFirst(owner, ['planName', 'subscriptionPlanName']) ||
    null;

  const rawStatus = String(
    pickFirst(ownerSubObj, ['status', 'subscriptionStatus']) ||
      pickFirst(owner, ['subscriptionStatus', 'subStatus', 'status']) ||
      ''
  ).toUpperCase();

  const endDate = parseDate(endRaw);
  const now = Date.now();
  const daysLeft = endDate ? Math.ceil((endDate.getTime() - now) / (1000 * 60 * 60 * 24)) : null;

  let badge = {
    label: 'NO SUB',
    tone: isNight
      ? 'bg-white/10 text-slate-300 border border-white/15'
      : 'bg-slate-100 text-slate-600 border border-slate-200',
    icon: Clock,
  };
  if (rawStatus === 'CANCELLED' || rawStatus === 'CANCELED') {
    badge = {
      label: 'CANCELLED',
      tone: isNight
        ? 'bg-rose-500/15 text-rose-300 border border-rose-400/25'
        : 'bg-rose-50 text-rose-700 border border-rose-200',
      icon: XCircle,
    };
  } else if (daysLeft !== null && daysLeft < 0) {
    badge = {
      label: 'EXPIRED',
      tone: isNight
        ? 'bg-red-500/15 text-red-300 border border-red-400/25'
        : 'bg-red-50 text-red-700 border border-red-200',
      icon: AlertTriangle,
    };
  } else if (rawStatus === 'TRIAL') {
    badge = {
      label: 'TRIAL',
      tone: isNight
        ? 'bg-amber-500/15 text-amber-300 border border-amber-400/25'
        : 'bg-amber-50 text-amber-700 border border-amber-200',
      icon: Clock,
    };
  } else if (daysLeft !== null && daysLeft <= 7) {
    badge = {
      label: 'EXPIRING',
      tone: isNight
        ? 'bg-orange-500/15 text-orange-300 border border-orange-400/25'
        : 'bg-orange-50 text-orange-700 border border-orange-200',
      icon: AlertTriangle,
    };
  } else if (rawStatus === 'ACTIVE' || endDate) {
    badge = {
      label: 'ACTIVE',
      tone: isNight
        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
        : 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      icon: CheckCircle2,
    };
  }

  return {
    startLabel: formatDate(startRaw),
    endLabel: formatDate(endRaw),
    planName,
    daysLeft,
    badge,
  };
}

function Avatar({ person, size = 'md', tone = 'blue', isNight = true }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = getProfileImage(person);
  const showImage = Boolean(src) && !imgFailed;

  const sizeClass =
    size === 'xl'
      ? 'h-20 w-20 text-xl rounded-2xl'
      : size === 'lg'
      ? 'h-12 w-12 text-sm rounded-xl'
      : 'h-9 w-9 text-xs rounded-xl';

  const toneClass =
    tone === 'emerald'
      ? 'from-emerald-500 to-teal-600 text-white'
      : 'from-blue-600 to-indigo-600 text-white';

  const ringClass = isNight ? 'ring-white/25' : 'ring-white';

  if (showImage) {
    return (
      <img
        src={src}
        alt={person?.name || 'Profile'}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-cover ring-2 ${ringClass} shadow-sm shrink-0 bg-slate-800`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} bg-gradient-to-br ${toneClass} font-extrabold flex items-center justify-center ring-2 ${ringClass} shadow-sm shrink-0`}
    >
      {getInitials(person?.name, tone === 'emerald' ? 'DR' : 'OW')}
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

  try {
    const ctx = useTheme();
    if (ctx) return ctx;
  } catch {
    // Fallback when rendered outside ThemeProvider
  }

  return { isNight: localNight };
}

export default function OwnersDriversPage() {
  const { showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [owners, setOwners] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [plans, setPlans] = useState([]);
  const [subscriptionsByOwner, setSubscriptionsByOwner] = useState({});
  const [loading, setLoading] = useState(true);
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [vehiclesLoaded, setVehiclesLoaded] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('all');
  const [extendDaysMap, setExtendDaysMap] = useState({});

  const [selectedProfile, setSelectedProfile] = useState(null);

  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subForm, setSubForm] = useState({
    ownerId: '',
    planId: '',
    billingCycle: 'MONTHLY',
    status: 'ACTIVE',
    daysValid: 30,
    startDate: toDateInputValue(new Date()),
    customPriceInr: 0,
    adminNote: 'Added by Super Admin',
  });

  const [grantForm, setGrantForm] = useState({
    ownerId: '',
    planId: '',
    daysValid: 30,
    customPriceInr: 0,
    adminNote: 'Super Admin manual grant',
  });

  const loadSubscriptionsForOwners = useCallback(async (ownerList, planList) => {
    const planMap = new Map(planList.map((p) => [String(p.id), p.displayName || p.planCode]));
    const seedMap = {};

    for (const o of ownerList) {
      if (o?.subscription && typeof o.subscription === 'object') {
        seedMap[String(o.id)] = normalizeSubRecord(o.subscription);
      }
    }

    if (typeof superAdminApi.getOwnerSubscription === 'function') {
      const results = await Promise.allSettled(
        ownerList.map((o) => superAdminApi.getOwnerSubscription(o.id))
      );
      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value && typeof res.value === 'object') {
          const ownerId = String(ownerList[idx].id);
          const pid = res.value.planId ?? res.value.plan?.id;
          seedMap[ownerId] = normalizeSubRecord(res.value, planMap.get(String(pid)) || null);
        }
      });
    }

    setSubscriptionsByOwner((prev) => ({ ...prev, ...seedMap }));
  }, []);

  const loadVehicles = useCallback(async () => {
    setVehiclesLoading(true);
    try {
      let list = [];
      if (typeof superAdminApi.listVehicles === 'function') {
        list = await superAdminApi.listVehicles();
      } else {
        list = await apiRequest('/api/super-admin/vehicles').catch(() => []);
      }
      setVehicles(Array.isArray(list) ? list : []);
    } catch {
      setVehicles([]);
    } finally {
      setVehiclesLoading(false);
      setVehiclesLoaded(true);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [o, d, p] = await Promise.all([
        superAdminApi.listOwners(),
        superAdminApi.listDrivers(),
        superAdminApi.listPlans(),
      ]);
      const ownerList = Array.isArray(o) ? o : [];
      const driverList = Array.isArray(d) ? d : [];
      const planList = Array.isArray(p) ? p : [];

      setOwners(ownerList);
      setDrivers(driverList);
      setPlans(planList);

      const defaultOwnerId = ownerList[0] ? String(ownerList[0].id) : '';
      const defaultPlanId = planList[0] ? String(planList[0].id) : '';

      setGrantForm((prev) => ({
        ...prev,
        ownerId: prev.ownerId || defaultOwnerId,
        planId: prev.planId || defaultPlanId,
      }));
      setSubForm((prev) => ({
        ...prev,
        ownerId: prev.ownerId || defaultOwnerId,
        planId: prev.planId || defaultPlanId,
      }));

      await Promise.all([
        loadSubscriptionsForOwners(ownerList, planList),
        loadVehicles(),
      ]);
    } catch (err) {
      showToast(err.message || 'Failed to load owners and drivers', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, loadSubscriptionsForOwners, loadVehicles]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape' || busyId) return;
      if (subModalOpen) setSubModalOpen(false);
      else if (selectedProfile) setSelectedProfile(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busyId, subModalOpen, selectedProfile]);

  const ownerById = useMemo(() => {
    const map = {};
    for (const o of owners) {
      map[String(o.id)] = o;
    }
    return map;
  }, [owners]);

  const driverCountByOwner = useMemo(() => {
    const map = {};
    for (const d of drivers) {
      const key = String(d.ownerId ?? '');
      if (key) map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [drivers]);

  const vehicleCountByOwner = useMemo(() => {
    const map = {};
    for (const v of vehicles) {
      const ownerId = pickFirst(v, ['ownerId', 'owner.id']);
      const key = String(ownerId ?? '');
      if (key) map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [vehicles]);

  const subCounts = useMemo(() => {
    let active = 0;
    let trial = 0;
    let inactive = 0;
    for (const o of owners) {
      const label = getSubscriptionMeta(o, subscriptionsByOwner[String(o.id)], isNight).badge.label;
      if (label === 'ACTIVE' || label === 'EXPIRING') active += 1;
      else if (label === 'TRIAL') trial += 1;
      else inactive += 1;
    }
    return { active, trial, inactive };
  }, [owners, subscriptionsByOwner, isNight]);

  const filteredOwners = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return owners;
    return owners.filter((o) =>
      [o.id, o.name, o.email, o.phone, o.companyName, o.city].some((v) =>
        String(v || '').toLowerCase().includes(q)
      )
    );
  }, [owners, query]);

  const filteredDrivers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter((d) =>
      [d.id, d.name, d.email, d.phone, d.licenseNumber, d.ownerId].some((v) =>
        String(v || '').toLowerCase().includes(q)
      )
    );
  }, [drivers, query]);

  const applySubscriptionResponse = useCallback(
    (ownerId, response, fallbackPlanId, fallbackStatus, fallbackDays, fallbackStartDate, fallbackNote) => {
      const plan = plans.find((p) => String(p.id) === String(fallbackPlanId));
      const startIso = fallbackStartDate
        ? new Date(`${fallbackStartDate}T00:00:00Z`).toISOString()
        : new Date().toISOString();
      const endIso = new Date(
        new Date(startIso).getTime() + Math.max(1, Number(fallbackDays) || 30) * 86400000
      ).toISOString();

      const normalized =
        normalizeSubRecord(response, plan?.displayName || plan?.planCode || null) || {
          status: fallbackStatus || 'ACTIVE',
          planName: plan?.displayName || plan?.planCode || null,
          startDate: startIso,
          endDate: endIso,
          adminNote: fallbackNote || '',
        };

      setSubscriptionsByOwner((prev) => ({
        ...prev,
        [String(ownerId)]: normalized,
      }));
    },
    [plans]
  );

  const openAddSubscriptionModal = (owner) => {
    const selectedPlan = plans[0];
    const targetOwnerId = owner
      ? String(owner.id)
      : grantForm.ownerId || (owners[0] ? String(owners[0].id) : '');
    const defaultCycle = 'MONTHLY';
    setSubForm({
      ownerId: targetOwnerId,
      planId: selectedPlan ? String(selectedPlan.id) : '',
      billingCycle: defaultCycle,
      status: 'ACTIVE',
      daysValid: getDaysForCycle(defaultCycle),
      startDate: toDateInputValue(new Date()),
      customPriceInr: getPlanPriceForCycle(selectedPlan, defaultCycle),
      adminNote: owner ? `Subscription added for ${owner.name || `#${owner.id}`}` : 'Added by Super Admin',
    });
    setSubModalOpen(true);
  };

  const handleSaveSubscriptionModal = async (e) => {
    e.preventDefault();
    if (!subForm.ownerId || !subForm.planId) {
      showToast('Select both an owner and a plan', 'error');
      return;
    }
    setBusyId('modal-sub');
    try {
      const ownerId = Number(subForm.ownerId);
      const planId = Number(subForm.planId);
      const daysValid = Math.max(1, Number(subForm.daysValid) || getDaysForCycle(subForm.billingCycle));
      const customPriceInr = Math.max(0, Number(subForm.customPriceInr) || 0);

      let resp = null;
      if (typeof superAdminApi.grantSubscription === 'function') {
        resp = await superAdminApi.grantSubscription({
          ownerId,
          planId,
          billingCycle: subForm.billingCycle,
          daysValid,
          status: subForm.status,
          customPriceInr,
          adminNote: subForm.adminNote,
        });
      } else if (typeof superAdminApi.updateSubscription === 'function') {
        const startInstant = new Date(`${subForm.startDate}T00:00:00Z`).toISOString();
        const endInstant = new Date(
          new Date(`${subForm.startDate}T00:00:00Z`).getTime() + daysValid * 86400000
        ).toISOString();
        resp = await superAdminApi.updateSubscription(ownerId, {
          planId,
          status: subForm.status,
          startDate: startInstant,
          endDate: endInstant,
          customPriceInr,
          adminNote: subForm.adminNote,
        });
      } else {
        throw new Error('Subscription grant/update API is not configured in src/api/client.js');
      }

      applySubscriptionResponse(
        ownerId,
        resp,
        planId,
        subForm.status,
        daysValid,
        subForm.startDate,
        subForm.adminNote
      );
      showToast(`Subscription updated for Owner #${ownerId}`);
      setSubModalOpen(false);
    } catch (err) {
      showToast(err.message || 'Failed to add subscription', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleGrant = async (e) => {
    e.preventDefault();
    setBusyId('grant');
    try {
      const ownerId = Number(grantForm.ownerId);
      const planId = Number(grantForm.planId);
      const daysValid = Number(grantForm.daysValid);
      const resp = await superAdminApi.grantSubscription({
        ownerId,
        planId,
        billingCycle: 'MANUAL_GRANT',
        daysValid,
        status: 'ACTIVE',
        customPriceInr: Number(grantForm.customPriceInr),
        adminNote: grantForm.adminNote,
      });
      applySubscriptionResponse(
        ownerId,
        resp,
        planId,
        'ACTIVE',
        daysValid,
        toDateInputValue(new Date()),
        grantForm.adminNote
      );
      showToast(`Granted ${daysValid}d subscription to Owner #${ownerId}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleExtend = async (ownerId) => {
    const days = Number(extendDaysMap[ownerId] || 15);
    setBusyId(`extend-${ownerId}`);
    try {
      const resp = await superAdminApi.extendSubscription(ownerId, {
        days,
        adminNote: 'Goodwill extension',
      });
      const existing = subscriptionsByOwner[String(ownerId)];
      const baseMs = parseDate(existing?.endDate)?.getTime() || Date.now();
      const nextEnd = new Date(Math.max(baseMs, Date.now()) + days * 86400000).toISOString();
      const normalized = normalizeSubRecord(resp, existing?.planName || null) || {
        ...(existing || {}),
        status: 'ACTIVE',
        endDate: nextEnd,
      };
      setSubscriptionsByOwner((prev) => ({ ...prev, [String(ownerId)]: normalized }));
      showToast(`Extended Owner #${ownerId} by ${days} days`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (ownerId) => {
    setBusyId(`cancel-${ownerId}`);
    try {
      const resp = await superAdminApi.cancelSubscription(ownerId, {
        reason: 'Cancelled by Super Admin',
      });
      const existing = subscriptionsByOwner[String(ownerId)];
      const normalized = normalizeSubRecord(resp, existing?.planName || null) || {
        ...(existing || {}),
        status: 'CANCELLED',
      };
      setSubscriptionsByOwner((prev) => ({ ...prev, [String(ownerId)]: normalized }));
      showToast(`Cancelled subscription for Owner #${ownerId}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const selectedOwnerDrivers = useMemo(() => {
    if (!selectedProfile || selectedProfile.role !== 'owner') return [];
    return drivers.filter((d) => String(d.ownerId) === String(selectedProfile.data.id));
  }, [selectedProfile, drivers]);

  const selectedOwnerVehicles = useMemo(() => {
    if (!selectedProfile || selectedProfile.role !== 'owner') return [];
    const ownerId = String(selectedProfile.data.id);
    return vehicles.filter((v) => String(pickFirst(v, ['ownerId', 'owner.id']) ?? '') === ownerId);
  }, [selectedProfile, vehicles]);

  const selectedDriverOwner = useMemo(() => {
    if (!selectedProfile || selectedProfile.role !== 'driver') return null;
    return ownerById[String(selectedProfile.data.ownerId)] || null;
  }, [selectedProfile, ownerById]);

  const extraFields = useMemo(() => {
    const data = selectedProfile?.data;
    if (!data || typeof data !== 'object') return [];
    const skip = new Set([
      'id',
      'name',
      'email',
      'phone',
      'role',
      'password',
      'passwordHash',
      'subscription',
      ...IMAGE_KEYS,
    ]);
    return Object.entries(data).filter(
      ([k, v]) => !skip.has(k) && v !== null && v !== undefined && typeof v !== 'object'
    );
  }, [selectedProfile]);

  const modalComputedExpiry = useMemo(() => {
    const start = parseDate(`${subForm.startDate}T00:00:00Z`) || new Date();
    const days = Math.max(1, Number(subForm.daysValid) || 1);
    return formatDate(new Date(start.getTime() + days * 86400000));
  }, [subForm.startDate, subForm.daysValid]);

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/75 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100'
    : 'relative rounded-3xl bg-white/80 backdrop-blur-2xl border border-white/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-900';

  const inputSurface = isNight
    ? 'w-full rounded-xl bg-slate-950/60 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition'
    : 'w-full rounded-xl bg-white/90 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35 transition';

  const secondaryBtn = isNight
    ? 'inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/15 px-3.5 py-2 text-xs font-semibold transition'
    : 'inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 text-xs font-semibold shadow-sm transition';

  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white font-bold text-sm px-4 py-2.5 shadow-[0_10px_28px_rgba(37,99,235,0.38)] transition disabled:opacity-60';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="relative space-y-6">
      {/* Ambient Mirror Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -top-36 -left-32 h-[420px] w-[420px] rounded-full blur-[125px] ${
            isNight ? 'bg-blue-600/15' : 'bg-blue-400/20'
          }`}
        />
        <div
          className={`absolute bottom-[-140px] right-[12%] h-[420px] w-[420px] rounded-full blur-[130px] ${
            isNight ? 'bg-cyan-500/12' : 'bg-cyan-300/25'
          }`}
        />
      </div>

      {/* Header Banner */}
      <div className="relative z-10 overflow-hidden rounded-3xl bg-gradient-to-r from-[#091324] via-[#102544] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Account & Subscription Control
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">
              Owners & Drivers
            </h1>
            <p className="text-sm text-blue-100/80 mt-1">
              Click any owner to inspect their cars, drivers, and subscription, or manage plans.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="h-4 w-4 text-blue-200 absolute left-3 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, email, ID..."
                className="rounded-xl bg-white/10 backdrop-blur-md border border-white/20 pl-9 pr-3.5 py-2 text-xs text-white placeholder:text-blue-200/70 focus:outline-none focus:ring-2 focus:ring-cyan-300/50 w-full sm:w-56"
              />
            </div>
            <button
              type="button"
              onClick={() => openAddSubscriptionModal(null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-4 py-2 text-xs font-extrabold shadow-lg transition"
            >
              <Plus className="h-4 w-4" />
              Add Subscription
            </button>
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2 text-xs font-bold shadow-lg transition disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-cyan-400/20 blur-3xl" />
      </div>

      {/* KPI Strip */}
      <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`${cardSurface} p-4 flex items-center justify-between overflow-hidden`}>
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
              Total Owners
            </p>
            <p className="text-2xl font-extrabold mt-0.5">{owners.length}</p>
          </div>
          <div
            className={`h-11 w-11 rounded-2xl flex items-center justify-center ${
              isNight ? 'bg-blue-500/15 text-cyan-300 ring-1 ring-cyan-400/20' : 'bg-blue-50 text-blue-600'
            }`}
          >
            <Users className="h-5 w-5" />
          </div>
        </div>
        <div className={`${cardSurface} p-4 flex items-center justify-between overflow-hidden`}>
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
              Active Subscriptions
            </p>
            <p className={`text-2xl font-extrabold mt-0.5 ${isNight ? 'text-emerald-300' : 'text-emerald-600'}`}>
              {subCounts.active}
            </p>
          </div>
          <div
            className={`h-11 w-11 rounded-2xl flex items-center justify-center ${
              isNight ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/20' : 'bg-emerald-50 text-emerald-600'
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>
        <div className={`${cardSurface} p-4 flex items-center justify-between overflow-hidden`}>
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
              Trial / Inactive
            </p>
            <p className={`text-2xl font-extrabold mt-0.5 ${isNight ? 'text-amber-300' : 'text-amber-600'}`}>
              {subCounts.trial}
              <span className={`text-xs font-semibold ml-1.5 ${mutedText}`}>
                / {subCounts.inactive} off
              </span>
            </p>
          </div>
          <div
            className={`h-11 w-11 rounded-2xl flex items-center justify-center ${
              isNight ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/20' : 'bg-amber-50 text-amber-600'
            }`}
          >
            <Clock className="h-5 w-5" />
          </div>
        </div>
        <div className={`${cardSurface} p-4 flex items-center justify-between overflow-hidden`}>
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText}`}>
              Total Drivers
            </p>
            <p className={`text-2xl font-extrabold mt-0.5 ${isNight ? 'text-indigo-300' : 'text-indigo-600'}`}>
              {drivers.length}
            </p>
          </div>
          <div
            className={`h-11 w-11 rounded-2xl flex items-center justify-center ${
              isNight ? 'bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/20' : 'bg-indigo-50 text-indigo-600'
            }`}
          >
            <Truck className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* View Switcher */}
      <div className="relative z-10 flex flex-wrap items-center gap-2">
        {[
          { id: 'all', label: 'All Accounts' },
          { id: 'owners', label: `Owners (${filteredOwners.length})` },
          { id: 'drivers', label: `Drivers (${filteredDrivers.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === item.id
                ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white shadow-md shadow-blue-600/25'
                : isNight
                ? 'bg-white/[0.06] text-slate-300 border border-white/10 hover:bg-white/[0.12]'
                : 'bg-white/85 text-slate-600 border border-slate-200 hover:bg-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Quick Grant Subscription Panel */}
      <form onSubmit={handleGrant} className={`${cardSurface} p-5 space-y-4 overflow-hidden`}>
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm flex items-center gap-2">
            <Sparkles className={`h-4 w-4 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
            Quick Grant Manual Subscription
          </h2>
          <span className={`text-xs ${mutedText}`}>
            Starts today & calculates expiry automatically
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Owner</label>
            <select
              className={`${inputSurface} mt-1`}
              value={grantForm.ownerId}
              onChange={(e) => setGrantForm({ ...grantForm, ownerId: e.target.value })}
            >
              {owners.map((o) => (
                <option key={o.id} value={o.id} className="bg-slate-900 text-white">
                  #{o.id} · {o.name || o.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Plan</label>
            <select
              className={`${inputSurface} mt-1`}
              value={grantForm.planId}
              onChange={(e) => setGrantForm({ ...grantForm, planId: e.target.value })}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                  {p.displayName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Days Valid</label>
            <input
              type="number"
              min="1"
              className={`${inputSurface} mt-1`}
              value={grantForm.daysValid}
              onChange={(e) => setGrantForm({ ...grantForm, daysValid: e.target.value })}
            />
          </div>
          <div>
            <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Custom ₹</label>
            <input
              type="number"
              min="0"
              className={`${inputSurface} mt-1`}
              value={grantForm.customPriceInr}
              onChange={(e) => setGrantForm({ ...grantForm, customPriceInr: e.target.value })}
            />
          </div>
          <button type="submit" disabled={busyId === 'grant'} className={`${primaryBtn} h-[42px]`}>
            {busyId === 'grant' ? 'Granting...' : 'Grant Plan'}
          </button>
        </div>
      </form>

      {/* Owners Table */}
      {(tab === 'all' || tab === 'owners') && (
        <div className={`${cardSurface} overflow-hidden`}>
          <div
            className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-2 ${
              isNight ? 'border-white/10' : 'border-slate-100'
            }`}
          >
            <h2 className="font-bold text-base flex items-center gap-2">
              <Users className={`h-4 w-4 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
              All Owners ({filteredOwners.length})
            </h2>
            <span className={`text-xs flex items-center gap-1 ${mutedText}`}>
              <Calendar className="h-3.5 w-3.5" /> Start & Expiry Dates
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead
                className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText} ${
                  isNight ? 'bg-white/[0.04]' : 'bg-slate-50/90'
                }`}
              >
                <tr>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Plan & Status</th>
                  <th className="px-4 py-3">Start Date</th>
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
                {filteredOwners.map((o) => {
                  const sub = getSubscriptionMeta(o, subscriptionsByOwner[String(o.id)], isNight);
                  const BadgeIcon = sub.badge.icon;
                  const driverCount = driverCountByOwner[String(o.id)] || 0;
                  const vehicleCount = vehicleCountByOwner[String(o.id)] || 0;
                  const extDays = extendDaysMap[o.id] ?? 15;

                  return (
                    <tr
                      key={o.id}
                      className={`transition ${isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-blue-50/30'}`}
                    >
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => setSelectedProfile({ role: 'owner', data: o })}
                          className="flex items-center gap-3 text-left group"
                        >
                          <Avatar person={o} tone="blue" isNight={isNight} />
                          <div>
                            <p
                              className={`font-bold transition inline-flex items-center gap-1 ${
                                isNight ? 'group-hover:text-cyan-300' : 'group-hover:text-blue-600'
                              }`}
                            >
                              {o.name || 'Owner'}{' '}
                              <span className={`font-mono text-xs ${mutedText}`}>#{o.id}</span>
                              <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                            </p>
                            <p className={`text-[11px] ${mutedText}`}>
                              {vehicleCount} {vehicleCount === 1 ? 'vehicle' : 'vehicles'} ·{' '}
                              {driverCount} {driverCount === 1 ? 'driver' : 'drivers'}
                            </p>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-medium">{o.email}</p>
                        <p className={`text-[11px] font-mono ${mutedText}`}>{o.phone || '—'}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`inline-flex items-center gap-1 w-fit rounded-full px-2.5 py-0.5 text-[10px] font-bold ${sub.badge.tone}`}
                          >
                            <BadgeIcon className="h-3 w-3" />
                            {sub.badge.label}
                          </span>
                          {sub.planName && (
                            <span className={`text-[11px] font-medium ${mutedText}`}>
                              {sub.planName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap">
                        {sub.startLabel}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="text-xs font-semibold">{sub.endLabel}</p>
                        {sub.daysLeft !== null && (
                          <p
                            className={`text-[10px] font-semibold ${
                              sub.daysLeft < 0
                                ? isNight
                                  ? 'text-rose-300'
                                  : 'text-red-600'
                                : sub.daysLeft <= 7
                                ? isNight
                                  ? 'text-amber-300'
                                  : 'text-amber-600'
                                : isNight
                                ? 'text-emerald-300'
                                : 'text-emerald-600'
                            }`}
                          >
                            {sub.daysLeft < 0
                              ? `${Math.abs(sub.daysLeft)}d overdue`
                              : `${sub.daysLeft}d remaining`}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAddSubscriptionModal(o)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition inline-flex items-center gap-1 ${
                              isNight
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/30'
                                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                            }`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Sub
                          </button>
                          <input
                            type="number"
                            min="1"
                            aria-label={`Extend days for owner ${o.id}`}
                            value={extDays}
                            onChange={(e) =>
                              setExtendDaysMap((m) => ({ ...m, [o.id]: e.target.value }))
                            }
                            className={`w-14 rounded-lg border px-2 py-1 text-xs font-mono text-center ${
                              isNight
                                ? 'bg-slate-950/60 border-white/15 text-white'
                                : 'bg-white border-slate-200 text-slate-900'
                            }`}
                          />
                          <button
                            type="button"
                            disabled={busyId === `extend-${o.id}`}
                            onClick={() => handleExtend(o.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition disabled:opacity-50"
                          >
                            +{extDays}d
                          </button>
                          <button
                            type="button"
                            disabled={busyId === `cancel-${o.id}`}
                            onClick={() => handleCancel(o.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition disabled:opacity-50 ${
                              isNight
                                ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                                : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                            }`}
                          >
                            Cancel
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredOwners.length === 0 && (
                  <tr>
                    <td colSpan={6} className={`px-4 py-8 text-center text-sm ${mutedText}`}>
                      No matching owners found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Drivers Table */}
      {(tab === 'all' || tab === 'drivers') && (
        <div className={`${cardSurface} overflow-hidden`}>
          <div
            className={`px-5 py-4 border-b flex items-center justify-between ${
              isNight ? 'border-white/10' : 'border-slate-100'
            }`}
          >
            <h2 className="font-bold text-base flex items-center gap-2">
              <Truck className={`h-4 w-4 ${isNight ? 'text-emerald-300' : 'text-emerald-600'}`} />
              All Drivers ({filteredDrivers.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead
                className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText} ${
                  isNight ? 'bg-white/[0.04]' : 'bg-slate-50/90'
                }`}
              >
                <tr>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-right">Assigned Owner</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
                {filteredDrivers.map((d) => {
                  const assignedOwner = ownerById[String(d.ownerId)];
                  return (
                    <tr
                      key={d.id}
                      className={`transition ${isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-emerald-50/30'}`}
                    >
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => setSelectedProfile({ role: 'driver', data: d })}
                          className="flex items-center gap-3 text-left group"
                        >
                          <Avatar person={d} tone="emerald" isNight={isNight} />
                          <div>
                            <p
                              className={`font-bold transition inline-flex items-center gap-1 ${
                                isNight ? 'group-hover:text-emerald-300' : 'group-hover:text-emerald-700'
                              }`}
                            >
                              {d.name || 'Driver'}{' '}
                              <span className={`font-mono text-xs ${mutedText}`}>#{d.id}</span>
                              <ArrowUpRight className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition" />
                            </p>
                            <p className={`text-[11px] ${mutedText}`}>
                              {d.licenseNumber
                                ? `License: ${d.licenseNumber}`
                                : 'Click for full details'}
                            </p>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs font-medium">{d.email}</p>
                        <p className={`text-[11px] font-mono ${mutedText}`}>{d.phone || '—'}</p>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            assignedOwner && setSelectedProfile({ role: 'owner', data: assignedOwner })
                          }
                          disabled={!assignedOwner}
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-mono font-semibold transition disabled:opacity-70 ${
                            isNight
                              ? 'bg-blue-500/15 text-cyan-200 border border-cyan-400/25 hover:bg-blue-500/25'
                              : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                          }`}
                        >
                          Owner #{d.ownerId}
                          {assignedOwner?.name ? ` · ${assignedOwner.name}` : ''}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredDrivers.length === 0 && (
                  <tr>
                    <td colSpan={3} className={`px-4 py-8 text-center text-sm ${mutedText}`}>
                      No matching drivers found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Assign Subscription Modal */}
      {subModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !busyId && setSubModalOpen(false)}
        >
          <form
            onSubmit={handleSaveSubscriptionModal}
            onClick={(e) => e.stopPropagation()}
            className={`${cardSurface} w-full max-w-lg p-6 space-y-4`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`h-10 w-10 rounded-xl flex items-center justify-center ${
                    isNight ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base">Add Subscription to Owner</h3>
                  <p className={`text-xs ${mutedText}`}>
                    Estimated expiry: <strong>{modalComputedExpiry}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Owner</label>
                <select
                  className={`${inputSurface} mt-1`}
                  value={subForm.ownerId}
                  onChange={(e) => setSubForm({ ...subForm, ownerId: e.target.value })}
                  required
                >
                  {owners.map((o) => (
                    <option key={o.id} value={o.id} className="bg-slate-900 text-white">
                      #{o.id} · {o.name || o.email}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Plan</label>
                <select
                  className={`${inputSurface} mt-1`}
                  value={subForm.planId}
                  onChange={(e) => {
                    const nextPlanId = e.target.value;
                    const found = plans.find((p) => String(p.id) === String(nextPlanId));
                    setSubForm((prev) => ({
                      ...prev,
                      planId: nextPlanId,
                      customPriceInr: getPlanPriceForCycle(found, prev.billingCycle),
                    }));
                  }}
                  required
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                      {p.displayName} (₹{p.monthlyPriceInr}/mo)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                  Billing Cycle
                </label>
                <select
                  className={`${inputSurface} mt-1`}
                  value={subForm.billingCycle}
                  onChange={(e) => {
                    const nextCycle = e.target.value;
                    const found = plans.find((p) => String(p.id) === String(subForm.planId));
                    setSubForm((prev) => ({
                      ...prev,
                      billingCycle: nextCycle,
                      daysValid:
                        nextCycle === 'ANNUAL' || nextCycle === 'MONTHLY'
                          ? getDaysForCycle(nextCycle)
                          : prev.daysValid,
                      customPriceInr: found
                        ? getPlanPriceForCycle(found, nextCycle)
                        : prev.customPriceInr,
                    }));
                  }}
                >
                  <option value="MONTHLY" className="bg-slate-900 text-white">
                    MONTHLY (30d)
                  </option>
                  <option value="ANNUAL" className="bg-slate-900 text-white">
                    ANNUAL (365d)
                  </option>
                  <option value="MANUAL_GRANT" className="bg-slate-900 text-white">
                    MANUAL_GRANT
                  </option>
                </select>
              </div>
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>Status</label>
                <select
                  className={`${inputSurface} mt-1`}
                  value={subForm.status}
                  onChange={(e) => setSubForm({ ...subForm, status: e.target.value })}
                >
                  <option value="ACTIVE" className="bg-slate-900 text-white">
                    ACTIVE
                  </option>
                  <option value="TRIAL" className="bg-slate-900 text-white">
                    TRIAL
                  </option>
                  <option value="GRACE_PERIOD" className="bg-slate-900 text-white">
                    GRACE_PERIOD
                  </option>
                </select>
              </div>
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                  Validity (Days)
                </label>
                <input
                  type="number"
                  min="1"
                  className={`${inputSurface} mt-1`}
                  value={subForm.daysValid}
                  onChange={(e) => setSubForm({ ...subForm, daysValid: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                  Start Date
                </label>
                <input
                  type="date"
                  className={`${inputSurface} mt-1`}
                  value={subForm.startDate}
                  onChange={(e) => setSubForm({ ...subForm, startDate: e.target.value })}
                />
              </div>
              <div>
                <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                  Price Locked (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  className={`${inputSurface} mt-1`}
                  value={subForm.customPriceInr}
                  onChange={(e) => setSubForm({ ...subForm, customPriceInr: e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                Admin Note
              </label>
              <input
                className={`${inputSurface} mt-1`}
                value={subForm.adminNote}
                onChange={(e) => setSubForm({ ...subForm, adminNote: e.target.value })}
                placeholder="Reason or invoice note..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyId === 'modal-sub'}
                onClick={() => setSubModalOpen(false)}
                className={secondaryBtn}
              >
                Cancel
              </button>
              <button type="submit" disabled={busyId === 'modal-sub'} className={primaryBtn}>
                {busyId === 'modal-sub' ? 'Saving...' : 'Save Subscription'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Owner / Driver Detail Drawer */}
      {selectedProfile && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex justify-end"
          onClick={() => !busyId && setSelectedProfile(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xl h-full shadow-2xl overflow-y-auto flex flex-col justify-between border-l ${
              isNight
                ? 'bg-[#0d1526]/95 border-white/10 text-slate-100'
                : 'bg-white/95 border-slate-200 text-slate-900'
            }`}
          >
            <div>
              <div className="bg-gradient-to-r from-[#0b1628] via-[#13294b] to-[#1d4ed8] p-6 text-white">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <Avatar
                      person={selectedProfile.data}
                      size="xl"
                      tone={selectedProfile.role === 'driver' ? 'emerald' : 'blue'}
                      isNight={isNight}
                    />
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                        {selectedProfile.role === 'driver' ? 'Driver Profile' : 'Owner Profile'}
                      </span>
                      <h3 className="text-xl font-extrabold mt-1.5">
                        {selectedProfile.data.name || 'Unnamed Account'}
                      </h3>
                      <p className="text-xs text-blue-100/80 font-mono">
                        ID #{selectedProfile.data.id}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedProfile(null)}
                    className="p-2 rounded-xl bg-white/10 hover:bg-white/20 transition"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div
                    className={`rounded-2xl border p-3.5 ${
                      isNight ? 'bg-white/[0.03] border-white/10' : 'border-slate-200'
                    }`}
                  >
                    <p className={`text-[10px] font-semibold uppercase flex items-center gap-1 ${mutedText}`}>
                      <Mail className="h-3.5 w-3.5" /> Email
                    </p>
                    <p className="text-sm font-semibold mt-1 break-all">
                      {selectedProfile.data.email || '—'}
                    </p>
                  </div>
                  <div
                    className={`rounded-2xl border p-3.5 ${
                      isNight ? 'bg-white/[0.03] border-white/10' : 'border-slate-200'
                    }`}
                  >
                    <p className={`text-[10px] font-semibold uppercase flex items-center gap-1 ${mutedText}`}>
                      <Phone className="h-3.5 w-3.5" /> Phone
                    </p>
                    <p className="text-sm font-semibold font-mono mt-1">
                      {selectedProfile.data.phone || '—'}
                    </p>
                  </div>
                </div>

                {selectedProfile.role === 'owner' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div
                        className={`rounded-2xl border p-3.5 ${
                          isNight
                            ? 'bg-blue-500/10 border-cyan-400/20'
                            : 'bg-blue-50/70 border-blue-100'
                        }`}
                      >
                        <p
                          className={`text-[10px] font-bold uppercase ${
                            isNight ? 'text-cyan-300' : 'text-blue-700'
                          }`}
                        >
                          Vehicles / Cars
                        </p>
                        <p className="text-2xl font-extrabold mt-0.5">
                          {selectedOwnerVehicles.length}
                        </p>
                      </div>
                      <div
                        className={`rounded-2xl border p-3.5 ${
                          isNight
                            ? 'bg-emerald-500/10 border-emerald-400/20'
                            : 'bg-emerald-50/70 border-emerald-100'
                        }`}
                      >
                        <p
                          className={`text-[10px] font-bold uppercase ${
                            isNight ? 'text-emerald-300' : 'text-emerald-700'
                          }`}
                        >
                          Assigned Drivers
                        </p>
                        <p className="text-2xl font-extrabold mt-0.5">
                          {selectedOwnerDrivers.length}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isNight ? 'bg-white/[0.03] border-white/10' : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      {(() => {
                        const meta = getSubscriptionMeta(
                          selectedProfile.data,
                          subscriptionsByOwner[String(selectedProfile.data.id)],
                          isNight
                        );
                        return (
                          <>
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold">Subscription Summary</span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${meta.badge.tone}`}
                              >
                                {meta.badge.label}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-xs">
                              <div>
                                <p className={`text-[10px] uppercase ${mutedText}`}>Plan</p>
                                <p className="font-semibold">{meta.planName || '—'}</p>
                              </div>
                              <div>
                                <p className={`text-[10px] uppercase ${mutedText}`}>Start</p>
                                <p className="font-semibold">{meta.startLabel}</p>
                              </div>
                              <div>
                                <p className={`text-[10px] uppercase ${mutedText}`}>Expiry</p>
                                <p className="font-semibold">{meta.endLabel}</p>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => openAddSubscriptionModal(selectedProfile.data)}
                                className={`${primaryBtn} !py-2 !px-3.5 text-xs`}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add / Update Subscription
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExtend(selectedProfile.data.id)}
                                className={`${secondaryBtn} !py-2 !px-3.5 text-xs`}
                              >
                                +15d Extend
                              </button>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    {/* Owner Vehicles */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4
                          className={`text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 ${mutedText}`}
                        >
                          <Car className={`h-3.5 w-3.5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
                          Vehicles / Cars ({selectedOwnerVehicles.length})
                        </h4>
                        <button
                          type="button"
                          onClick={loadVehicles}
                          disabled={vehiclesLoading}
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold hover:underline disabled:opacity-50 ${
                            isNight ? 'text-cyan-300' : 'text-blue-600'
                          }`}
                        >
                          <RefreshCw className={`h-3 w-3 ${vehiclesLoading ? 'animate-spin' : ''}`} />
                          Reload
                        </button>
                      </div>
                      {vehiclesLoading && !vehiclesLoaded ? (
                        <p
                          className={`text-xs rounded-xl border p-4 text-center ${mutedText} ${
                            isNight ? 'border-white/10' : 'border-slate-200'
                          }`}
                        >
                          Loading vehicles...
                        </p>
                      ) : selectedOwnerVehicles.length === 0 ? (
                        <p
                          className={`text-xs rounded-xl border border-dashed p-4 text-center ${mutedText} ${
                            isNight ? 'border-white/15' : 'border-slate-200'
                          }`}
                        >
                          No vehicles registered under this owner.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {selectedOwnerVehicles.map((veh) => {
                            const plate =
                              pickFirst(veh, [
                                'registrationNumber',
                                'vehicleNumber',
                                'plateNumber',
                                'number',
                              ]) || `Vehicle #${veh.id}`;
                            const model =
                              pickFirst(veh, ['model', 'vehicleModel', 'make', 'type', 'category']) ||
                              'Fleet Vehicle';
                            const status = String(pickFirst(veh, ['status', 'state']) || 'ACTIVE');
                            return (
                              <div
                                key={veh.id ?? plate}
                                className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                                  isNight
                                    ? 'bg-white/[0.03] border-white/10'
                                    : 'border-slate-200'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-mono font-extrabold truncate">{plate}</p>
                                  <p className={`text-[11px] truncate ${mutedText}`}>{model}</p>
                                </div>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                    isNight
                                      ? 'bg-white/10 text-slate-200'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {status}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Owner Drivers */}
                    <div className="space-y-2">
                      <h4
                        className={`text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 ${mutedText}`}
                      >
                        <UserCheck
                          className={`h-3.5 w-3.5 ${isNight ? 'text-emerald-300' : 'text-emerald-600'}`}
                        />
                        Assigned Drivers ({selectedOwnerDrivers.length})
                      </h4>
                      {selectedOwnerDrivers.length === 0 ? (
                        <p
                          className={`text-xs rounded-xl border border-dashed p-4 text-center ${mutedText} ${
                            isNight ? 'border-white/15' : 'border-slate-200'
                          }`}
                        >
                          No drivers assigned to this owner yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {selectedOwnerDrivers.map((drv) => (
                            <button
                              key={drv.id}
                              type="button"
                              onClick={() => setSelectedProfile({ role: 'driver', data: drv })}
                              className={`w-full flex items-center justify-between rounded-xl border p-3 transition text-left ${
                                isNight
                                  ? 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                                  : 'border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-3">
                                <Avatar person={drv} tone="emerald" isNight={isNight} />
                                <div>
                                  <p className="text-sm font-bold">{drv.name}</p>
                                  <p className={`text-xs ${mutedText}`}>{drv.email}</p>
                                </div>
                              </div>
                              <span className={`text-xs font-mono ${mutedText}`}>#{drv.id}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {selectedProfile.role === 'driver' && selectedDriverOwner && (
                  <div
                    className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                      isNight ? 'bg-white/[0.03] border-white/10' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar person={selectedDriverOwner} tone="blue" isNight={isNight} />
                      <div>
                        <p className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                          Assigned Owner
                        </p>
                        <p className="text-sm font-bold">
                          {selectedDriverOwner.name} (#{selectedDriverOwner.id})
                        </p>
                        <p className={`text-xs ${mutedText}`}>{selectedDriverOwner.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProfile({ role: 'owner', data: selectedDriverOwner })
                      }
                      className={`${secondaryBtn} !py-1.5 !px-3 text-xs`}
                    >
                      View
                    </button>
                  </div>
                )}

                {extraFields.length > 0 && (
                  <div className="space-y-2">
                    <h4 className={`text-xs font-bold uppercase tracking-wide ${mutedText}`}>
                      Additional Record Details
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {extraFields.map(([key, val]) => (
                        <div
                          key={key}
                          className={`rounded-xl border px-3 py-2 ${
                            isNight
                              ? 'bg-white/[0.03] border-white/10'
                              : 'bg-slate-50 border-slate-200/80'
                          }`}
                        >
                          <p className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                            {key}
                          </p>
                          <p className="text-xs font-semibold break-words mt-0.5">
                            {String(val)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div
              className={`p-4 border-t flex justify-end ${
                isNight ? 'border-white/10' : 'border-slate-100'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedProfile(null)}
                className={secondaryBtn}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}