import React, { useMemo, useState } from 'react';
import { useAuth } from '../context/useAuth';
import { useNavigate } from 'react-router-dom';
import {
  Truck,
  Mail,
  KeyRound,
  ShieldCheck,
  ArrowRight,
  User,
  Phone,
  Eye,
  EyeOff,
  ArrowLeft,
  Sparkles,
  Activity,
  Lock,
  Globe,
} from 'lucide-react';
import { authApi, DEFAULT_BASE_URL } from '../api/client';

function routeForRole(role) {
  const normalized = String(role || '').toUpperCase();
  if (normalized === 'SUPER_OWNER' || normalized === 'SUPER_ADMIN') {
    return '/super-admin';
  }
  if (normalized === 'DRIVER') {
    return '/driver';
  }
  return '/owner';
}

export default function AuthPage() {
  const { baseUrl, updateBaseUrl, login, applyAuthData, showToast } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // login | signup | otp
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('OWNER');
  const [ownerId, setOwnerId] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);

  const [showBackendInput, setShowBackendInput] = useState(false);
  const [backendInput, setBackendInput] = useState(() => baseUrl || DEFAULT_BASE_URL || '');

  const suggestedBackendUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const host = window.location.hostname;
    if (host.includes('-5173.')) {
      return `${window.location.protocol}//${host.replace('-5173.', '-8080.')}`;
    }
    return '';
  }, []);

  const handleSaveBackend = (e) => {
    e.preventDefault();
    updateBaseUrl(backendInput);
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { user } = await login(email.trim(), password);
      showToast('Signed in successfully');
      navigate(routeForRole(user?.role), { replace: true });
    } catch (err) {
      showToast(err.message || 'Sign in failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    if (role === 'DRIVER' && (!ownerId || Number(ownerId) <= 0)) {
      showToast('Driver registration requires a valid Owner ID', 'error');
      return;
    }

    setLoading(true);
    try {
      await authApi.register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
        ...(role === 'DRIVER' ? { ownerId: Number(ownerId) } : {}),
      });
      showToast('OTP sent to your email');
      setMode('otp');
    } catch (err) {
      showToast(err.message || 'Registration failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await authApi.registerVerify(email.trim(), otpCode.trim());
      const { user } = applyAuthData(data, email.trim());
      showToast('Verified & signed in!');
      navigate(routeForRole(user?.role), { replace: true });
    } catch (err) {
      showToast(err.message || 'OTP verification failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#060d1b] text-white flex">
      {/* Ambient Mirror / Glow Background Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 h-[460px] w-[460px] rounded-full bg-blue-600/25 blur-[110px]" />
        <div className="absolute bottom-[-120px] left-[28%] h-[420px] w-[420px] rounded-full bg-cyan-500/20 blur-[120px]" />
        <div className="absolute -top-24 right-[-100px] h-[440px] w-[440px] rounded-full bg-indigo-500/25 blur-[110px]" />
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.25) 1px, transparent 1px)',
            backgroundSize: '42px 42px',
          }}
        />
      </div>

      {/* Left Brand Showcase (Desktop) */}
      <div className="relative z-10 hidden lg:flex lg:w-[52%] p-12 xl:p-16 flex-col justify-between">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-400 flex items-center justify-center shadow-[0_12px_35px_rgba(37,99,235,0.45)] ring-1 ring-white/30">
            <Truck className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Fleet Ledger</h1>
            <p className="text-xs font-medium text-blue-200/80">Super Admin Control Center</p>
          </div>
        </div>

        <div className="space-y-7 max-w-lg">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 backdrop-blur-md px-3.5 py-1.5 text-xs font-semibold text-blue-100 shadow-inner">
            <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
            Realtime Fleet Telemetry & Billing
          </div>

          <h2 className="text-4xl xl:text-5xl font-extrabold leading-[1.12] tracking-tight">
            Manage owners, plans, coupons &{' '}
            <span className="bg-gradient-to-r from-cyan-300 via-blue-300 to-indigo-300 bg-clip-text text-transparent">
              live fleets.
            </span>
          </h2>

          <p className="text-blue-100/75 text-sm leading-relaxed">
            Unified command center for subscription grants, sales history analytics, driver
            assignments, and OTP delivery policies.
          </p>

          {/* Glass Feature Pills */}
          <div className="grid grid-cols-2 gap-3.5 pt-2">
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-xl p-4 shadow-[0_8px_30px_rgba(0,0,0,0.25)]">
              <Activity className="h-5 w-5 text-cyan-300 mb-2" />
              <p className="text-sm font-bold text-white">Live KPIs</p>
              <p className="text-xs text-blue-100/65 mt-0.5">Trips, revenue & active plans</p>
            </div>
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 backdrop-blur-xl p-4 shadow-[0_8px_30px_rgba(0,0,0,0.25)]">
              <Lock className="h-5 w-5 text-emerald-300 mb-2" />
              <p className="text-sm font-bold text-white">OTP Security</p>
              <p className="text-xs text-blue-100/65 mt-0.5">Email & SMS verification</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-blue-200/60">© 2026 Fleet Ledger · Platform Console</p>
      </div>

      {/* Right Glassmorphic Auth Card */}
      <div className="relative z-10 w-full lg:w-[48%] flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden items-center justify-center gap-3 mb-6">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-blue-500 to-cyan-400 flex items-center justify-center shadow-[0_10px_28px_rgba(37,99,235,0.45)] ring-1 ring-white/30">
              <Truck className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-white">Fleet Ledger</h1>
              <p className="text-[11px] text-blue-200/75">Super Admin Console</p>
            </div>
          </div>

          {/* Mirror Card */}
          <div className="relative rounded-3xl bg-white/[0.09] backdrop-blur-2xl border border-white/20 p-7 sm:p-9 shadow-[0_25px_70px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.25)]">
            <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/60 to-transparent" />

            <div className="mb-6">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                {mode === 'login'
                  ? 'Welcome back'
                  : mode === 'signup'
                  ? 'Create account'
                  : 'Verify OTP'}
              </h2>
              <p className="text-xs sm:text-sm text-blue-100/70 mt-1">
                {mode === 'login'
                  ? 'Sign in to access your Fleet Ledger dashboard.'
                  : mode === 'signup'
                  ? 'Register a new owner or driver account with OTP.'
                  : `Enter the 6-digit code sent to ${email}`}
              </p>
            </div>

            {/* Mode Switcher */}
            {mode !== 'otp' && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-950/40 border border-white/10 mb-6">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-all duration-200 ${
                    mode === 'login'
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-500 text-white shadow-[0_6px_20px_rgba(37,99,235,0.45)]'
                      : 'text-blue-100/65 hover:text-white'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className={`py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-all duration-200 ${
                    mode === 'signup'
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-500 text-white shadow-[0_6px_20px_rgba(37,99,235,0.45)]'
                      : 'text-blue-100/65 hover:text-white'
                  }`}
                >
                  Sign Up + OTP
                </button>
              </div>
            )}

            {/* Login Form */}
            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-blue-100/75 mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-blue-200/60 absolute left-3.5 top-3.5" />
                    <input
                      type="email"
                      className="w-full rounded-xl bg-slate-950/45 border border-white/15 pl-10 pr-4 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 focus:border-cyan-400/60 transition"
                      placeholder="you@company.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-blue-100/75 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 text-blue-200/60 absolute left-3.5 top-3.5" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="w-full rounded-xl bg-slate-950/45 border border-white/15 pl-10 pr-11 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 focus:border-cyan-400/60 transition"
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3.5 top-3.5 text-blue-200/60 hover:text-white transition"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white font-bold text-sm py-3.5 shadow-[0_12px_30px_rgba(37,99,235,0.45)] transition disabled:opacity-60"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}

            {/* Signup Form */}
            {mode === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-3.5">
                <div className="relative">
                  <User className="h-4 w-4 text-blue-200/60 absolute left-3.5 top-3.5" />
                  <input
                    className="w-full rounded-xl bg-slate-950/45 border border-white/15 pl-10 pr-4 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                    placeholder="Full Name / Company"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="relative">
                  <Mail className="h-4 w-4 text-blue-200/60 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    className="w-full rounded-xl bg-slate-950/45 border border-white/15 pl-10 pr-4 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <Phone className="h-4 w-4 text-blue-200/60 absolute left-3.5 top-3.5" />
                    <input
                      className="w-full rounded-xl bg-slate-950/45 border border-white/15 pl-10 pr-4 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                      placeholder="Phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </div>
                  <select
                    className="w-full rounded-xl bg-slate-950/45 border border-white/15 px-3.5 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                  >
                    <option value="OWNER" className="bg-slate-900 text-white">
                      OWNER
                    </option>
                    <option value="DRIVER" className="bg-slate-900 text-white">
                      DRIVER
                    </option>
                  </select>
                </div>

                {role === 'DRIVER' && (
                  <input
                    type="number"
                    min="1"
                    className="w-full rounded-xl bg-slate-950/45 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                    placeholder="Assigned Owner ID"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    required
                  />
                )}

                <div className="relative">
                  <KeyRound className="h-4 w-4 text-blue-200/60 absolute left-3.5 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    className="w-full rounded-xl bg-slate-950/45 border border-white/15 pl-10 pr-11 py-3 text-sm text-white placeholder:text-blue-200/40 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                    placeholder="Create password (min 8 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3.5 top-3.5 text-blue-200/60 hover:text-white transition"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-1 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:brightness-110 text-white font-bold text-sm py-3.5 shadow-[0_12px_30px_rgba(37,99,235,0.45)] transition disabled:opacity-60"
                >
                  {loading ? 'Sending OTP...' : 'Register & Send OTP'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}

            {/* OTP Verification Form */}
            {mode === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-blue-500/15 border border-blue-400/25 text-blue-100 text-xs flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-cyan-300 shrink-0" />
                  <span>
                    We sent a 6-digit verification code to{' '}
                    <strong className="text-white">{email}</strong>
                  </span>
                </div>

                <input
                  className="w-full rounded-xl bg-slate-950/50 border border-white/20 py-3.5 text-center text-2xl font-mono font-bold tracking-[0.45em] text-white placeholder:text-blue-200/30 focus:outline-none focus:ring-2 focus:ring-cyan-400/60 transition"
                  maxLength={6}
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />

                <button
                  type="submit"
                  disabled={loading || otpCode.length < 6}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-white font-bold text-sm py-3.5 shadow-[0_12px_30px_rgba(16,185,129,0.35)] transition disabled:opacity-60"
                >
                  {loading ? 'Verifying...' : 'Verify & Continue'}
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-blue-200/80 hover:text-white transition pt-1"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Sign Up
                </button>
              </form>
            )}

            {/* Optional Backend Override for Codespaces */}
            <div className="mt-5 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowBackendInput((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[11px] text-blue-200/70 hover:text-cyan-300 transition"
              >
                <Globe className="h-3.5 w-3.5" />
                Backend URL: {baseUrl || '(proxy /api)'}
              </button>

              {showBackendInput && (
                <form onSubmit={handleSaveBackend} className="mt-2.5 space-y-2">
                  <input
                    type="url"
                    value={backendInput}
                    onChange={(e) => setBackendInput(e.target.value)}
                    placeholder={suggestedBackendUrl || 'https://...-8080.app.github.dev'}
                    className="w-full rounded-xl bg-slate-950/60 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 text-xs font-bold"
                    >
                      Save URL
                    </button>
                    {suggestedBackendUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setBackendInput(suggestedBackendUrl);
                          updateBaseUrl(suggestedBackendUrl);
                        }}
                        className="rounded-lg border border-white/15 text-cyan-300 px-3 py-1.5 text-xs font-semibold"
                      >
                        Use :8080
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}