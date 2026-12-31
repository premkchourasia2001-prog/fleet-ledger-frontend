import React, { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Settings,
  User,
  Server,
  Sun,
  Moon,
  Copy,
  Check,
  RotateCcw,
  Save,
  LogOut,
  ShieldCheck,
  Radio,
  Bell,
} from 'lucide-react';
import {
  DEFAULT_BASE_URL,
  getBaseUrl,
  setBaseUrl,
  clearStoredBaseUrl,
  getStoredUser,
} from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const TRACKING_POLL_KEY = 'fleet_ledger_poll_ms';
const NOTIFY_ALERTS_KEY = 'fleet_ledger_notify_alerts';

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

export default function OwnerSettingsPage() {
  const { user, logout, showToast } = useAuth();
  const { isNight, toggleTheme } = useSafeTheme();
  const navigate = useNavigate();

  const currentUser = user || getStoredUser() || {};

  const [apiUrl, setApiUrl] = useState(() => getBaseUrl());
  const [pollMs, setPollMs] = useState(() => {
    try {
      return Number(localStorage.getItem(TRACKING_POLL_KEY)) || 15000;
    } catch {
      return 15000;
    }
  });
  const [alertsEnabled, setAlertsEnabled] = useState(() => {
    try {
      return localStorage.getItem(NOTIFY_ALERTS_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [copiedId, setCopiedId] = useState(false);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const handleSaveApi = (e) => {
    e.preventDefault();
    const saved = setBaseUrl(apiUrl);
    setApiUrl(saved);
    notify(
      saved ? `API URL updated to ${saved}` : 'API URL set to Vite proxy (relative /api)',
      'success'
    );
  };

  const handleResetApi = () => {
    clearStoredBaseUrl();
    setApiUrl(DEFAULT_BASE_URL);
    notify('API URL reset to environment default', 'info');
  };

  const handleSavePreferences = () => {
    const safePoll = Math.max(5000, Math.min(120000, Number(pollMs) || 15000));
    setPollMs(safePoll);
    try {
      localStorage.setItem(TRACKING_POLL_KEY, String(safePoll));
      localStorage.setItem(NOTIFY_ALERTS_KEY, String(Boolean(alertsEnabled)));
    } catch {
      // Ignore storage errors
    }
    notify('Tracking & alert preferences saved', 'success');
  };

  const handleCopyOwnerId = async () => {
    const idVal = currentUser.id ?? currentUser.ownerId;
    if (!idVal) return;
    try {
      await navigator.clipboard?.writeText(String(idVal));
      setCopiedId(true);
      notify(`Copied Owner ID #${idVal}`, 'info');
      setTimeout(() => setCopiedId(false), 1500);
    } catch {
      notify('Unable to copy Owner ID', 'error');
    }
  };

  const handleLogout = () => {
    if (typeof logout === 'function') logout();
    navigate('/login');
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

  return (
    <div className="relative space-y-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#091426] via-[#122748] to-[#1d4ed8] p-6 sm:p-7 text-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/15">
        <div className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/50 to-transparent" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200 mb-1">
              Workspace Configuration
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
              <Settings className="h-7 w-7 text-cyan-300" />
              Owner Settings
            </h1>
            <p className="text-sm text-blue-100/80 mt-1">
              Manage your fleet profile, API endpoint, theme mode, and live tracking preferences.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-100 px-4 py-2 text-xs font-bold backdrop-blur-md transition"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
        <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-cyan-400/20 blur-3xl" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Account Profile Card */}
        <section className={`${cardSurface} p-6 space-y-4`}>
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base flex items-center gap-2">
              <User className={`h-5 w-5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
              Owner Profile
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-400/25">
              <ShieldCheck className="h-3 w-3" />
              {currentUser.role || 'OWNER'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div
              className={`rounded-2xl border p-3.5 ${
                isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <p className={mutedText}>Full Name</p>
              <p className="text-sm font-bold mt-1">{currentUser.name || 'Fleet Owner'}</p>
            </div>
            <div
              className={`rounded-2xl border p-3.5 ${
                isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <p className={mutedText}>Email Address</p>
              <p className="text-sm font-bold mt-1 truncate">{currentUser.email || '—'}</p>
            </div>
          </div>

          <div
            className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
              isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div>
              <p className={`text-[11px] font-semibold uppercase ${mutedText}`}>
                Owner ID (Share with Drivers for Registration)
              </p>
              <p className="font-mono text-base font-extrabold mt-0.5">
                {currentUser.id ?? currentUser.ownerId ?? '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyOwnerId}
              disabled={!(currentUser.id ?? currentUser.ownerId)}
              className={secondaryBtn}
            >
              {copiedId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy ID
                </>
              )}
            </button>
          </div>
        </section>

        {/* Appearance Card */}
        <section className={`${cardSurface} p-6 space-y-4`}>
          <h2 className="font-bold text-base flex items-center gap-2">
            {isNight ? (
              <Moon className="h-5 w-5 text-indigo-300" />
            ) : (
              <Sun className="h-5 w-5 text-amber-500" />
            )}
            Appearance & Theme
          </h2>
          <p className={`text-xs ${mutedText}`}>
            Switch between the Night glassmorphic dashboard and the Day light workspace. Your
            choice persists across sessions.
          </p>

          <div
            className={`rounded-2xl border p-4 flex items-center justify-between gap-4 ${
              isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div>
              <p className="text-sm font-bold">{isNight ? 'Night Mode Active' : 'Day Mode Active'}</p>
              <p className={`text-xs mt-0.5 ${mutedText}`}>
                {isNight
                  ? 'Low-glare dark glass interface'
                  : 'High-contrast bright daylight interface'}
              </p>
            </div>
            <button type="button" onClick={toggleTheme} className={primaryBtn}>
              {isNight ? (
                <>
                  <Sun className="h-4 w-4" />
                  Switch to Day
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4" />
                  Switch to Night
                </>
              )}
            </button>
          </div>
        </section>

        {/* Backend API Connection */}
        <form onSubmit={handleSaveApi} className={`${cardSurface} p-6 space-y-4`}>
          <h2 className="font-bold text-base flex items-center gap-2">
            <Server className={`h-5 w-5 ${isNight ? 'text-cyan-300' : 'text-blue-600'}`} />
            Backend API Connection
          </h2>
          <p className={`text-xs ${mutedText}`}>
            Leave blank to route requests through the Vite proxy (recommended in GitHub Codespaces
            to avoid cross-origin redirects).
          </p>
          <div>
            <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
              API Base URL
            </label>
            <input
              type="text"
              value={apiUrl}
              onChange={(e) => setApiUrl(e.target.value)}
              placeholder="Leave empty for /api proxy or enter https://..."
              className={`${inputSurface} mt-1.5 font-mono text-xs`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button type="submit" className={primaryBtn}>
              <Save className="h-4 w-4" />
              Save URL
            </button>
            <button type="button" onClick={handleResetApi} className={secondaryBtn}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Default
            </button>
          </div>
        </form>

        {/* Live Tracking & Alerts */}
        <section className={`${cardSurface} p-6 space-y-4`}>
          <h2 className="font-bold text-base flex items-center gap-2">
            <Radio className={`h-5 w-5 ${isNight ? 'text-emerald-400' : 'text-emerald-600'}`} />
            Live Tracking & Alerts
          </h2>

          <div>
            <label className={`text-[11px] font-semibold uppercase ${mutedText}`}>
              Fallback Polling Interval (ms)
            </label>
            <input
              type="number"
              min="5000"
              max="120000"
              step="1000"
              value={pollMs}
              onChange={(e) => setPollMs(e.target.value)}
              className={`${inputSurface} mt-1.5 font-mono`}
            />
            <p className={`text-[11px] mt-1 ${mutedText}`}>
              Used when WebSocket telemetry is disconnected (5,000–120,000 ms).
            </p>
          </div>

          <label
            className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 cursor-pointer ${
              isNight ? 'bg-slate-950/45 border-white/10' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <span className="flex items-center gap-2.5 text-sm font-semibold">
              <Bell className={`h-4 w-4 ${isNight ? 'text-amber-300' : 'text-amber-600'}`} />
              Flagged Trip & Receipt Alerts
            </span>
            <input
              type="checkbox"
              checked={alertsEnabled}
              onChange={(e) => setAlertsEnabled(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
          </label>

          <button type="button" onClick={handleSavePreferences} className={primaryBtn}>
            <Save className="h-4 w-4" />
            Save Preferences
          </button>
        </section>
      </div>
    </div>
  );
}