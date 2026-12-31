import React, { createContext, useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  getBaseUrl,
  setBaseUrl as saveBaseUrl,
  getToken,
  getStoredUser,
  setSession,
  clearSession,
  authApi,
  UNAUTHORIZED_EVENT,
} from '../api/client';

export const AuthContext = createContext(null);

function normalizeToken(raw) {
  return String(raw ?? '').replace(/^Bearer\s+/i, '').trim();
}

export function AuthProvider({ children }) {
  const [baseUrl, setBaseUrlState] = useState(() => getBaseUrl());
  const [token, setToken] = useState(() => getToken());
  const [user, setUser] = useState(() => getStoredUser());
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const tokenRef = useRef(token);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToast({ message, type, id });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const logout = useCallback(() => {
    clearSession();
    tokenRef.current = '';
    setToken('');
    setUser(null);
  }, []);

  useEffect(() => {
    const handleUnauthorized = (event) => {
      const hadToken = Boolean(event?.detail?.hadToken ?? tokenRef.current);
      tokenRef.current = '';
      setToken('');
      setUser(null);
      if (hadToken) {
        showToast('Session expired. Please sign in again.', 'error');
      }
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [showToast]);

  const updateBaseUrl = useCallback(
    (url) => {
      const clean = saveBaseUrl(url);
      setBaseUrlState(clean);
      showToast(`Backend URL set to ${clean || '(proxy /api)'}`, 'info');
    },
    [showToast]
  );

  const updateUser = useCallback((nextUser) => {
    setUser(nextUser || null);
    const currentToken = getToken();
    if (currentToken && nextUser) {
      setSession(currentToken, nextUser);
    }
  }, []);

  const applyAuthData = useCallback((data, fallbackEmail = '') => {
    const jwt = normalizeToken(
      data?.token ?? data?.accessToken ?? data?.jwt ?? data?.data?.token ?? ''
    );
    const rawUser = data?.user ?? data?.data?.user ?? null;
    const u =
      rawUser ||
      (fallbackEmail ? { email: fallbackEmail.trim().toLowerCase(), role: data?.role } : null);

    if (!jwt) {
      throw new Error('Authentication response did not include a token');
    }

    setSession(jwt, u);
    tokenRef.current = jwt;
    setToken(jwt);
    setUser(u);
    return { jwt, user: u };
  }, []);

  const login = useCallback(
    async (email, password) => {
      const data = await authApi.login(email, password);
      return applyAuthData(data, email);
    },
    [applyAuthData]
  );

  const contextValue = useMemo(
    () => ({
      baseUrl,
      updateBaseUrl,
      token,
      user,
      updateUser,
      role: user?.role || null,
      isAuthenticated: Boolean(token),
      login,
      applyAuthData,
      logout,
      showToast,
    }),
    [baseUrl, updateBaseUrl, token, user, updateUser, login, applyAuthData, logout, showToast]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm">
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ${
              toast.type === 'error'
                ? 'bg-red-600'
                : toast.type === 'info'
                ? 'bg-slate-800'
                : 'bg-emerald-600'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}