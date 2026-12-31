import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Save, RefreshCw, Mail, MessageSquare, Layers } from 'lucide-react';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';
import { superAdminApi } from '../../api/client';

const CHANNEL_META = {
  EMAIL: {
    label: 'EMAIL',
    title: 'Email Only',
    desc: 'Deliver OTP verification codes via SMTP/Gmail HTML templates.',
    icon: Mail,
  },
  SMS: {
    label: 'SMS',
    title: 'SMS Only',
    desc: 'Deliver OTP codes via SMS gateway.',
    icon: MessageSquare,
  },
  BOTH: {
    label: 'BOTH',
    title: 'Email + SMS',
    desc: 'Send OTP across both Email and SMS for higher delivery reliability.',
    icon: Layers,
  },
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

export default function OtpSettingsPage() {
  const { showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [settings, setSettings] = useState({
    otpChannel: 'EMAIL',
    otpExpiryMinutes: 5,
    maxResendPerHour: 5,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await superAdminApi.getOtpChannel();
      if (res && typeof res === 'object') {
        setSettings((prev) => ({
          otpChannel: String(res.otpChannel || prev.otpChannel || 'EMAIL').toUpperCase(),
          otpExpiryMinutes: Number(res.otpExpiryMinutes ?? prev.otpExpiryMinutes ?? 5),
          maxResendPerHour: Number(res.maxResendPerHour ?? prev.maxResendPerHour ?? 5),
        }));
      }
    } catch (err) {
      showToast(err.message || 'Failed to load OTP settings', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        otpChannel: String(settings.otpChannel || 'EMAIL').toUpperCase(),
        otpExpiryMinutes: Math.max(1, Math.min(60, Number(settings.otpExpiryMinutes) || 5)),
        maxResendPerHour: Math.max(1, Math.min(50, Number(settings.maxResendPerHour) || 5)),
      };
      const res = await superAdminApi.updateOtpChannel(payload);
      setSettings((prev) => ({
        ...prev,
        ...payload,
        ...(res && typeof res === 'object' ? res : {}),
      }));
      showToast('OTP channel settings updated');
    } catch (err) {
      showToast(err.message || 'Failed to update OTP settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeChannel = CHANNEL_META[settings.otpChannel] || CHANNEL_META.EMAIL;
  const ActiveIcon = activeChannel.icon;

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/75 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100'
    : 'relative rounded-3xl bg-white/80 backdrop-blur-2xl border border-white/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-900';

  const inputSurface = isNight
    ? 'w-full rounded-xl bg-slate-950/60 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50 transition'
    : 'w-full rounded-xl bg-white/90 border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35 transition';

  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white font-bold text-sm px-5 py-2.5 shadow-[0_10px_28px_rgba(37,99,235,0.38)] transition disabled:opacity-60';

  const mutedText = isNight ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className="relative space-y-6 max-w-2xl">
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

      {/* Header */}
      <div className="relative z-10 overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Auth & Verification Policy
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight">OTP Channel Settings</h1>
            <p className="text-sm text-blue-100/80 mt-1">
              Configure platform-wide OTP delivery, rate limits, and expiry.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSettings}
            disabled={loading || saving}
            className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 hover:bg-blue-50 px-4 py-2 text-xs font-bold shadow-lg transition disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-cyan-400/20 blur-3xl" />
      </div>

      <form onSubmit={handleSave} className={`${cardSurface} p-6 space-y-5 overflow-hidden`}>
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent" />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <ShieldCheck className={`h-5 w-5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
            Delivery Configuration
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border ${
              isNight
                ? 'bg-blue-500/15 text-cyan-200 border-cyan-400/25'
                : 'bg-blue-50 text-blue-700 border-blue-200'
            }`}
          >
            <ActiveIcon className="h-3.5 w-3.5" />
            {activeChannel.label}
          </span>
        </div>

        {/* Channel Selector Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Object.values(CHANNEL_META).map((item) => {
            const Icon = item.icon;
            const selected = settings.otpChannel === item.label;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => setSettings((prev) => ({ ...prev, otpChannel: item.label }))}
                className={`text-left rounded-2xl border p-3.5 transition ${
                  selected
                    ? isNight
                      ? 'border-cyan-400/60 bg-blue-500/15 ring-2 ring-cyan-400/25'
                      : 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/20'
                    : isNight
                    ? 'border-white/10 bg-slate-950/45 hover:bg-white/[0.06]'
                    : 'border-slate-200 bg-white/85 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Icon
                    className={`h-4 w-4 ${
                      selected
                        ? isNight
                          ? 'text-cyan-300'
                          : 'text-blue-600'
                        : mutedText
                    }`}
                  />
                  <span className={`text-[10px] font-mono font-bold ${mutedText}`}>
                    {item.label}
                  </span>
                </div>
                <p className="text-xs font-bold mt-2">{item.title}</p>
                <p className={`text-[11px] mt-0.5 leading-snug ${mutedText}`}>{item.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Fallback Select for Keyboard / Accessibility */}
        <div>
          <label className={`text-xs font-semibold ${mutedText}`}>OTP Channel</label>
          <select
            className={`${inputSurface} mt-1`}
            value={settings.otpChannel || 'EMAIL'}
            onChange={(e) => setSettings((prev) => ({ ...prev, otpChannel: e.target.value }))}
          >
            <option value="EMAIL" className="bg-slate-900 text-white">
              EMAIL
            </option>
            <option value="SMS" className="bg-slate-900 text-white">
              SMS
            </option>
            <option value="BOTH" className="bg-slate-900 text-white">
              BOTH
            </option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={`text-xs font-semibold ${mutedText}`}>Expiry (minutes)</label>
            <input
              type="number"
              min="1"
              max="60"
              className={`${inputSurface} mt-1`}
              value={settings.otpExpiryMinutes}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, otpExpiryMinutes: Number(e.target.value) }))
              }
            />
          </div>
          <div>
            <label className={`text-xs font-semibold ${mutedText}`}>Max Resend / Hour</label>
            <input
              type="number"
              min="1"
              max="50"
              className={`${inputSurface} mt-1`}
              value={settings.maxResendPerHour}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, maxResendPerHour: Number(e.target.value) }))
              }
            />
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button type="submit" disabled={saving || loading} className={primaryBtn}>
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}