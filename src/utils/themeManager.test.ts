import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_OPTIONS,
  THEME_STORAGE_KEY,
  normalizeThemeMode,
} from './themeManager.ts';

test('normalizeThemeMode accepts current, dark, light and falls back safely to current', () => {
  assert.equal(normalizeThemeMode('current'), 'current');
  assert.equal(normalizeThemeMode('dark'), 'dark');
  assert.equal(normalizeThemeMode('light'), 'light');
  assert.equal(normalizeThemeMode('midnight'), 'current');
  assert.equal(normalizeThemeMode(null), 'current');
  assert.equal(normalizeThemeMode(undefined), 'current');
});

test('THEME_OPTIONS exposes all three requested themes with distinct metadata', () => {
  assert.equal(THEME_OPTIONS.length, 3);
  assert.deepEqual(
    THEME_OPTIONS.map((o) => o.id),
    ['current', 'dark', 'light']
  );
  assert.equal(THEME_STORAGE_KEY, 'aureus_theme_mode_v1');
  const colors = new Set(THEME_OPTIONS.map((o) => o.themeColor));
  assert.equal(colors.size, 3);
});
