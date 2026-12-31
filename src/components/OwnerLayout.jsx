import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Truck,
  Route as RouteIcon,
  Users,
  Wallet,
  FileBarChart2,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/useAuth';
import { useTheme } from '../context/ThemeContext';
import ThemeToggle from './ThemeToggle';

const NAV_ITEMS = [
  { to: '/owner', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/owner/vehicles', label: 'Vehicles', icon: Truck },
  { to: '/owner/trips', label: 'Trips', icon: RouteIcon },
  { to: '/owner/drivers', label: 'Drivers', icon: Users },
  { to: '/owner/expenses', label: 'Expenses & Udhaar', icon: Wallet },
  { to: '/owner/reports', label: 'Reports & PDF', icon: FileBarChart2 },
  { to: '/owner/settings', label: 'Settings', icon: Settings },
];

function useSafeTheme() {
  const [localNight] = useState(() => {
    try {
      return localStorage.getItem('fleet_ledger_theme') !== 'day';
    } catch {
      return true;
    }
  });

  try {
    const ctx = useTheme();
    if (ctx && typeof ctx.isNight === 'boolean') return ctx;
  } catch {
    // Fallback when rendered outside ThemeProvider
  }

  return { isNight: localNight };
}

export default function OwnerLayout() {
  const { user, logout } = useAuth();
  const { isNight } = useSafeTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    logout?.();
    navigate('/login', { replace: true });
  };

  return (
    <div
      className={`min-h-screen flex overflow-x-hidden transition-colors duration-300 ${
        isNight ? 'bg-[#0a101d] text-slate-100' : 'bg-[#eef3f9] text-slate-900'
      }`}
    >
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } ${
          isNight
            ? 'bg-[#0d1526]/90 border-r border-slate-800/80 text-slate-300 backdrop-blur-2xl'
            : 'bg-white/85 border-r border-slate-200/80 text-slate-700 backdrop-blur-2xl'
        }`}
      >
        <div
          className={`h-16 px-5 flex items-center justify-between border-b ${
            isNight ? 'border-white/10' : 'border-slate-200/80'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 flex items-center justify-center text-white font-extrabold shadow-lg shadow-blue-600/25">
              F
            </div>
            <div>
              <p className={`font-bold text-sm ${isNight ? 'text-white' : 'text-slate-900'}`}>
                Fleet Ledger
              </p>
              <p className={`text-[11px] ${isNight ? 'text-cyan-300' : 'text-blue-600'}`}>
                Owner Workspace
              </p>
            </div>
          </div>
          <button
            type="button"
            className="lg:hidden p-1.5 rounded-lg hover:bg-slate-500/15"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/30'
                    : isNight
                    ? 'text-slate-300 hover:bg-white/10 hover:text-white'
                    : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className={`p-3 border-t ${isNight ? 'border-white/10' : 'border-slate-200/80'}`}>
          <div
            className={`flex items-center justify-between px-3 py-2.5 rounded-xl border ${
              isNight ? 'bg-white/[0.04] border-white/10' : 'bg-slate-50 border-slate-200/80'
            }`}
          >
            <div className="min-w-0">
              <p
                className={`text-xs font-semibold truncate ${
                  isNight ? 'text-white' : 'text-slate-900'
                }`}
              >
                {user?.name || user?.email || 'Fleet Owner'}
              </p>
              <p className="text-[11px] text-emerald-500 font-medium">OWNER</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-lg hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 transition"
              title="Logout"
              aria-label="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header
          className={`h-16 px-4 lg:px-6 flex items-center justify-between sticky top-0 z-20 border-b backdrop-blur-2xl ${
            isNight
              ? 'bg-[#0a101d]/80 border-slate-800/80'
              : 'bg-[#eef3f9]/80 border-slate-200/80'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="lg:hidden p-2 rounded-xl border border-slate-500/20 hover:bg-slate-500/10"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span
              className={`inline-flex items-center gap-2 text-xs font-semibold px-3 py-1 rounded-full border ${
                isNight
                  ? 'text-emerald-300 bg-emerald-500/10 border-emerald-400/25'
                  : 'text-emerald-700 bg-emerald-50 border-emerald-200'
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Fleet Live
            </span>
          </div>

          <ThemeToggle />
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1500px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}