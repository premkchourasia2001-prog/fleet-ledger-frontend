import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Tags,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  Truck,
  Globe,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { AdminThemeProvider, useAdminTheme } from '../context/ThemeContext';

const NAV_ITEMS = [
  { to: '/super-admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/super-admin/users', label: 'Owners & Drivers', icon: Users },
  { to: '/super-admin/plans-coupons', label: 'Plans & Coupons', icon: Tags },
  { to: '/super-admin/otp-settings', label: 'OTP Settings', icon: ShieldCheck },
];

function SuperAdminShell() {
  const { user, baseUrl, logout } = useAuth();
  const { isNight, toggleTheme } = useAdminTheme();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="relative min-h-screen flex overflow-x-hidden">
      {/* Ambient Mirror Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className={`absolute -top-36 -left-28 h-[420px] w-[420px] rounded-full blur-[120px] transition-colors duration-500 ${
            isNight ? 'bg-blue-600/15' : 'bg-blue-400/20'
          }`}
        />
        <div
          className={`absolute bottom-[-140px] right-[12%] h-[420px] w-[420px] rounded-full blur-[130px] transition-colors duration-500 ${
            isNight ? 'bg-teal-500/10' : 'bg-cyan-300/25'
          }`}
        />
      </div>

      {/* Mobile Backdrop */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-72 shrink-0 flex flex-col justify-between p-5 transition-transform duration-200 lg:translate-x-0 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        } ${
          isNight
            ? 'bg-[#0d1526]/85 border-r border-slate-800/80 backdrop-blur-2xl'
            : 'bg-white/80 border-r border-slate-200/80 backdrop-blur-2xl'
        }`}
      >
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-blue-600/25 ring-1 ring-white/25">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight">Fleet Ledger</p>
                <p className={`text-[11px] ${isNight ? 'text-slate-400' : 'text-slate-500'}`}>
                  Super Admin OS
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="lg:hidden p-1.5 rounded-xl hover:bg-slate-500/15"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="space-y-1.5">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-[0_8px_22px_rgba(37,99,235,0.35)]'
                      : isNight
                      ? 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                      : 'text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Footer Profile & Sign Out */}
        <div className="space-y-3 pt-4 border-t border-slate-500/15">
          {baseUrl && (
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-mono truncate ${
                isNight ? 'bg-slate-900/70 text-slate-400' : 'bg-slate-100/90 text-slate-600'
              }`}
              title={baseUrl}
            >
              <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              <span className="truncate">{baseUrl}</span>
            </div>
          )}

          <div
            className={`p-3 rounded-2xl border ${
              isNight
                ? 'bg-white/[0.04] border-slate-700/60'
                : 'bg-slate-50/90 border-slate-200/80'
            }`}
          >
            <p className="text-xs font-bold truncate">{user?.name || 'Platform Super Owner'}</p>
            <p className={`text-[11px] truncate ${isNight ? 'text-slate-400' : 'text-slate-500'}`}>
              {user?.email || 'SUPER_OWNER'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold border transition ${
              isNight
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Top Bar with Day / Night Toggle */}
        <header
          className={`sticky top-0 z-30 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4 border-b backdrop-blur-2xl ${
            isNight
              ? 'bg-[#0a101d]/80 border-slate-800/80'
              : 'bg-[#eef3f9]/80 border-slate-200/80'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-slate-500/20 hover:bg-slate-500/10"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Connected
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle day or night theme"
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold border transition-all shadow-sm ${
              isNight
                ? 'bg-white/[0.07] border-slate-700/80 text-amber-200 hover:bg-white/[0.12]'
                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
            }`}
          >
            {isNight ? (
              <>
                <Sun className="h-4 w-4 text-amber-300" />
                <span>Day Mode</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-indigo-600" />
                <span>Night Mode</span>
              </>
            )}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function SuperAdminLayout() {
  return (
    <AdminThemeProvider>
      <SuperAdminShell />
    </AdminThemeProvider>
  );
}