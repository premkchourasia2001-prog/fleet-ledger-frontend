import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Plus,
  Tag,
  CreditCard,
  Trash2,
  RefreshCw,
  Search,
  Copy,
  Check,
  Sparkles,
  Truck,
  Percent,
  Power,
  Pencil,
  X,
} from 'lucide-react';
import { superAdminApi } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const formatInr = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(num);
};

const EMPTY_PLAN_FORM = {
  planCode: 'FLEET10',
  displayName: '10 Truck Plan',
  description: 'Up to 10 trucks with OCR & realtime tracking',
  maxVehicles: 10,
  monthlyPriceInr: 1799,
  annualPriceInr: 17990,
  trialDays: 0,
  active: true,
  publicPlan: true,
  sortOrder: 4,
};

const EMPTY_COUPON_FORM = {
  code: 'PILOT20',
  discountPercent: 20,
  maxDiscountAmountInr: 500,
  validFrom: '2026-12-01T00:00:00Z',
  validUntil: '2027-03-31T23:59:59Z',
  maxTotalUses: 50,
};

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

export default function PlansCouponsPage() {
  const { showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [plans, setPlans] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [search, setSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [editingPlan, setEditingPlan] = useState(null);
  const [editingCoupon, setEditingCoupon] = useState(null);

  const [planForm, setPlanForm] = useState(EMPTY_PLAN_FORM);
  const [couponForm, setCouponForm] = useState(EMPTY_COUPON_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, c] = await Promise.all([
        superAdminApi.listPlans(),
        superAdminApi.listCoupons(),
      ]);
      setPlans(Array.isArray(p) ? p : []);
      setCoupons(Array.isArray(c) ? c : []);
    } catch (err) {
      showToast(err.message || 'Failed to load plans and coupons', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (busyKey) return;
      setConfirmDelete(null);
      setEditingPlan(null);
      setEditingCoupon(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busyKey]);

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return plans;
    return plans.filter((p) =>
      [p.planCode, p.displayName, p.description].some((v) =>
        String(v || '').toLowerCase().includes(q)
      )
    );
  }, [plans, search]);

  const filteredCoupons = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return coupons;
    return coupons.filter((c) => String(c.code || '').toLowerCase().includes(q));
  }, [coupons, search]);

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    const planCode = planForm.planCode.trim().toUpperCase();
    const displayName = planForm.displayName.trim();
    if (!planCode || !displayName) {
      showToast('Plan code and display name are required', 'error');
      return;
    }
    setBusyKey('create-plan');
    try {
      await superAdminApi.createPlan({
        ...planForm,
        planCode,
        displayName,
        description: planForm.description.trim(),
        maxVehicles: Math.max(1, Number(planForm.maxVehicles) || 1),
        monthlyPriceInr: Math.max(0, Number(planForm.monthlyPriceInr) || 0),
        annualPriceInr: Math.max(0, Number(planForm.annualPriceInr) || 0),
        trialDays: Math.max(0, Number(planForm.trialDays) || 0),
        sortOrder: Number(planForm.sortOrder) || 0,
      });
      showToast(`Plan ${planCode} created`);
      setPlanForm({ ...EMPTY_PLAN_FORM, planCode: '', displayName: '', description: '' });
      await load();
    } catch (err) {
      showToast(err.message || 'Failed to create plan', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePlanEdit = async (e) => {
    e.preventDefault();
    if (!editingPlan) return;
    const planCode = String(editingPlan.planCode || '').trim().toUpperCase();
    const displayName = String(editingPlan.displayName || '').trim();
    if (!planCode || !displayName) {
      showToast('Plan code and display name are required', 'error');
      return;
    }
    setBusyKey(`edit-plan-${editingPlan.id}`);
    try {
      const payload = {
        planCode,
        displayName,
        description: String(editingPlan.description || '').trim(),
        maxVehicles: Math.max(1, Number(editingPlan.maxVehicles) || 1),
        monthlyPriceInr: Math.max(0, Number(editingPlan.monthlyPriceInr) || 0),
        annualPriceInr: Math.max(0, Number(editingPlan.annualPriceInr) || 0),
        trialDays: Math.max(0, Number(editingPlan.trialDays) || 0),
        active: Boolean(editingPlan.active),
        publicPlan: Boolean(editingPlan.publicPlan),
        sortOrder: Number(editingPlan.sortOrder) || 0,
      };
      if (typeof superAdminApi.updatePlan === 'function') {
        await superAdminApi.updatePlan(editingPlan.id, payload);
      } else if (typeof superAdminApi.upsertPlan === 'function') {
        await superAdminApi.upsertPlan(editingPlan.id, payload);
      } else {
        throw new Error('updatePlan is not configured in src/api/client.js');
      }
      showToast(`Updated plan ${planCode}`);
      setEditingPlan(null);
      await load();
    } catch (err) {
      showToast(err.message || 'Failed to update plan', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    const code = couponForm.code.trim().toUpperCase();
    if (!code) {
      showToast('Coupon code is required', 'error');
      return;
    }
    setBusyKey('create-coupon');
    try {
      await superAdminApi.createCoupon({
        ...couponForm,
        code,
        discountPercent: Number(couponForm.discountPercent),
        maxDiscountAmountInr: Number(couponForm.maxDiscountAmountInr),
        maxTotalUses: Math.max(1, Number(couponForm.maxTotalUses) || 1),
        targetOwnerId: null,
      });
      showToast(`Coupon ${code} created`);
      setCouponForm({ ...EMPTY_COUPON_FORM, code: '' });
      await load();
    } catch (err) {
      showToast(err.message || 'Failed to create coupon', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveCouponEdit = async (e) => {
    e.preventDefault();
    if (!editingCoupon) return;
    const code = String(editingCoupon.code || '').trim().toUpperCase();
    if (!code) {
      showToast('Coupon code is required', 'error');
      return;
    }
    setBusyKey(`edit-coupon-${editingCoupon.id}`);
    try {
      if (typeof superAdminApi.updateCoupon !== 'function') {
        throw new Error('updateCoupon is not configured in src/api/client.js');
      }
      await superAdminApi.updateCoupon(editingCoupon.id, {
        code,
        discountPercent: Math.round(Number(editingCoupon.discountPercent) || 0),
        maxDiscountAmountInr: Math.round(Number(editingCoupon.maxDiscountAmountInr) || 0),
        maxTotalUses: Math.max(1, Math.round(Number(editingCoupon.maxTotalUses) || 1)),
        active: Boolean(editingCoupon.active),
      });
      showToast(`Updated coupon ${code}`);
      setEditingCoupon(null);
      await load();
    } catch (err) {
      showToast(err.message || 'Failed to update coupon', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCoupon = async (id) => {
    setBusyKey(`toggle-${id}`);
    try {
      await superAdminApi.toggleCoupon(id);
      showToast('Coupon status updated');
      await load();
    } catch (err) {
      showToast(err.message || 'Failed to toggle coupon', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    const { type, id, label } = confirmDelete;
    setBusyKey(`delete-${type}-${id}`);
    try {
      if (type === 'plan') {
        if (typeof superAdminApi.deletePlan !== 'function') {
          throw new Error('deletePlan is not configured in src/api/client.js');
        }
        await superAdminApi.deletePlan(id);
        showToast(`Deleted plan "${label}"`);
      } else {
        if (typeof superAdminApi.deleteCoupon !== 'function') {
          throw new Error('deleteCoupon is not configured in src/api/client.js');
        }
        await superAdminApi.deleteCoupon(id);
        showToast(`Deleted coupon "${label}"`);
      }
      setConfirmDelete(null);
      await load();
    } catch (err) {
      showToast(err.message || `Failed to delete ${type}`, 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const copyCoupon = async (code) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      showToast(`Copied ${code}`, 'info');
      setTimeout(() => setCopiedCode((prev) => (prev === code ? '' : prev)), 1500);
    } catch {
      showToast('Unable to copy code', 'error');
    }
  };

  const activeCouponsCount = coupons.filter((c) => c.active).length;
  const isDeleting = Boolean(
    confirmDelete && busyKey === `delete-${confirmDelete.type}-${confirmDelete.id}`
  );

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/75 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100'
    : 'relative rounded-3xl bg-white/80 backdrop-blur-2xl border border-white/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-900';

  const inputSurface = isNight
    ? 'w-full rounded-xl bg-slate-950/55 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition'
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

      {/* Banner */}
      <div className="relative z-10 overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Monetization & Promos
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">
              Plans & Discount Coupons
            </h1>
            <p className="text-sm text-blue-100/80 mt-1">
              Launch, edit, or retire subscription tiers and manage promo codes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-blue-200 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter plans or codes..."
                className="rounded-xl bg-white/10 backdrop-blur-md border border-white/20 pl-9 pr-3.5 py-2 text-xs text-white placeholder:text-blue-200/70 focus:outline-none focus:ring-2 focus:ring-cyan-300/50 w-52"
              />
            </div>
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

      {/* Creators */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleCreatePlan} className={`${cardSurface} p-6 space-y-3.5 overflow-hidden`}>
          <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base flex items-center gap-2">
              <CreditCard className={`h-5 w-5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
              Create Subscription Plan
            </h2>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                isNight
                  ? 'text-cyan-300 bg-blue-500/15 border border-cyan-400/25'
                  : 'text-blue-600 bg-blue-50'
              }`}
            >
              {plans.length} tiers
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              className={`${inputSurface} font-mono uppercase`}
              placeholder="Plan Code (e.g. FLEET10)"
              value={planForm.planCode}
              onChange={(e) => setPlanForm({ ...planForm, planCode: e.target.value })}
              required
            />
            <input
              className={inputSurface}
              placeholder="Display Name"
              value={planForm.displayName}
              onChange={(e) => setPlanForm({ ...planForm, displayName: e.target.value })}
              required
            />
          </div>
          <input
            className={inputSurface}
            placeholder="Description"
            value={planForm.description}
            onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
          />
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                Max Trucks
              </label>
              <input
                type="number"
                min="1"
                className={`${inputSurface} mt-1`}
                value={planForm.maxVehicles}
                onChange={(e) => setPlanForm({ ...planForm, maxVehicles: e.target.value })}
              />
            </div>
            <div>
              <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                Monthly ₹
              </label>
              <input
                type="number"
                min="0"
                className={`${inputSurface} mt-1`}
                value={planForm.monthlyPriceInr}
                onChange={(e) => setPlanForm({ ...planForm, monthlyPriceInr: e.target.value })}
              />
            </div>
            <div>
              <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                Annual ₹
              </label>
              <input
                type="number"
                min="0"
                className={`${inputSurface} mt-1`}
                value={planForm.annualPriceInr}
                onChange={(e) => setPlanForm({ ...planForm, annualPriceInr: e.target.value })}
              />
            </div>
          </div>
          <div className={`flex flex-wrap items-center gap-4 text-xs ${mutedText}`}>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={planForm.active}
                onChange={(e) => setPlanForm({ ...planForm, active: e.target.checked })}
              />
              Active
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={planForm.publicPlan}
                onChange={(e) => setPlanForm({ ...planForm, publicPlan: e.target.checked })}
              />
              Public Plan
            </label>
          </div>
          <button type="submit" disabled={busyKey === 'create-plan'} className={`${primaryBtn} w-full`}>
            <Plus className="h-4 w-4" />
            {busyKey === 'create-plan' ? 'Creating...' : 'Create Plan'}
          </button>
        </form>

        <form onSubmit={handleCreateCoupon} className={`${cardSurface} p-6 space-y-3.5 overflow-hidden`}>
          <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Tag className={`h-5 w-5 ${isNight ? 'text-amber-300' : 'text-amber-600'}`} />
              Create Discount Coupon
            </h2>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                isNight
                  ? 'text-amber-300 bg-amber-500/15 border border-amber-400/25'
                  : 'text-amber-700 bg-amber-50'
              }`}
            >
              {activeCouponsCount} active
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              className={`${inputSurface} font-mono uppercase`}
              placeholder="CODE"
              value={couponForm.code}
              onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value })}
              required
            />
            <input
              type="number"
              min="1"
              max="100"
              className={inputSurface}
              placeholder="Discount %"
              value={couponForm.discountPercent}
              onChange={(e) => setCouponForm({ ...couponForm, discountPercent: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                Max Discount ₹
              </label>
              <input
                type="number"
                min="0"
                className={`${inputSurface} mt-1`}
                value={couponForm.maxDiscountAmountInr}
                onChange={(e) =>
                  setCouponForm({ ...couponForm, maxDiscountAmountInr: e.target.value })
                }
              />
            </div>
            <div>
              <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                Max Uses
              </label>
              <input
                type="number"
                min="1"
                className={`${inputSurface} mt-1`}
                value={couponForm.maxTotalUses}
                onChange={(e) => setCouponForm({ ...couponForm, maxTotalUses: e.target.value })}
              />
            </div>
          </div>
          <div
            className={`rounded-2xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
              isNight
                ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                : 'bg-amber-50/80 border-amber-200/80 text-amber-900'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              Preview: <strong>{couponForm.code.trim().toUpperCase() || 'CODE'}</strong> gives{' '}
              <strong>{couponForm.discountPercent}% off</strong> up to ₹
              {formatInr(couponForm.maxDiscountAmountInr)}
            </span>
          </div>
          <button
            type="submit"
            disabled={busyKey === 'create-coupon'}
            className={`${primaryBtn} w-full`}
          >
            <Plus className="h-4 w-4" />
            {busyKey === 'create-coupon' ? 'Creating...' : 'Create Coupon'}
          </button>
        </form>
      </div>

      {/* Plans Cards with Edit & Delete */}
      <div className={`${cardSurface} p-6 space-y-4 overflow-hidden`}>
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-base">Existing Plans ({filteredPlans.length})</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPlans.map((p) => (
            <div
              key={p.id}
              className={`group relative rounded-2xl border p-5 transition flex flex-col justify-between gap-4 ${
                isNight
                  ? 'border-white/10 bg-slate-950/45 hover:border-cyan-400/40 hover:bg-slate-900/60'
                  : 'border-slate-200/90 bg-gradient-to-b from-white/95 to-slate-50/70 hover:border-blue-300 hover:shadow-md'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-mono font-bold ${
                          isNight ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/25' : 'bg-slate-900 text-white'
                        }`}
                      >
                        {p.planCode}
                      </span>
                      {!p.active && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                            isNight ? 'bg-white/10 text-slate-300' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          INACTIVE
                        </span>
                      )}
                    </div>
                    <h3 className="font-extrabold text-base mt-2">{p.displayName}</h3>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingPlan({ ...p })}
                      title="Edit plan"
                      className={`p-2 rounded-xl transition ${
                        isNight
                          ? 'text-slate-400 hover:text-cyan-300 hover:bg-white/10'
                          : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50'
                      }`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `delete-plan-${p.id}`}
                      onClick={() =>
                        setConfirmDelete({
                          type: 'plan',
                          id: p.id,
                          label: p.displayName || p.planCode,
                        })
                      }
                      title="Delete plan"
                      className={`p-2 rounded-xl transition disabled:opacity-50 ${
                        isNight
                          ? 'text-slate-400 hover:text-rose-300 hover:bg-rose-500/15'
                          : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                      }`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {p.description && (
                  <p className={`text-xs mt-1.5 line-clamp-2 ${mutedText}`}>{p.description}</p>
                )}
              </div>

              <div
                className={`pt-3 border-t flex items-end justify-between ${
                  isNight ? 'border-white/10' : 'border-slate-100'
                }`}
              >
                <div>
                  <p className={`text-xl font-extrabold ${isNight ? 'text-cyan-300' : 'text-blue-600'}`}>
                    ₹{formatInr(p.monthlyPriceInr)}
                    <span className={`text-xs font-semibold ${mutedText}`}>/mo</span>
                  </p>
                  <p className={`text-[11px] ${mutedText}`}>
                    ₹{formatInr(p.annualPriceInr)}/yr billed annually
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    isNight
                      ? 'bg-blue-500/15 text-cyan-200 border border-cyan-400/25'
                      : 'bg-blue-50 text-blue-700'
                  }`}
                >
                  <Truck className="h-3.5 w-3.5" /> {p.maxVehicles} max
                </span>
              </div>
            </div>
          ))}
          {!loading && filteredPlans.length === 0 && (
            <div className={`col-span-full py-8 text-center text-sm ${mutedText}`}>
              No matching plans found.
            </div>
          )}
        </div>
      </div>

      {/* Coupons Table with Copy, Edit, Toggle & Delete */}
      <div className={`${cardSurface} overflow-hidden`}>
        <div
          className={`px-6 py-4 border-b flex items-center justify-between ${
            isNight ? 'border-white/10' : 'border-slate-100'
          }`}
        >
          <h2 className="font-bold text-base">All Coupons ({filteredCoupons.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead
              className={`text-[11px] font-semibold uppercase tracking-wide ${mutedText} ${
                isNight ? 'bg-white/[0.04]' : 'bg-slate-50/90'
              }`}
            >
              <tr>
                <th className="px-4 py-3">Coupon Code</th>
                <th className="px-4 py-3">Discount</th>
                <th className="px-4 py-3">Cap & Uses</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
              {filteredCoupons.map((c) => (
                <tr
                  key={c.id}
                  className={`transition ${isNight ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50/70'}`}
                >
                  <td className="px-4 py-3.5">
                    <div className="inline-flex items-center gap-2">
                      <span
                        className={`rounded-lg border border-dashed px-2.5 py-1 font-mono text-xs font-extrabold ${
                          isNight
                            ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                            : 'border-amber-400 bg-amber-50/70 text-amber-900'
                        }`}
                      >
                        {c.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyCoupon(c.code)}
                        className={`p-1.5 rounded-lg transition ${
                          isNight
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                        }`}
                        title="Copy coupon code"
                      >
                        {copiedCode === c.code ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center gap-1 font-bold">
                      <Percent className={`h-3.5 w-3.5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
                      {c.discountPercent}% OFF
                    </span>
                  </td>
                  <td className={`px-4 py-3.5 text-xs ${mutedText}`}>
                    Cap ₹{c.maxDiscountAmountInr != null ? formatInr(c.maxDiscountAmountInr) : '—'} ·{' '}
                    {c.usedCount ?? 0}/{c.maxTotalUses ?? '∞'} uses
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        c.active
                          ? isNight
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : isNight
                          ? 'bg-white/10 text-slate-300 border-white/15'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          c.active ? 'bg-emerald-400' : 'bg-slate-400'
                        }`}
                      />
                      {c.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingCoupon({ ...c })}
                        className={secondaryBtn}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `toggle-${c.id}`}
                        onClick={() => handleToggleCoupon(c.id)}
                        className={secondaryBtn}
                      >
                        <Power className="h-3.5 w-3.5" />
                        Toggle
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `delete-coupon-${c.id}`}
                        onClick={() =>
                          setConfirmDelete({ type: 'coupon', id: c.id, label: c.code })
                        }
                        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                          isNight
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredCoupons.length === 0 && (
                <tr>
                  <td colSpan={5} className={`px-4 py-8 text-center text-sm ${mutedText}`}>
                    No matching coupons found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Plan Modal */}
      {editingPlan && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !busyKey && setEditingPlan(null)}
        >
          <form
            onSubmit={handleSavePlanEdit}
            onClick={(e) => e.stopPropagation()}
            className={`${cardSurface} w-full max-w-lg p-6 space-y-4`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Subscription Plan</h3>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                className={`${inputSurface} font-mono uppercase`}
                placeholder="Plan Code"
                value={editingPlan.planCode || ''}
                onChange={(e) => setEditingPlan({ ...editingPlan, planCode: e.target.value })}
                required
              />
              <input
                className={inputSurface}
                placeholder="Display Name"
                value={editingPlan.displayName || ''}
                onChange={(e) => setEditingPlan({ ...editingPlan, displayName: e.target.value })}
                required
              />
            </div>
            <input
              className={inputSurface}
              placeholder="Description"
              value={editingPlan.description || ''}
              onChange={(e) => setEditingPlan({ ...editingPlan, description: e.target.value })}
            />
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                  Max Trucks
                </label>
                <input
                  type="number"
                  min="1"
                  className={`${inputSurface} mt-1`}
                  value={editingPlan.maxVehicles ?? 1}
                  onChange={(e) => setEditingPlan({ ...editingPlan, maxVehicles: e.target.value })}
                />
              </div>
              <div>
                <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                  Monthly ₹
                </label>
                <input
                  type="number"
                  min="0"
                  className={`${inputSurface} mt-1`}
                  value={editingPlan.monthlyPriceInr ?? 0}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, monthlyPriceInr: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                  Annual ₹
                </label>
                <input
                  type="number"
                  min="0"
                  className={`${inputSurface} mt-1`}
                  value={editingPlan.annualPriceInr ?? 0}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, annualPriceInr: e.target.value })
                  }
                />
              </div>
            </div>
            <div className={`flex flex-wrap items-center gap-4 text-xs ${mutedText}`}>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingPlan.active)}
                  onChange={(e) => setEditingPlan({ ...editingPlan, active: e.target.checked })}
                />
                Active
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingPlan.publicPlan)}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, publicPlan: e.target.checked })
                  }
                />
                Public Plan
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingPlan(null)} className={secondaryBtn}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyKey === `edit-plan-${editingPlan.id}`}
                className={primaryBtn}
              >
                {busyKey === `edit-plan-${editingPlan.id}` ? 'Saving...' : 'Save Plan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Coupon Modal */}
      {editingCoupon && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !busyKey && setEditingCoupon(null)}
        >
          <form
            onSubmit={handleSaveCouponEdit}
            onClick={(e) => e.stopPropagation()}
            className={`${cardSurface} w-full max-w-md p-6 space-y-4`}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Edit Coupon</h3>
              <button
                type="button"
                onClick={() => setEditingCoupon(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                className={`${inputSurface} font-mono uppercase`}
                placeholder="CODE"
                value={editingCoupon.code || ''}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, code: e.target.value })}
                required
              />
              <input
                type="number"
                min="1"
                max="100"
                className={inputSurface}
                placeholder="Discount %"
                value={editingCoupon.discountPercent ?? 0}
                onChange={(e) =>
                  setEditingCoupon({ ...editingCoupon, discountPercent: e.target.value })
                }
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                  Max Discount ₹
                </label>
                <input
                  type="number"
                  min="0"
                  className={`${inputSurface} mt-1`}
                  value={editingCoupon.maxDiscountAmountInr ?? 0}
                  onChange={(e) =>
                    setEditingCoupon({ ...editingCoupon, maxDiscountAmountInr: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={`text-[10px] font-semibold uppercase ${mutedText}`}>
                  Max Uses
                </label>
                <input
                  type="number"
                  min="1"
                  className={`${inputSurface} mt-1`}
                  value={editingCoupon.maxTotalUses ?? 1}
                  onChange={(e) =>
                    setEditingCoupon({ ...editingCoupon, maxTotalUses: e.target.value })
                  }
                />
              </div>
            </div>
            <label className={`inline-flex items-center gap-1.5 text-xs cursor-pointer ${mutedText}`}>
              <input
                type="checkbox"
                checked={Boolean(editingCoupon.active)}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, active: e.target.checked })}
              />
              Active
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingCoupon(null)} className={secondaryBtn}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyKey === `edit-coupon-${editingCoupon.id}`}
                className={primaryBtn}
              >
                {busyKey === `edit-coupon-${editingCoupon.id}` ? 'Saving...' : 'Save Coupon'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => !isDeleting && setConfirmDelete(null)}
        >
          <div onClick={(e) => e.stopPropagation()} className={`${cardSurface} w-full max-w-md p-6 space-y-4`}>
            <div className="flex items-center gap-3">
              <div
                className={`h-10 w-10 rounded-xl flex items-center justify-center ${
                  isNight ? 'bg-rose-500/15 text-rose-300' : 'bg-rose-50 text-rose-600'
                }`}
              >
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-bold text-base">
                  Delete {confirmDelete.type === 'plan' ? 'Subscription Plan' : 'Coupon'}?
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  Are you sure you want to remove <strong>{confirmDelete.label}</strong>?
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDelete(null)}
                className={`${secondaryBtn} disabled:opacity-50`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={executeDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {isDeleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}