export type ThemeMode = 'current' | 'dark' | 'light';

export const THEME_STORAGE_KEY = 'aureus_theme_mode_v1';

export interface ThemeOptionMeta {
  id: ThemeMode;
  label: string;
  shortLabel: string;
  description: string;
  themeColor: string;
  previewBg: string;
  previewCard: string;
  previewAccent: string;
}

export const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: 'current',
    label: 'Current',
    shortLabel: 'Current',
    description: 'Midnight Navy Quant Studio',
    themeColor: '#0b0f19',
    previewBg: '#0b0f19',
    previewCard: '#0f172a',
    previewAccent: '#f59e0b',
  },
  {
    id: 'dark',
    label: 'Dark',
    shortLabel: 'Dark',
    description: 'True Obsidian Black OLED',
    themeColor: '#000000',
    previewBg: '#000000',
    previewCard: '#0b0d12',
    previewAccent: '#fbbf24',
  },
  {
    id: 'light',
    label: 'Light',
    shortLabel: 'Light',
    description: 'Crisp Daylight Desk',
    themeColor: '#f1f5f9',
    previewBg: '#f1f5f9',
    previewCard: '#ffffff',
    previewAccent: '#d97706',
  },
];

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === 'dark' || value === 'light' || value === 'current') {
    return value;
  }
  return 'current';
}

export function loadStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'current';
  try {
    return normalizeThemeMode(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'current';
  }
}

export function saveStoredThemeMode(mode: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, normalizeThemeMode(mode));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizeThemeMode(mode);
  const root = document.documentElement;
  root.setAttribute('data-theme', normalized);
  root.classList.remove('theme-current', 'theme-dark', 'theme-light');
  root.classList.add(`theme-${normalized}`);
  if (normalized === 'light') {
    root.classList.remove('dark');
    root.style.colorScheme = 'light';
  } else {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  }

  const metaTheme = THEME_OPTIONS.find((opt) => opt.id === normalized);
  if (metaTheme) {
    const metaEl = document.querySelector('meta[name="theme-color"]');
    if (metaEl) {
      metaEl.setAttribute('content', metaTheme.themeColor);
    }
  }
}
