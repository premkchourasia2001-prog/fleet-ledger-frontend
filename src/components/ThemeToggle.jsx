import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export default function ThemeToggle({ className = '' }) {
  const { isNight, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isNight ? 'Switch to day mode' : 'Switch to night mode'}
      className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold border transition-all shadow-sm ${
        isNight
          ? 'bg-white/[0.07] border-slate-700/80 text-amber-200 hover:bg-white/[0.12]'
          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
      } ${className}`}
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
  );
}