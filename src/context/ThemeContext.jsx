import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const THEME_KEY = 'fleet_ledger_theme';
const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'day' || saved === 'night' ? saved : 'night';
    } catch {
      return 'night';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle('dark', theme === 'night');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'night' ? 'day' : 'night'));
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isNight: theme === 'night',
        setTheme,
        toggleTheme,
      }}
    >
      <div
        data-theme={theme}
        className={
          theme === 'night'
            ? 'theme-night min-h-screen bg-[#0a101d] text-slate-100 antialiased selection:bg-cyan-500/30 selection:text-cyan-100'
            : 'theme-day min-h-screen bg-[#eef3f9] text-slate-900 antialiased selection:bg-blue-500/20 selection:text-blue-900'
        }
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}