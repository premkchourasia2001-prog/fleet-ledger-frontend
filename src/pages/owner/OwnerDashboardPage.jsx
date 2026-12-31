import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  ShieldCheck,
  Tag,
  CreditCard,
  Lock,
  RefreshCw,
  Clock,
  Save,
  Camera,
  Trash2,
  User as UserIcon,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Layers,
  History,
  XCircle,
  RotateCcw,
  BadgeIndianRupee,
  Truck,
  Users,
  CalendarClock,
} from 'lucide-react';
import { ownerApi, profileApi, fetchMediaBlob } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const DAY_MS = 24 * 60 * 60 * 1000;
const REDEEMED_COUPONS_PREFIX = 'fleet_ledger_redeemed_coupons_';

const formatInr = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
};

const formatDate = (raw) => {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

function isYearlyCycle(cycle) {
  const c = String(cycle || '').toUpperCase();
  return c === 'YEARLY' || c === 'ANNUAL';
}

function getCycleDays(cycle) {
  return isYearlyCycle(cycle) ? 365 : 30;
}

function computeEndIso(startsAt, endsAt, billingCycle) {
  const startMs = startsAt ? new Date(startsAt).getTime() : NaN;
  const endMs = endsAt ? new Date(endsAt).getTime() : NaN;
  if (Number.isFinite(endMs) && (!Number.isFinite(startMs) || endMs > startMs)) {
    return new Date(endMs).toISOString();
  }
  if (Number.isFinite(startMs)) {
    return new Date(startMs + getCycleDays(billingCycle) * DAY_MS).toISOString();
  }
  return endsAt || null;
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

function asArray(val) {
  if (Array.isArray(val)) return val;
  if (val && typeof val === 'object') {
    for (const key of [
      'content',
      'items',
      'data',
      'coupons',
      'subscriptions',
      'history',
      'queuedSubscriptions',
    ]) {
      if (Array.isArray(val[key])) return val[key];
    }
  }
  return [];
}

function loadLocalRedeemedCoupons(ownerKey) {
  try {
    const raw = localStorage.getItem(`${REDEEMED_COUPONS_PREFIX}${ownerKey || 'default'}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map((c) => String(c).toUpperCase()) : []);
  } catch {
    return new Set();
  }
}

function saveLocalRedeemedCoupon(ownerKey, code) {
  if (!code) return;
  const upper = String(code).trim().toUpperCase();
  const next = loadLocalRedeemedCoupons(ownerKey);
  next.add(upper);
  try {
    localStorage.setItem(
      `${REDEEMED_COUPONS_PREFIX}${ownerKey || 'default'}`,
      JSON.stringify([...next])
    );
  } catch {
    // Ignore storage errors
  }
}

function isCouponAlreadyUsedByOwner(raw) {
  if (!raw || typeof raw !== 'object') return false;
  return Boolean(
    raw.redeemedByOwner ||
      raw.usedByOwner ||
      raw.alreadyRedeemed ||
      raw.alreadyUsed ||
      raw.usedByCurrentUser ||
      raw.redeemed
  );
}

function normalizeCoupon(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const code = raw.trim().toUpperCase();
    return code
      ? { id: code, code, remainingCount: null, discountPercent: 0, discountAmountInr: 0 }
      : null;
  }
  if (typeof raw !== 'object') return null;

  const code = String(raw.code ?? raw.couponCode ?? raw.promoCode ?? raw.name ?? '')
    .trim()
    .toUpperCase();
  if (!code) return null;

  const explicitRemaining =
    raw.remainingCount ??
    raw.remainingUses ??
    raw.usageLimitRemaining ??
    raw.availableCount ??
    raw.quantity ??
    null;

  const maxUses = raw.maxTotalUses ?? raw.maxRedemptions ?? raw.usageLimit ?? raw.maxUses ?? null;
  const usedUses = raw.usedCount ?? raw.redeemedCount ?? raw.timesUsed ?? null;

  let remainingCount = null;
  if (explicitRemaining !== null && explicitRemaining !== undefined) {
    remainingCount = Number(explicitRemaining);
  } else if (maxUses !== null && maxUses !== undefined) {
    remainingCount = Number(maxUses) - Number(usedUses || 0);
  }

  const discountPercent = Number(
    raw.discountPercent ?? raw.discountPercentage ?? raw.percentOff ?? 0
  );
  const discountAmountInr = Number(
    raw.discountAmountInr ?? raw.discountInr ?? raw.flatDiscountInr ?? raw.amountOff ?? 0
  );

  return {
    ...raw,
    id: raw.id ?? code,
    code,
    remainingCount: Number.isFinite(remainingCount) ? remainingCount : null,
    discountPercent: Number.isFinite(discountPercent) && discountPercent > 0 ? discountPercent : 0,
    discountAmountInr:
      Number.isFinite(discountAmountInr) && discountAmountInr > 0 ? discountAmountInr : 0,
    description: raw.description ?? raw.title ?? null,
    expiresAt: raw.expiresAt ?? raw.validUntil ?? null,
  };
}

function normalizeRefundStatus(item) {
  const raw = String(
    item?.refundStatus ?? item?.refund?.status ?? (item?.refunded ? 'REFUNDED' : '')
  )
    .trim()
    .toUpperCase();

  if (!raw || raw === 'NONE' || raw === 'NOT_APPLICABLE') return null;
  if (raw === 'PROCESSED' || raw === 'COMPLETED' || raw === 'SUCCESS' || raw === 'REFUNDED') {
    return 'REFUNDED';
  }
  if (raw === 'INITIATED' || raw === 'PROCESSING' || raw === 'PENDING') {
    return 'PROCESSING';
  }
  if (raw === 'FAILED' || raw === 'REJECTED') {
    return 'FAILED';
  }
  return raw;
}

function normalizePlanRecord(item, index = 0) {
  const planObj = item?.plan && typeof item.plan === 'object' ? item.plan : item || {};
  const rawStatus = String(
    item?.status ?? item?.subscriptionStatus ?? item?.state ?? 'UNKNOWN'
  ).toUpperCase();

  const billingCycle = String(item?.billingCycle ?? item?.cycle ?? 'MONTHLY').toUpperCase();
  const startsAt =
    item?.startsAt ?? item?.validFrom ?? item?.startDate ?? item?.effectiveFrom ?? null;
  const rawEndsAt =
    item?.endsAt ?? item?.validUntil ?? item?.expiresAt ?? item?.endDate ?? null;
  const endsAt = computeEndIso(startsAt, rawEndsAt, billingCycle);

  const refundStatus = normalizeRefundStatus(item);
  const refundAmountInr =
    item?.refundAmountInr ?? item?.refund?.amountInr ?? item?.refundAmount ?? null;
  const refundId = item?.refundId ?? item?.refund?.id ?? item?.razorpayRefundId ?? null;

  return {
    id: item?.id ?? item?.subscriptionId ?? `${planObj.id ?? 'plan'}-${index}`,
    subscriptionId: item?.subscriptionId ?? item?.id ?? null,
    planId: planObj.id ?? item?.planId ?? null,
    name: planObj.displayName || planObj.name || item?.planName || 'Subscription Plan',
    billingCycle,
    status: rawStatus,
    startsAt,
    endsAt,
    amountPaidInr: item?.amountPaidInr ?? item?.amountInr ?? item?.payableAmountInr ?? null,
    couponCode: item?.couponCode ? String(item.couponCode).toUpperCase() : null,
    maxVehicles: planObj.maxVehicles ?? item?.maxVehicles ?? null,
    maxDrivers: planObj.maxDrivers ?? item?.maxDrivers ?? null,
    orderId: item?.razorpayOrderId ?? item?.orderId ?? null,
    createdAt: item?.createdAt ?? startsAt ?? null,
    refundStatus,
    refundAmountInr: refundAmountInr != null ? Number(refundAmountInr) : null,
    refundId,
    refundUpdatedAt: item?.refundUpdatedAt ?? item?.refund?.updatedAt ?? item?.cancelledAt ?? null,
  };
}

function compactQueuedTimeline(records, activeSub) {
  const isQueuedStatus = (st) => st === 'QUEUED' || st === 'PENDING' || st === 'SCHEDULED';
  const isActiveStatus = (st) => st === 'ACTIVE' || st === 'TRIAL';

  const activeEndMs = (() => {
    const candidates = [
      activeSub?.endsAt,
      activeSub?.validUntil,
      ...records.filter((r) => isActiveStatus(r.status)).map((r) => r.endsAt),
    ]
      .map((d) => (d ? new Date(d).getTime() : NaN))
      .filter((t) => Number.isFinite(t));
    return candidates.length > 0 ? Math.max(...candidates) : Date.now();
  })();

  const queuedRows = records
    .filter((r) => isQueuedStatus(r.status))
    .sort((a, b) => {
      const aStart = a.startsAt ? new Date(a.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bStart = b.startsAt ? new Date(b.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
      if (aStart !== bStart) return aStart - bStart;
      const aCreated = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bCreated = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (aCreated !== bCreated) return aCreated - bCreated;
      return String(a.id).localeCompare(String(b.id));
    });

  let cursorMs = Math.max(activeEndMs, Date.now());
  const shiftedByKey = new Map();

  for (const q of queuedRows) {
    const sMs = q.startsAt ? new Date(q.startsAt).getTime() : NaN;
    const eMs = q.endsAt ? new Date(q.endsAt).getTime() : NaN;
    const durationMs =
      Number.isFinite(sMs) && Number.isFinite(eMs) && eMs > sMs
        ? eMs - sMs
        : getCycleDays(q.billingCycle) * DAY_MS;

    const nextStartMs = cursorMs;
    const nextEndMs = nextStartMs + durationMs;
    cursorMs = nextEndMs;

    shiftedByKey.set(String(q.subscriptionId ?? q.id), {
      startsAt: new Date(nextStartMs).toISOString(),
      endsAt: new Date(nextEndMs).toISOString(),
    });
  }

  return records.map((r) => {
    if (!isQueuedStatus(r.status)) return r;
    const shifted = shiftedByKey.get(String(r.subscriptionId ?? r.id));
    return shifted ? { ...r, startsAt: shifted.startsAt, endsAt: shifted.endsAt } : r;
  });
}

function AuthenticatedAvatar({ photoUrl, name, isNight }) {
  const [blobSrc, setBlobSrc] = useState('');

  useEffect(() => {
    let active = true;
    let objectUrl = '';

    if (!photoUrl) {
      setBlobSrc('');
      return undefined;
    }

    fetchMediaBlob(photoUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobSrc(objectUrl);
      })
      .catch(() => {
        if (active) setBlobSrc('');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoUrl]);

  const initial = (name || 'O').trim().charAt(0).toUpperCase();

  if (blobSrc) {
    return (
      <img
        src={blobSrc}
        alt={name || 'Owner avatar'}
        className="h-16 w-16 rounded-2xl object-cover ring-2 ring-cyan-400/50 shadow-lg shrink-0"
      />
    );
  }

  return (
    <div
      className={`h-16 w-16 rounded-2xl flex items-center justify-center text-xl font-extrabold shrink-0 ${
        isNight
          ? 'bg-gradient-to-br from-blue-500/30 to-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
          : 'bg-gradient-to-br from-blue-100 to-cyan-50 text-blue-700 ring-1 ring-blue-200'
      }`}
    >
      {initial}
    </div>
  );
}

function RefundBadge({ status, amountInr, isNight }) {
  if (!status) return null;

  const styles =
    status === 'REFUNDED'
      ? isNight
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : status === 'PROCESSING'
      ? isNight
        ? 'bg-sky-500/15 text-sky-300 border-sky-400/35'
        : 'bg-sky-50 text-sky-700 border-sky-200'
      : isNight
      ? 'bg-rose-500/15 text-rose-300 border-rose-400/35'
      : 'bg-rose-50 text-rose-700 border-rose-200';

  const label =
    status === 'REFUNDED'
      ? `Refunded${amountInr ? ` · ${formatInr(amountInr)}` : ''}`
      : status === 'PROCESSING'
      ? `Refund Processing${amountInr ? ` · ${formatInr(amountInr)}` : ''}`
      : `Refund ${status}`;

  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${styles}`}>
      <RotateCcw className="h-2.5 w-2.5" />
      {label}
    </span>
  );
}

export default function OwnerDashboardPage() {
  const { user, showToast, updateUser } = useAuth();
  const { isNight } = useSafeTheme();

  const [profile, setProfile] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [subscriptionHistory, setSubscriptionHistory] = useState([]);
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [vehicleCount, setVehicleCount] = useState(0);

  const [billingCycle, setBillingCycle] = useState('MONTHLY');
  const [couponCode, setCouponCode] = useState('');
  const [couponPreview, setCouponPreview] = useState({});
  const [billingBusyId, setBillingBusyId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [checkingRefundId, setCheckingRefundId] = useState(null);
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [planTab, setPlanTab] = useState('ALL');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);

  const historyRef = useRef([]);
  historyRef.current = subscriptionHistory;
  const loadSeqRef = useRef(0);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const ownerKey = String(profile?.id ?? user?.id ?? user?.email ?? 'default');

  const hideCouponForOwner = useCallback(
    (codeToRemove, markRedeemed = false) => {
      const target = String(codeToRemove || '').trim().toUpperCase();
      if (!target) return;
      if (markRedeemed) {
        saveLocalRedeemedCoupon(ownerKey, target);
      }
      setAvailableCoupons((prev) => prev.filter((c) => c.code !== target));
      setCouponCode((prev) => (prev === target ? '' : prev));
      setCouponPreview({});
    },
    [ownerKey]
  );

  const loadAll = useCallback(
    async (isManual = false) => {
      const seq = ++loadSeqRef.current;
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const historyFetcher =
          typeof ownerApi.getSubscriptionHistory === 'function'
            ? ownerApi.getSubscriptionHistory().catch(() => [])
            : Promise.resolve([]);

        const [profRes, subRes, historyRes, plansRes, vehRes, couponsRes] = await Promise.all([
          profileApi.get().catch(() => null),
          ownerApi.getSubscription().catch(() => null),
          historyFetcher,
          ownerApi.getBillingPlans().catch(() => []),
          ownerApi.listVehicles().catch(() => []),
          ownerApi.getCoupons().catch(() => []),
        ]);

        if (seq !== loadSeqRef.current) return;

        const effectiveProfile = profRes || user || {};
        setProfile(effectiveProfile);
        setNameInput(effectiveProfile?.name || '');
        setPhoneInput(effectiveProfile?.phone || '');

        const currentSub = subRes && typeof subRes === 'object' ? subRes : null;
        setSubscription(currentSub);

        const rawHistory = asArray(historyRes);
        const rawQueued = asArray(currentSub?.queuedSubscriptions || currentSub?.queue || []);
        const combinedHistory = [...rawQueued, ...rawHistory].map(normalizePlanRecord);

        const dedupedById = new Map();
        for (const item of combinedHistory) {
          const key = String(item.subscriptionId ?? item.id);
          if (!dedupedById.has(key)) {
            dedupedById.set(key, item);
          }
        }

        const compacted = compactQueuedTimeline([...dedupedById.values()], currentSub);
        setSubscriptionHistory(compacted);

        setPlans(asArray(plansRes));
        setVehicleCount(asArray(vehRes).length);

        const resolvedOwnerKey = String(
          effectiveProfile?.id ?? user?.id ?? user?.email ?? 'default'
        );
        const localRedeemed = loadLocalRedeemedCoupons(resolvedOwnerKey);
        const usedInPurchases = new Set(
          compacted
            .filter((entry) => entry.status !== 'CANCELLED' && entry.status !== 'CANCELED')
            .map((entry) => entry.couponCode)
            .filter(Boolean)
        );

        const filteredCoupons = asArray(couponsRes)
          .filter((raw) => !isCouponAlreadyUsedByOwner(raw))
          .map(normalizeCoupon)
          .filter((c) => {
            if (!c) return false;
            if (localRedeemed.has(c.code) || usedInPurchases.has(c.code)) return false;
            if (c.remainingCount !== null && c.remainingCount <= 0) return false;
            return true;
          });

        setAvailableCoupons(filteredCoupons);
        setLastUpdated(new Date());
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        notify(err?.message || 'Failed to load account details', 'error');
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [notify, user]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const refreshRefundForRow = useCallback(
    async (subId, silent = true) => {
      if (!subId || typeof ownerApi.getRefundStatus !== 'function') return;
      setCheckingRefundId(subId);
      try {
        const res = await ownerApi.getRefundStatus(subId);
        const nextRefund = normalizeRefundStatus(res);
        setSubscriptionHistory((prev) =>
          prev.map((entry) => {
            const rowId = entry.subscriptionId ?? entry.id;
            if (String(rowId) !== String(subId)) return entry;
            return {
              ...entry,
              status: res?.status ? String(res.status).toUpperCase() : entry.status,
              refundStatus: nextRefund ?? entry.refundStatus,
              refundAmountInr:
                res?.refundAmountInr != null ? Number(res.refundAmountInr) : entry.refundAmountInr,
              refundId: res?.refundId ?? entry.refundId,
              refundUpdatedAt: res?.updatedAt ?? entry.refundUpdatedAt,
            };
          })
        );
        if (!silent && nextRefund === 'REFUNDED') {
          notify('Refund is now marked as REFUNDED.', 'success');
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        setCheckingRefundId(null);
      }
    },
    [notify]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const processingRows = historyRef.current.filter(
        (r) => r.refundStatus === 'PROCESSING' && (r.subscriptionId ?? r.id)
      );
      processingRows.forEach((row) => {
        refreshRefundForRow(row.subscriptionId ?? row.id, true);
      });
    }, 30000);
    return () => clearInterval(timer);
  }, [refreshRefundForRow]);

  useEffect(() => {
    if (typeof ownerApi.streamRealtime !== 'function') return undefined;
    const controller = new AbortController();
    ownerApi
      .streamRealtime({
        signal: controller.signal,
        onEvent: (evt) => {
          if (
            evt?.event === 'subscription.cancelled' ||
            evt?.event === 'subscription.queued.shifted' ||
            evt?.event === 'subscription.activated' ||
            evt?.event === 'subscription.expired' ||
            evt?.event === 'subscription.updated' ||
            evt?.event === 'subscription.refunded' ||
            evt?.event === 'subscription.refund.processing' ||
            evt?.event === 'subscription.refund.failed'
          ) {
            loadAll(true);
          }
        },
        onError: () => {},
      })
      .catch(() => {});
    return () => controller.abort();
  }, [loadAll]);

  const isPlanActive = useMemo(() => {
    const status = String(subscription?.status || '').toUpperCase();
    if (status !== 'ACTIVE' && status !== 'TRIAL') return false;
    const endRaw = subscription?.validUntil || subscription?.endsAt || subscription?.expiresAt;
    if (endRaw && new Date(endRaw).getTime() < Date.now()) return false;
    return true;
  }, [subscription]);

  const categorizedPlans = useMemo(() => {
    const active = [];
    const queued = [];
    const past = [];
    const refunds = [];

    const sourceList =
      subscriptionHistory.length > 0
        ? subscriptionHistory
        : subscription
        ? [normalizePlanRecord(subscription, 0)]
        : [];

    const byDateDesc = (a, b) =>
      (b.startsAt ? new Date(b.startsAt).getTime() : 0) -
      (a.startsAt ? new Date(a.startsAt).getTime() : 0);

    const byQueueAsc = (a, b) =>
      (a.startsAt ? new Date(a.startsAt).getTime() : Number.MAX_SAFE_INTEGER) -
      (b.startsAt ? new Date(b.startsAt).getTime() : Number.MAX_SAFE_INTEGER);

    for (const entry of sourceList) {
      if (entry.refundStatus) refunds.push(entry);
      const st = entry.status;
      if (st === 'QUEUED' || st === 'PENDING' || st === 'SCHEDULED') queued.push(entry);
      else if (
        st === 'EXPIRED' ||
        st === 'CANCELLED' ||
        st === 'CANCELED' ||
        st === 'COMPLETED' ||
        st === 'PAST'
      ) {
        past.push(entry);
      } else {
        active.push(entry);
      }
    }

    active.sort(byDateDesc);
    queued.sort(byQueueAsc);
    past.sort(byDateDesc);
    refunds.sort(byDateDesc);

    return { active, queued, past, refunds };
  }, [subscription, subscriptionHistory]);

  const visibleHistory = useMemo(() => {
    if (planTab === 'ACTIVE') return categorizedPlans.active;
    if (planTab === 'QUEUED') return categorizedPlans.queued;
    if (planTab === 'PAST') return categorizedPlans.past;
    if (planTab === 'REFUNDS') return categorizedPlans.refunds;
    return [
      ...categorizedPlans.active,
      ...categorizedPlans.queued,
      ...categorizedPlans.past,
    ].sort(
      (a, b) =>
        (b.startsAt ? new Date(b.startsAt).getTime() : 0) -
        (a.startsAt ? new Date(a.startsAt).getTime() : 0)
    );
  }, [categorizedPlans, planTab]);

  const currentPlanId = subscription?.plan?.id ?? subscription?.planId ?? null;
  const maxVehicles = subscription?.plan?.maxVehicles ?? subscription?.maxVehicles ?? null;
  const maxDrivers = subscription?.plan?.maxDrivers ?? subscription?.maxDrivers ?? null;
  const expiryDateRaw = subscription?.validUntil || subscription?.endsAt || subscription?.expiresAt;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!nameInput.trim()) {
      notify('Name cannot be empty', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const updated = await profileApi.update({
        name: nameInput.trim(),
        phone: phoneInput.trim(),
      });
      setProfile(updated);
      if (typeof updateUser === 'function') updateUser(updated);
      notify('Profile updated successfully', 'success');
    } catch (err) {
      notify(err?.message || 'Failed to update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    setUploadingPhoto(true);
    try {
      const res = await profileApi.uploadPhoto(formData);
      const nextUrl = res?.photoUrl || '';
      setProfile((prev) => {
        const next = { ...(prev || {}), photoUrl: nextUrl };
        if (typeof updateUser === 'function') updateUser(next);
        return next;
      });
      notify('Profile photo updated', 'success');
    } catch (err) {
      notify(err?.message || 'Failed to upload photo', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePhotoDelete = async () => {
    setUploadingPhoto(true);
    try {
      await profileApi.deletePhoto();
      setProfile((prev) => {
        const next = { ...(prev || {}), photoUrl: null };
        if (typeof updateUser === 'function') updateUser(next);
        return next;
      });
      notify('Profile photo removed', 'info');
    } catch (err) {
      notify(err?.message || 'Failed to remove photo', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleApplyCoupon = async (plan, codeOverride) => {
    const code = (codeOverride ?? couponCode).trim().toUpperCase();
    if (!code) {
      notify('Enter a coupon code first', 'info');
      return;
    }
    setCouponCode(code);
    setBillingBusyId(`coupon-${plan.id}`);
    try {
      const res = await ownerApi.applyCoupon({
        planId: plan.id,
        billingCycle,
        couponCode: code,
      });
      if (res?.remainingCount !== undefined && Number(res.remainingCount) <= 0) {
        hideCouponForOwner(code, false);
        notify(`Coupon ${code} has 0 uses left and was removed`, 'error');
        return;
      }
      if (res?.payableAmountInr != null) {
        setCouponPreview((prev) => ({ ...prev, [plan.id]: Number(res.payableAmountInr) }));
        notify(`Coupon ${code} applied! Payable: ${formatInr(res.payableAmountInr)}`, 'success');
      }
    } catch (err) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('already used') || msg.includes('redeemed')) {
        hideCouponForOwner(code, true);
      } else if (msg.includes('exhausted') || msg.includes('limit')) {
        hideCouponForOwner(code, false);
      }
      notify(err?.message || 'Invalid coupon code', 'error');
    } finally {
      setBillingBusyId(null);
    }
  };

  const handleSelectRecommendedCoupon = async (rawCode) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return;
    setCouponCode(code);
    setCouponPreview({});

    if (plans.length === 0) {
      notify(`Selected coupon ${code}`, 'info');
      return;
    }

    setBillingBusyId(`coupon-all-${code}`);
    try {
      let exhausted = false;
      let alreadyUsedByOwner = false;

      const results = await Promise.all(
        plans.map(async (plan) => {
          try {
            const res = await ownerApi.applyCoupon({
              planId: plan.id,
              billingCycle,
              couponCode: code,
            });
            if (res?.remainingCount !== undefined && Number(res.remainingCount) <= 0) {
              exhausted = true;
              return null;
            }
            return res?.payableAmountInr != null ? [plan.id, Number(res.payableAmountInr)] : null;
          } catch (err) {
            const msg = String(err?.message || '').toLowerCase();
            if (msg.includes('already used') || msg.includes('redeemed')) {
              alreadyUsedByOwner = true;
            } else if (msg.includes('exhausted') || msg.includes('limit')) {
              exhausted = true;
            }
            return null;
          }
        })
      );

      if (alreadyUsedByOwner) {
        hideCouponForOwner(code, true);
        notify(`You have already used ${code}. It has been hidden.`, 'error');
        return;
      }

      if (exhausted) {
        hideCouponForOwner(code, false);
        notify(`Coupon ${code} is exhausted and was removed`, 'error');
        return;
      }

      const nextPreview = {};
      results.forEach((entry) => {
        if (entry) nextPreview[entry[0]] = entry[1];
      });

      setCouponPreview(nextPreview);
      const count = Object.keys(nextPreview).length;
      if (count > 0) {
        notify(`Applied ${code} across ${count} plan(s)`, 'success');
      } else {
        notify(`Coupon ${code} is not eligible for the current plans`, 'error');
      }
    } finally {
      setBillingBusyId(null);
    }
  };

  const handleCancelQueuedPlan = async (item) => {
    const targetId = item.subscriptionId ?? item.id;
    if (!targetId) return;

    setCancellingId(targetId);
    try {
      const res = await ownerApi.cancelQueuedPlan(targetId, {
        reason: 'Queued plan cancelled by owner',
      });
      const nextRefundStatus = normalizeRefundStatus(res) || 'PROCESSING';
      const nextRefundAmount =
        res?.refundAmountInr ?? res?.refund?.amountInr ?? item.amountPaidInr ?? null;

      setSubscriptionHistory((prev) => {
        const updated = prev.map((entry) =>
          (entry.subscriptionId ?? entry.id) === targetId
            ? {
                ...entry,
                status: 'CANCELLED',
                refundStatus: nextRefundStatus,
                refundAmountInr: nextRefundAmount,
                refundId: res?.refundId ?? res?.refund?.id ?? entry.refundId ?? null,
                refundUpdatedAt: new Date().toISOString(),
              }
            : entry
        );
        return compactQueuedTimeline(updated, subscription);
      });

      setConfirmCancelId(null);
      notify(`${item.name} cancelled. Refund status: ${nextRefundStatus}`, 'success');
      await loadAll(true);
    } catch (err) {
      notify(err?.message || 'Failed to cancel queued plan', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const handleCheckoutPlan = async (plan) => {
    if (typeof window === 'undefined' || !window.Razorpay) {
      notify('Razorpay SDK not loaded. Include checkout.js in index.html.', 'error');
      return;
    }

    const shouldQueue = isPlanActive;
    const appliedCode = couponCode.trim().toUpperCase() || null;
    setBillingBusyId(`pay-${plan.id}`);
    try {
      const order = await ownerApi.createCheckoutOrder({
        planId: plan.id,
        billingCycle,
        couponCode: appliedCode,
        queueIfActive: shouldQueue,
        mode: shouldQueue ? 'QUEUE' : 'ACTIVATE',
      });

      const rzp = new window.Razorpay({
        key: order.gatewayKeyId,
        amount: Math.round(Number(order.amountInr) * 100),
        currency: order.currency || 'INR',
        name: 'Fleet Ledger',
        description: `${plan.displayName || plan.name || 'Subscription'} (${billingCycle})${
          shouldQueue ? ' · Queued' : ''
        }`,
        order_id: order.orderId,
        prefill: {
          name: profile?.name || user?.name || '',
          email: profile?.email || user?.email || '',
          contact: profile?.phone || user?.phone || '',
        },
        handler: async (response) => {
          try {
            await ownerApi.verifyPayment({
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
              queueIfActive: shouldQueue,
            });
            if (appliedCode) {
              hideCouponForOwner(appliedCode, true);
            }
            notify(
              shouldQueue
                ? `${plan.displayName || plan.name || 'Plan'} added to your subscription queue!`
                : `Subscribed to ${plan.displayName || plan.name || 'plan'}!`,
              'success'
            );
            setCouponPreview({});
            await loadAll(true);
          } catch (verifyErr) {
            notify(verifyErr?.message || 'Payment verification failed', 'error');
          }
        },
        theme: { color: '#2563eb' },
      });

      rzp.on('payment.failed', (resp) => {
        notify(resp?.error?.description || 'Payment failed', 'error');
      });
      rzp.open();
    } catch (err) {
      notify(err?.message || 'Failed to start Razorpay checkout', 'error');
    } finally {
      setBillingBusyId(null);
    }
  };

  const totalPurchasedCount =
    categorizedPlans.active.length +
    categorizedPlans.queued.length +
    categorizedPlans.past.length;

  const cardSurface = isNight
    ? 'rounded-2xl bg-[#0f172a]/90 border border-white/10 shadow-xl text-slate-100'
    : 'rounded-2xl bg-white border border-slate-200/90 shadow-sm text-slate-900';

  const inputSurface = isNight
    ? 'w-full rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40'
    : 'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';
  const subtleBox = isNight
    ? 'border-white/10 bg-slate-950/45'
    : 'border-slate-200/80 bg-slate-50';

  return (
    <div className="space-y-6 pb-10">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-900 p-6 text-white shadow-lg border border-white/10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-semibold">
                {isPlanActive ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-rose-300" />
                )}
                {isPlanActive
                  ? `${subscription?.plan?.displayName || subscription?.plan?.name || 'Active Plan'} · ${subscription?.status}`
                  : 'No Active Plan'}
              </span>
              {categorizedPlans.queued.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/30 text-amber-200 px-2.5 py-1 text-[11px] font-bold">
                  <CalendarClock className="h-3 w-3" />
                  {categorizedPlans.queued.length} Queued
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              {profile?.name || user?.name || 'Fleet Owner'}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/80">
              {profile?.email || user?.email || ''}
              {expiryDateRaw ? ` · Active cycle ends ${formatDate(expiryDateRaw)}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {lastUpdated && (
              <span className="inline-flex items-center gap-1.5 text-xs text-blue-100/85 bg-white/10 px-3 py-2 rounded-xl">
                <Clock className="h-3.5 w-3.5" />
                {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={loading || refreshing}
              className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2 text-xs font-bold transition disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-blue-100/75 flex items-center gap-1">
              <Truck className="h-3.5 w-3.5" /> Vehicles
            </p>
            <p className="text-lg font-bold mt-0.5">
              {vehicleCount} / {isPlanActive ? maxVehicles ?? '∞' : 0}
            </p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-blue-100/75 flex items-center gap-1">
              <Users className="h-3.5 w-3.5" /> Drivers Limit
            </p>
            <p className="text-lg font-bold mt-0.5">{isPlanActive ? maxDrivers ?? '∞' : 0}</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-blue-100/75 flex items-center gap-1">
              <History className="h-3.5 w-3.5" /> Purchased Plans
            </p>
            <p className="text-lg font-bold mt-0.5">{totalPurchasedCount}</p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-blue-100/75 flex items-center gap-1">
              <RotateCcw className="h-3.5 w-3.5" /> Refunds
            </p>
            <p className="text-lg font-bold mt-0.5">{categorizedPlans.refunds.length}</p>
          </div>
        </div>
      </div>

      {!loading && !isPlanActive && (
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            isNight
              ? 'bg-rose-500/10 border-rose-400/30 text-rose-200'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-rose-400" />
          <div className="text-xs sm:text-sm">
            <p className="font-bold">Active subscription required</p>
            <p className="opacity-90">
              Activate a plan below to add vehicles or continue fleet operations.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6 space-y-6">
          <section className={`${cardSurface} p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold flex items-center gap-2">
                <UserIcon className="h-4 w-4 text-blue-500" />
                Owner Profile
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  isPlanActive
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {isPlanActive ? 'ACTIVE' : 'LOCKED'}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <AuthenticatedAvatar
                photoUrl={profile?.photoUrl}
                name={profile?.name || user?.name}
                isNight={isNight}
              />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 text-xs font-bold transition">
                    <Camera className="h-3.5 w-3.5" />
                    {uploadingPhoto ? 'Uploading...' : 'Change Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      disabled={uploadingPhoto}
                      className="hidden"
                    />
                  </label>
                  {profile?.photoUrl && (
                    <button
                      type="button"
                      onClick={handlePhotoDelete}
                      disabled={uploadingPhoto}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-400/30 text-rose-500 hover:bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <p className={`text-[11px] ${mutedText}`}>JPG, PNG, or WebP up to 5 MB</p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Full Name</label>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className={inputSurface}
                />
              </div>
              <div>
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Phone</label>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className={inputSurface}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={`block text-xs font-semibold mb-1 ${mutedText}`}>Email</label>
                <input
                  type="email"
                  value={profile?.email || user?.email || ''}
                  readOnly
                  className={`${inputSurface} opacity-65 cursor-not-allowed`}
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 text-sm font-bold transition disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {savingProfile ? 'Saving...' : 'Save Account Details'}
                </button>
              </div>
            </form>
          </section>

          <section className={`${cardSurface} p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold flex items-center gap-2">
                <History className="h-4 w-4 text-amber-400" />
                Purchased Plans, Queue &amp; Refunds
              </h2>
              <span className={`text-xs ${mutedText}`}>
                Sorted by cycle dates · Queue auto-shifts
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {[
                ['ALL', `All (${totalPurchasedCount})`],
                ['ACTIVE', `Active (${categorizedPlans.active.length})`],
                ['QUEUED', `Queued (${categorizedPlans.queued.length})`],
                ['PAST', `Past (${categorizedPlans.past.length})`],
                ['REFUNDS', `Refunds (${categorizedPlans.refunds.length})`],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPlanTab(key)}
                  className={`px-3 py-1.5 rounded-xl border transition ${
                    planTab === key
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : isNight
                      ? 'border-white/10 text-slate-300 hover:bg-white/5'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {visibleHistory.length === 0 ? (
              <div className={`rounded-xl border border-dashed p-6 text-center text-xs ${subtleBox} ${mutedText}`}>
                No purchased plans in this view.
              </div>
            ) : (
              <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
                {visibleHistory.map((item, idx) => {
                  const isQueued =
                    item.status === 'QUEUED' ||
                    item.status === 'PENDING' ||
                    item.status === 'SCHEDULED';
                  const rowId = item.subscriptionId ?? item.id;
                  const isConfirming = confirmCancelId === rowId;
                  const isBusyCancelling = cancellingId === rowId;

                  const badgeStyle = isQueued
                    ? isNight
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/35'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                    : item.status === 'ACTIVE' || item.status === 'TRIAL'
                    ? isNight
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : item.status === 'CANCELLED' || item.status === 'CANCELED'
                    ? isNight
                      ? 'bg-rose-500/15 text-rose-300 border-rose-400/30'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                    : isNight
                    ? 'bg-slate-500/20 text-slate-300 border-slate-400/30'
                    : 'bg-slate-100 text-slate-700 border-slate-200';

                  return (
                    <div key={`${item.id}-${idx}`} className={`rounded-xl border p-4 space-y-2.5 ${subtleBox}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 opacity-75" />
                            {item.name}
                          </p>
                          <p className={`text-xs ${mutedText}`}>
                            {isYearlyCycle(item.billingCycle) ? 'YEARLY' : item.billingCycle} ·{' '}
                            {formatDate(item.startsAt)} → {formatDate(item.endsAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeStyle}`}>
                            {item.status}
                          </span>
                          <RefundBadge
                            status={item.refundStatus}
                            amountInr={item.refundAmountInr}
                            isNight={isNight}
                          />
                        </div>
                      </div>

                      <div className={`flex flex-wrap items-center justify-between gap-2 text-xs ${mutedText}`}>
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <BadgeIndianRupee className="h-3.5 w-3.5" />
                          {item.amountPaidInr != null ? formatInr(item.amountPaidInr) : '—'}
                          {item.couponCode ? ` · ${item.couponCode}` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          {item.refundId && (
                            <span className="font-mono text-[11px]">{item.refundId}</span>
                          )}
                          {item.refundStatus === 'PROCESSING' && rowId && (
                            <button
                              type="button"
                              disabled={checkingRefundId === rowId}
                              onClick={() => refreshRefundForRow(rowId, false)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${
                                isNight
                                  ? 'border-sky-400/35 text-sky-300 hover:bg-sky-500/10'
                                  : 'border-sky-300 text-sky-700 hover:bg-sky-50'
                              }`}
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${checkingRefundId === rowId ? 'animate-spin' : ''}`}
                              />
                              Check Refund
                            </button>
                          )}
                        </div>
                      </div>

                      {isQueued && (
                        <div
                          className={`pt-2 flex items-center justify-end gap-2 border-t ${
                            isNight ? 'border-white/10' : 'border-slate-200'
                          }`}
                        >
                          {isConfirming ? (
                            <>
                              <span className={`text-xs mr-auto ${mutedText}`}>
                                Cancel &amp; shift next queued plan up?
                              </span>
                              <button
                                type="button"
                                disabled={isBusyCancelling}
                                onClick={() => setConfirmCancelId(null)}
                                className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                                  isNight ? 'border-white/15' : 'border-slate-300'
                                }`}
                              >
                                Keep
                              </button>
                              <button
                                type="button"
                                disabled={isBusyCancelling}
                                onClick={() => handleCancelQueuedPlan(item)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-3 py-1 text-xs font-bold disabled:opacity-60"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                {isBusyCancelling ? 'Cancelling...' : 'Confirm Cancel'}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(rowId)}
                              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                isNight
                                  ? 'border-rose-400/35 text-rose-300 hover:bg-rose-500/15'
                                  : 'border-rose-300 text-rose-700 hover:bg-rose-50'
                              }`}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel Queued Plan
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <section className={`${cardSurface} p-5 xl:col-span-6 space-y-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Crown className={`h-5 w-5 ${isPlanActive ? 'text-amber-400' : 'text-slate-400'}`} />
                Plans &amp; Checkout
              </h2>
              <p className={`text-xs ${mutedText}`}>
                {isPlanActive
                  ? 'Additional purchases queue automatically after your current cycle ends.'
                  : 'Select a plan to activate your account.'}
              </p>
            </div>

            <div
              className={`inline-flex rounded-xl border p-1 text-xs font-bold ${
                isNight ? 'border-white/15 bg-slate-950/50' : 'border-slate-200 bg-slate-100'
              }`}
            >
              {['MONTHLY', 'YEARLY'].map((cycle) => (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => {
                    setBillingCycle(cycle);
                    setCouponPreview({});
                  }}
                  className={`px-3.5 py-1.5 rounded-lg transition ${
                    billingCycle === cycle
                      ? 'bg-blue-600 text-white'
                      : isNight
                      ? 'text-slate-300 hover:bg-white/5'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  {cycle}
                </button>
              ))}
            </div>
          </div>

          <div className={`rounded-2xl border p-4 space-y-3 ${subtleBox}`}>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-amber-400" />
                Eligible Coupons ({availableCoupons.length})
              </p>
              {couponCode && (
                <button
                  type="button"
                  onClick={() => {
                    setCouponCode('');
                    setCouponPreview({});
                  }}
                  className={`text-xs font-bold ${mutedText}`}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className={`h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="Enter coupon code"
                  className={`${inputSurface} pl-9 py-2 text-xs font-semibold`}
                />
              </div>
              {couponCode.trim() && plans.length > 0 && (
                <button
                  type="button"
                  disabled={Boolean(billingBusyId)}
                  onClick={() => handleSelectRecommendedCoupon(couponCode)}
                  className="rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 text-xs font-extrabold disabled:opacity-60"
                >
                  Apply
                </button>
              )}
            </div>

            {availableCoupons.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {availableCoupons.map((c) => {
                  const busy = billingBusyId === `coupon-all-${c.code}`;
                  const selected = couponCode === c.code;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={busy}
                      onClick={() => handleSelectRecommendedCoupon(c.code)}
                      className={`text-left rounded-xl border p-3 transition disabled:opacity-60 ${
                        selected
                          ? 'bg-amber-500/15 border-amber-400'
                          : isNight
                          ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                          : 'border-slate-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold">
                          {busy ? 'Checking...' : c.code}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isNight
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {c.discountPercent
                            ? `${c.discountPercent}% OFF`
                            : c.discountAmountInr
                            ? `${formatInr(c.discountAmountInr)} OFF`
                            : 'OFFER'}
                        </span>
                      </div>
                      <p className={`mt-1 text-[11px] truncate ${mutedText}`}>
                        {c.description || 'One-time owner offer'}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className={`text-xs ${mutedText}`}>No unused coupons available for your account.</p>
            )}
          </div>

          {loading ? (
            <p className={`text-sm py-8 text-center ${mutedText}`}>Loading plans...</p>
          ) : plans.length === 0 ? (
            <p className={`text-sm py-8 text-center ${mutedText}`}>No plans available.</p>
          ) : (
            <div className="space-y-3">
              {plans.map((plan) => {
                const isCurrent = isPlanActive && String(currentPlanId) === String(plan.id);
                const basePrice =
                  billingCycle === 'YEARLY'
                    ? plan.annualPriceInr ?? plan.yearlyPriceInr ?? plan.priceInr ?? 0
                    : plan.monthlyPriceInr ?? plan.priceInr ?? 0;
                const displayPrice =
                  couponPreview[plan.id] != null ? couponPreview[plan.id] : basePrice;
                const hasDiscount =
                  couponPreview[plan.id] != null && Number(couponPreview[plan.id]) < Number(basePrice);

                return (
                  <div
                    key={plan.id}
                    className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      isCurrent
                        ? isNight
                          ? 'border-emerald-400/50 bg-emerald-500/10'
                          : 'border-emerald-300 bg-emerald-50/70'
                        : isNight
                        ? 'border-white/10 bg-white/[0.03]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm sm:text-base font-extrabold">
                          {plan.displayName || plan.name}
                        </h3>
                        {isCurrent && (
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              isNight
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            CURRENT
                          </span>
                        )}
                      </div>
                      <p className={`text-xs ${mutedText}`}>
                        Up to <strong>{plan.maxVehicles ?? 'Unlimited'}</strong> vehicles
                        {plan.maxDrivers != null ? ` · ${plan.maxDrivers} drivers` : ''}
                      </p>
                      {plan.description && (
                        <p className={`text-xs ${mutedText}`}>{plan.description}</p>
                      )}
                    </div>

                    <div className="flex flex-col sm:items-end gap-2 shrink-0">
                      <div>
                        {hasDiscount && (
                          <span className={`text-xs line-through mr-1.5 ${mutedText}`}>
                            {formatInr(basePrice)}
                          </span>
                        )}
                        <span className="text-2xl font-extrabold">{formatInr(displayPrice)}</span>
                        <span className={`text-xs ml-1 ${mutedText}`}>
                          / {billingCycle === 'YEARLY' ? 'yr' : 'mo'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {couponCode.trim() && (
                          <button
                            type="button"
                            disabled={billingBusyId === `coupon-${plan.id}`}
                            onClick={() => handleApplyCoupon(plan)}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-50 ${
                              isNight
                                ? 'border-white/15 hover:bg-white/10'
                                : 'border-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            {billingBusyId === `coupon-${plan.id}` ? '...' : 'Apply'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={billingBusyId === `pay-${plan.id}`}
                          onClick={() => handleCheckoutPlan(plan)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 text-xs font-bold disabled:opacity-50"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {billingBusyId === `pay-${plan.id}`
                            ? 'Opening...'
                            : isPlanActive
                            ? 'Queue Plan'
                            : 'Pay with Razorpay'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}