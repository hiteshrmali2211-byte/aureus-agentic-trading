import React from 'react';
import { Moon, Sparkles, Sun } from 'lucide-react';
import { THEME_OPTIONS, type ThemeMode } from '../utils/themeManager.ts';

interface ThemeSwitcherProps {
  theme: ThemeMode;
  onChangeTheme: (mode: ThemeMode) => void;
  compactOnMobile?: boolean;
  variant?: 'bar' | 'cards';
}

export const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({
  theme,
  onChangeTheme,
  compactOnMobile = true,
  variant = 'bar',
}) => {
  const renderIcon = (id: ThemeMode, active: boolean) => {
    const cls = active ? 'w-3.5 h-3.5 shrink-0' : 'w-3.5 h-3.5 shrink-0 opacity-80';
    if (id === 'light') return <Sun className={cls} />;
    if (id === 'dark') return <Moon className={cls} />;
    return <Sparkles className={cls} />;
  };

  if (variant === 'cards') {
    return (
      <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label="Appearance Theme">
        {THEME_OPTIONS.map((opt) => {
          const isActive = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              onClick={() => onChangeTheme(opt.id)}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-2 ${
                isActive
                  ? 'bg-amber-500/15 border-amber-500 shadow-sm'
                  : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-100 whitespace-nowrap">
                  {renderIcon(opt.id, isActive)}
                  <span>{opt.label}</span>
                </span>
                <span
                  className="w-4 h-4 rounded-full border border-slate-600/60 shrink-0"
                  style={{
                    background: `linear-gradient(135deg, ${opt.previewBg} 50%, ${opt.previewAccent} 50%)`,
                  }}
                />
              </div>
              <span className="text-[10px] font-mono text-slate-400 leading-tight">
                {opt.description}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme Switcher"
      data-testid="theme-switcher"
      className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-slate-900/90 border border-slate-700/70 shadow-inner shrink-0"
    >
      {THEME_OPTIONS.map((opt) => {
        const isActive = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={isActive}
            data-theme-option={opt.id}
            onClick={() => onChangeTheme(opt.id)}
            title={`${opt.label} Theme (${opt.description})`}
            className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isActive
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70'
            }`}
          >
            {renderIcon(opt.id, isActive)}
            <span className={compactOnMobile ? 'hidden sm:inline' : 'inline'}>
              {opt.shortLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
};
