/* api.js — the ONLY module that talks to a backend (real fetch or the dev mock).
   Response contract: JSON body returned as-is (no envelope). Errors: HTTP status + {message, fields?}. */
(function (HX) {
  'use strict';
  class ApiError extends Error { constructor(m, status, fields) { super(m); this.status = status; this.fields = fields || {}; } }
  HX.ApiError = ApiError;

  const key = (s) => 'hx.session.' + s;
  HX.session = {
    get(scope) { try { return localStorage.getItem(key(scope)); } catch (e) { return null; } },
    set(scope, value) { try { localStorage.setItem(key(scope), value == null ? '1' : String(value)); } catch (e) { /* ignore */ } },
    clear(scope) { try { localStorage.removeItem(key(scope)); } catch (e) { /* ignore */ } }
  };

  /* images are down-scaled in mock mode so they fit in localStorage */
  function thumb(file, max) {
    return new Promise((res) => {
      if (!/^image\//.test(file.type)) return res(null);
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => {
        const r = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u); res(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82));
      };
      img.onerror = () => res(null); img.src = u;
    });
  }
  async function toMeta(v) {
    if (v instanceof File) return { __file: true, name: v.name, size: v.size, type: v.type, thumb: await thumb(v, 360) };
    if (Array.isArray(v)) return Promise.all(v.map(toMeta));
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = await toMeta(v[k]); return o; }
    return v;
  }
  function collectFiles(v, path, out) {
    if (v instanceof File) { out.push([path, v]); return undefined; }
    if (Array.isArray(v)) return v.map((x, i) => collectFiles(x, path + '[' + i + ']', out));
    if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach((k) => { o[k] = collectFiles(v[k], path ? path + '.' + k : k, out); }); return o; }
    return v;
  }
  function mongoPath(path) {
    return path === '/otp/send' || path === '/otp/verify' ||
      path === '/register/leader' ||
      path === '/auth/registration-status' ||
      path === '/public/site' || path === '/public/domains' || path === '/public/problems' ||
      path === '/public/visit' || path === '/public/timeline' || path === '/public/faqs' ||
      path === '/notifications' ||
      path.startsWith('/auth/participant/') || path === '/auth/admin/login' ||
      path === '/auth/login' ||
      path === '/auth/logout' || path === '/participant/me' ||
      path === '/auth/session' ||
      path === '/participant/problem' ||
      path.startsWith('/participant/bidding') ||
      path === '/admin/stats' || path === '/admin/event' || path === '/admin/content' ||
      path.startsWith('/admin/bidding') ||
      path === '/admin/teams' ||
      path.startsWith('/admin/teams/') ||
      path === '/admin/github-monitor' || path.startsWith('/admin/github/') ||
      path === '/admin/domains' || path.startsWith('/admin/domains/') ||
      path === '/admin/problems' || path.startsWith('/admin/problems/') ||
      path === '/admin/timeline' || path.startsWith('/admin/timeline/') ||
      path === '/admin/faqs' || path.startsWith('/admin/faqs/') ||
      path === '/admin/sponsors' || path.startsWith('/admin/sponsors/') ||
      path === '/participant/repo' || path === '/participant/github';
  }

  function apiBaseUrl() {
    const configured = String(HX.cfg.apiBaseUrl || '').trim();
    if (!configured || configured === '/') return '/api/v1';
    const base = configured.replace(/\/+$/, '');
    if (/^https?:\/\//i.test(base)) {
      const url = new URL(base);
      const pathname = url.pathname.replace(/\/+$/, '');
      return url.origin + (pathname || '/api/v1');
    }
    return base || '/api/v1';
  }

  async function request(method, path, o) {
    o = o || {};
    try {
      const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
      if (HX.cfg.useMock && !isLocalHost) {
        throw new ApiError(
          'Legacy mock data is disabled outside local development.',
          503,
        );
      }
      if (HX.cfg.useMock && !mongoPath(path)) {
        const body = o.body ? await toMeta(o.body) : undefined;
        return await HX.mock.handle(method, path, { body, token: null, query: o.query });
      }
      const endpoint = path.startsWith('/') ? path : '/' + path;
      const url = apiBaseUrl() + endpoint + (o.query ? '?' + new URLSearchParams(o.query) : '');
      const init = { method, credentials: 'include', cache: 'no-store', headers: { Accept: 'application/json' } };
      if (o.body) {
        const files = []; const json = collectFiles(o.body, '', files);
        if (files.length) { const fd = new FormData(); fd.append('payload', JSON.stringify(json)); files.forEach(([p, f]) => fd.append(p, f, f.name)); init.body = fd; }
        else { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(json); }
      }
      const r = await fetch(url, init); const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new ApiError(data.message || 'Request failed (' + r.status + ')', r.status, data.fields);
      return data;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (e && e.status) throw new ApiError(e.message, e.status, e.fields);
      throw new ApiError(navigator.onLine ? 'Could not reach the server.' : 'You appear to be offline.', 0);
    }
  }
  HX.api = {
    get: (p, o) => request('GET', p, o), post: (p, b, o) => request('POST', p, Object.assign({ body: b }, o)),
    put: (p, b, o) => request('PUT', p, Object.assign({ body: b }, o)), del: (p, o) => request('DELETE', p, o)
  };
})(window.HX);
