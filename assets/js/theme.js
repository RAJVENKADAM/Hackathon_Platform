/* theme.js — light/dark theme (system default on first visit, persisted across pages) */
(function (HX) {
  'use strict';
  const K = 'hx.theme';
  const read = () => { try { return localStorage.getItem(K); } catch (e) { return null; } };
  const sys = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  function apply(t, animate) {
    const r = document.documentElement;
    if (animate) { r.classList.add('theme-anim'); setTimeout(() => r.classList.remove('theme-anim'), 400); }
    r.setAttribute('data-theme', t);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === 'dark' ? '#060a14' : '#ffffff';
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => { b.setAttribute('aria-pressed', t === 'dark'); b.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); b.innerHTML = (t === 'dark' ? HX.icon('sun') : HX.icon('moon')).s; });
  }
  HX.theme = {
    current: () => document.documentElement.getAttribute('data-theme') || sys(),
    set(t) { try { localStorage.setItem(K, t); } catch (e) { /* ignore */ } apply(t, true); },
    toggle() { HX.theme.set(HX.theme.current() === 'dark' ? 'light' : 'dark'); },
    /* admin-configured default is used only when the visitor has no stored choice */
    applyDefault(d) { if (!read() && (d === 'dark' || d === 'light')) apply(d); else apply(read() || sys()); },
    refresh() { apply(HX.theme.current()); }
  };
  apply(read() || sys());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!read()) apply(sys(), true); });
  window.addEventListener('storage', (e) => { if (e.key === K && e.newValue) apply(e.newValue); });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-theme-toggle]')) HX.theme.toggle(); });
})(window.HX);
