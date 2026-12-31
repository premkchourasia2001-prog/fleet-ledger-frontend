import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import SuperAdminLayout from './components/SuperAdminLayout';
import OwnerLayout from './components/OwnerLayout';
import AuthPage from './pages/AuthPage';
import SuperAdminOverview from './pages/super-admin/SuperAdminOverview';
import OwnersDriversPage from './pages/super-admin/OwnersDriversPage';
import PlansCouponsPage from './pages/super-admin/PlansCouponsPage';
import OtpSettingsPage from './pages/super-admin/OtpSettingsPage';
import OwnerDashboardPage from './pages/owner/OwnerDashboardPage';
import OwnerVehiclesPage from './pages/owner/OwnerVehiclesPage';
import OwnerTripsPage from './pages/owner/OwnerTripsPage';
import OwnerDriversPage from './pages/owner/OwnerDriversPage';
import OwnerExpensesUdhaarPage from './pages/owner/OwnerExpensesPage';
import OwnerReportsPage from './pages/owner/OwnerReportsPage';
import OwnerSettingsPage from './pages/owner/OwnerSettingsPage';

function normalizeRole(role) {
  const normalized = String(role || '').trim().toUpperCase();
  if (
    normalized === 'SUPER_ADMIN' ||
    normalized === 'ROLE_SUPER_ADMIN' ||
    normalized === 'ROLE_SUPER_OWNER'
  ) {
    return 'SUPER_OWNER';
  }
  if (normalized === 'ROLE_OWNER') return 'OWNER';
  if (normalized === 'ROLE_DRIVER') return 'DRIVER';
  return normalized;
}

function getHomePathForRole(role) {
  const normalized = normalizeRole(role);
  if (normalized === 'SUPER_OWNER') return '/super-admin';
  if (normalized === 'OWNER') return '/owner';
  if (normalized === 'DRIVER') return '/login';
  return '/login';
}

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#091426] text-slate-200">
      <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-semibold backdrop-blur-xl">
        <span className="h-4 w-4 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
        Loading Fleet Ledger...
      </div>
    </div>
  );
}

function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, user, loading } = useAuth();

  if (loading) {
    return <AuthLoadingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const role = normalizeRole(user?.role);
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const permitted = allowedRoles.map(normalizeRole);
    if (!role) {
      return <Navigate to="/login" replace />;
    }
    if (!permitted.includes(role)) {
      return <Navigate to={getHomePathForRole(role)} replace />;
    }
  }

  return children;
}

function CatchAllRedirect() {
  const { isAuthenticated, user, loading } = useAuth();
  if (loading) {
    return <AuthLoadingScreen />;
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getHomePathForRole(user?.role)} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<AuthPage />} />
            <Route path="/register" element={<AuthPage />} />
            <Route path="/dashboard" element={<Navigate to="/owner" replace />} />

            <Route
              path="/super-admin"
              element={
                <ProtectedRoute allowedRoles={['SUPER_OWNER']}>
                  <SuperAdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<SuperAdminOverview />} />
              <Route path="users" element={<OwnersDriversPage />} />
              <Route path="plans-coupons" element={<PlansCouponsPage />} />
              <Route path="otp-settings" element={<OtpSettingsPage />} />
              <Route path="*" element={<Navigate to="/super-admin" replace />} />
            </Route>

            <Route
              path="/owner"
              element={
                <ProtectedRoute allowedRoles={['OWNER', 'SUPER_OWNER']}>
                  <OwnerLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<OwnerDashboardPage />} />
              <Route path="vehicles" element={<OwnerVehiclesPage />} />
              <Route path="trips" element={<OwnerTripsPage />} />
              <Route path="drivers" element={<OwnerDriversPage />} />
              <Route path="expenses-udhaar" element={<OwnerExpensesUdhaarPage />} />
              <Route path="expenses" element={<Navigate to="/owner/expenses-udhaar" replace />} />
              <Route path="reports" element={<OwnerReportsPage />} />
              <Route path="settings" element={<OwnerSettingsPage />} />
              <Route path="*" element={<Navigate to="/owner" replace />} />
            </Route>

            <Route path="*" element={<CatchAllRedirect />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}