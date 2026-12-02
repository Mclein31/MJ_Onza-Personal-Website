/**
 * theme.js: retired (redesign v6 "Grain" has one cool-grey theme; no light/dark switching).
 *
 * Kept only so existing imports keep resolving. initTheme() clears the old v5 choice
 * (localStorage 'portfolio-theme') and any stale html[data-theme] attribute. Nothing else:
 * no toggle, no theme-color syncing (index.html carries one static <meta name="theme-color" content="#E9EAEC">),
 * no "theme:change" event.
 *
 * API (all no-ops apart from the cleanup): initTheme(), getTheme() -> 'light', setTheme(), toggleTheme()
 */

const KEY = 'portfolio-theme';

export function initTheme() {
  try { localStorage.removeItem(KEY); } catch {}
  document.documentElement.removeAttribute('data-theme');
}

export const getTheme = () => 'light';
export function setTheme() {}
export function toggleTheme() {}
