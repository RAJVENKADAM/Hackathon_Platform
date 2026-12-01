/* ==========================================================================
   UI helpers — safe templating, icons, formatting, forms, dialogs, toasts.
   `html` auto-escapes every interpolation; use raw() only for trusted markup.
   ========================================================================== */
import { CONFIG, href } from './config.js';
import { ICONS } from './icons.js';

/* ---------- safe templating ---------- */
export class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(String(s ?? ''));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
function renderVal(v) {
  if (v == null || v === false || v === true) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(renderVal).join('');
  return esc(v);
}
export function html(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += renderVal(vals[i]) + strings[i + 1];
  return new Safe(out);
}
export function mount(el, content) { el.innerHTML = renderVal(content); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
/** Delegated event helper */
export function on(root, type, sel, fn) {
  root.addEventListener(type, (e) => { const t = e.target.closest(sel); if (t && root.contains(t)) fn(e, t); });
}
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const uniq = (a) => [...new Set(a)];

/* ---------- icons (Lucide, bundled in icons.js) ---------- */
export function icon(name, size = 18, cls = '') {
  const body = ICONS[name] || ICONS.circle;
  return raw(`<svg class="icon ${esc(cls)}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`);
}

/* ---------- server clock & dates (always Asia/Kolkata) ---------- */
export const clock = {
  offset: 0,
  now() { return Date.now() + this.offset; },
  sync(serverISOorMs) { const t = typeof serverISOorMs === 'number' ? serverISOorMs : new Date(serverISOorMs).getTime(); if (!isNaN(t)) this.offset = t - Date.now(); },
};
const TZ = CONFIG.TIMEZONE;
const F = {
  date: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }),
  dateLong: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  short: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: '2-digit', month: 'short' }),
  weekday: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short' }),
  time: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true }),
  month: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, month: 'short' }),
  day: new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: '2-digit' }),
  ymd: new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }),
};
const ok = (iso) => iso && !isNaN(new Date(iso).getTime());
export const fmtDate = (iso) => (ok(iso) ? F.date.format(new Date(iso)) : '—');
export const fmtDateLong = (iso) => (ok(iso) ? F.dateLong.format(new Date(iso)) : '—');
export const fmtShort = (iso) => (ok(iso) ? F.short.format(new Date(iso)) : '—');
export const fmtWeekday = (iso) => (ok(iso) ? F.weekday.format(new Date(iso)) : '');
export const fmtMonth = (iso) => (ok(iso) ? F.month.format(new Date(iso)) : '');
export const fmtDay = (iso) => (ok(iso) ? F.day.format(new Date(iso)) : '');
export const ymd = (iso) => (ok(iso) ? F.ymd.format(new Date(iso)) : '');
export const fmtTime = (iso) => (ok(iso) ? F.time.format(new Date(iso)).toUpperCase() : '—');
export const fmtDateTime = (iso) => (ok(iso) ? `${F.date.format(new Date(iso))}, ${fmtTime(iso)} ${CONFIG.TZ_LABEL}` : '—');
export function fmtRange(a, b) {
  if (!ok(a)) return '—';
  if (!ok(b)) return fmtDate(a);
  return ymd(a) === ymd(b) ? `${fmtDate(a)}` : `${fmtDate(a)} – ${fmtDate(b)}`;
}
const RTF = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
export function fmtRelative(iso, now = clock.now()) {
  if (!ok(iso)) return '';
  const diff = new Date(iso).getTime() - now; const a = Math.abs(diff);
  const m = 60e3, h = 60 * m, d = 24 * h;
  if (a < m) return 'just now';
  if (a < h) return RTF.format(Math.round(diff / m), 'minute');
  if (a < d) return RTF.format(Math.round(diff / h), 'hour');
  if (a < 30 * d) return RTF.format(Math.round(diff / d), 'day');
  return fmtDate(iso);
}
export const fmtINR = (n) => (n == null || n === '' || isNaN(n) ? '—' : '₹' + Number(n).toLocaleString('en-IN'));
export function fmtBytes(n) { if (!n) return '0 B'; const u = ['B', 'KB', 'MB']; let i = 0; while (n >= 1024 && i < 2) { n /= 1024; i++; } return `${n.toFixed(i ? 1 : 0)} ${u[i]}`; }
/** <input type=datetime-local> value <-> ISO, interpreted in IST */
export function toISTInput(iso) { if (!ok(iso)) return ''; return new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 16); }
export function fromISTInput(v) { if (!v) return null; const d = new Date(v + ':00+05:30'); return isNaN(d) ? null : d.toISOString(); }
export function pad(n) { return String(Math.floor(n)).padStart(2, '0'); }
export function splitDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, total: s };
}
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
export const plural = (n, a, b = a + 's') => `${n} ${n === 1 ? a : b}`;
export const titleCase = (s = '') => s.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/* ---------- event phase (registration / event) ---------- */
export function getPhase(ev, now = clock.now()) {
  const t = (x) => (x ? new Date(x).getTime() : null);
  const open = t(ev.registrationOpenDate), dl = t(ev.registrationDeadline), st = t(ev.eventDate), en = t(ev.eventEndDate);
  if (en && now >= en) return { key: 'completed', label: 'Event concluded', target: null };
  if (st && now >= st) return { key: 'live', label: 'Challenge live', target: en ? ev.eventEndDate : null, targetLabel: 'Event ends in' };
  const reg = ev.registrationStatus;
  if (reg === 'open') return { key: 'open', label: 'Registration open', target: dl ? ev.registrationDeadline : (st ? ev.eventDate : null), targetLabel: dl ? 'Registration closes in' : 'Challenge begins in' };
  if (reg === 'upcoming') return { key: 'upcoming', label: 'Registration opens soon', target: open ? ev.registrationOpenDate : null, targetLabel: 'Registration opens in' };
  if (reg === 'closed') return { key: 'closed', label: 'Registration closed', target: st ? ev.eventDate : null, targetLabel: 'Challenge begins in' };
  return { key: 'tbd', label: 'Details to be announced', target: st ? ev.eventDate : null, targetLabel: 'Challenge begins in' };
}
export function timelineStatus(item, now = clock.now()) {
  if (item.status === 'cancelled') return 'cancelled';
  const s = new Date(item.startAt).getTime(), e = item.endAt ? new Date(item.endAt).getTime() : s;
  if (now < s) return item.status === 'rescheduled' ? 'rescheduled' : 'upcoming';
  if (now <= e) return 'live';
  return 'completed';
}
export const STATUS_TONE = {
  open: 'ok', live: 'ok', approved: 'ok', verified: 'ok', submitted: 'ok', completed: 'plain', upcoming: 'info', pending: 'warn', running: 'ok',
  correction_requested: 'warn', rescheduled: 'warn', closed: 'bad', rejected: 'bad', cancelled: 'bad', ended: 'bad', locked: 'bad',
  not_started: 'plain', unpaid: 'warn', draft: 'plain', published: 'ok', hidden: 'plain', tbd: 'plain', not_open: 'plain', released: 'ok',
};
export const STATUS_LABEL = { pending: 'Pending review', correction_requested: 'Correction requested', not_started: 'Not started', not_open: 'Not open yet' };
export function badge(status, label) {
  const tone = STATUS_TONE[status] || 'plain';
  const cls = tone === 'plain' ? 'badge' : `badge badge--${tone}`;
  return html`<span class="${cls}${status === 'live' || status === 'running' ? ' badge--live' : ''}">${label || STATUS_LABEL[status] || titleCase(status)}</span>`;
}

/* ---------- feedback: toasts ---------- */
export function toast(message, type = 'info', timeout = 4500) {
  let host = $('#toasts');
  if (!host) { host = document.createElement('div'); host.id = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.append(host); }
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  const ic = type === 'ok' ? 'circle-check' : type === 'bad' ? 'circle-alert' : type === 'warn' ? 'triangle-alert' : 'info';
  el.innerHTML = `${icon(ic, 18)}<div>${esc(message)}</div><button type="button" aria-label="Dismiss">${icon('x', 14)}</button>`;
  const close = () => { el.classList.add('is-out'); setTimeout(() => el.remove(), 260); };
  el.querySelector('button').onclick = close;
  host.append(el);
  if (timeout) setTimeout(close, timeout);
  return close;
}

/* ---------- dialogs (native <dialog>: focus trap + Esc for free) ---------- */
export function openDialog({ title, body, footer, size = '', drawer = false, onClose, description }) {
  const dlg = document.createElement('dialog');
  dlg.className = drawer ? 'drawer modal' : `modal ${size ? 'modal--' + size : ''}`;
  dlg.setAttribute('aria-labelledby', 'dlg-title');
  dlg.innerHTML = `<div class="modal__card"><header class="modal__head"><div><h3 id="dlg-title">${esc(title)}</h3>${description ? `<p class="small muted mt-2">${esc(description)}</p>` : ''}</div><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x', 18)}</button></header><div class="modal__body"></div>${footer === false ? '' : '<footer class="modal__foot"></footer>'}</div>`;
  const bodyEl = dlg.querySelector('.modal__body'), footEl = dlg.querySelector('.modal__foot');
  const setBody = (c) => { if (c instanceof Node) bodyEl.replaceChildren(c); else bodyEl.innerHTML = renderVal(c); };
  const setFooter = (c) => { if (footEl) footEl.innerHTML = renderVal(c); };
  setBody(body); if (footer) setFooter(footer);
  const close = (v) => { dlg.close(); dlg.remove(); onClose && onClose(v); };
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-close]')) close(); });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(dlg); dlg.showModal();
  return { el: dlg, body: bodyEl, foot: footEl, close, setBody, setFooter };
}
/** Confirm / reason prompt. Resolves to true | reason string | null (cancelled). */
export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, reason = false, reasonLabel = 'Reason (recorded in the audit log)' }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const d = openDialog({
      title, onClose: () => finish(null),
      body: html`<p>${message}</p>${reason ? field({ name: 'reason', label: reasonLabel, type: 'textarea', required: true, rows: 3 }) : ''}`,
      footer: html`<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn--danger-solid' : 'btn--primary'}" data-ok>${confirmLabel}</button>`,
    });
    d.el.querySelector('[data-ok]').onclick = () => {
      if (reason) { const t = d.el.querySelector('textarea'); if (!t.value.trim()) { setFieldError(t.closest('.field'), 'A reason is required.'); t.focus(); return; } finish(t.value.trim()); }
      else finish(true);
      d.close();
    };
  });
}

/* ---------- states ---------- */
export const skeleton = (lines = 3) => html`<div class="skel-block" aria-busy="true" aria-label="Loading">${Array.from({ length: lines }, (_, i) => html`<span class="skel" style="height:${i === 0 ? 28 : 16}px;width:${i === 0 ? 40 : 90 - i * 12}%"></span>`)}</div>`;
export const emptyState = ({ icon: ic = 'inbox', title, text, action } = {}) => html`<div class="state"><span class="state__icon">${icon(ic, 22)}</span><h3>${title}</h3>${text ? html`<p>${text}</p>` : ''}${action || ''}</div>`;
export const errorState = (err, retry = true) => html`<div class="state state--bad" role="alert"><span class="state__icon">${icon('circle-alert', 22)}</span><h3>Something went wrong</h3><p>${err?.message || 'The request failed.'}</p>${retry ? html`<button class="btn btn--sm" data-retry>${icon('refresh-cw', 14)} Try again</button>` : ''}</div>`;

/* ---------- forms ---------- */
export function field(f, v) {
  const id = 'f_' + f.name, val = v ?? f.value ?? '';
  const hint = f.hint ? html`<p class="hint" id="${id}_h">${f.hint}</p>` : '';
  const d = `aria-describedby="${id}_h ${id}_e"`;
  const req = f.required ? 'required' : '';
  const label = html`<label for="${id}">${f.label}${f.required ? html`<span class="req" aria-hidden="true">*</span>` : ''}</label>`;
  const wrap = (inner, extra = '') => html`<div class="field ${f.wide ? 'field--wide' : ''} ${extra}" data-field="${f.name}">${inner}${hint}<p class="err" id="${id}_e" role="alert"></p></div>`;
  switch (f.type) {
    case 'textarea': case 'lines':
      return wrap(html`${label}<textarea class="textarea" id="${id}" name="${f.name}" rows="${f.rows || 4}" ${raw(req)} ${raw(d)} placeholder="${f.placeholder || ''}" ${f.maxlength ? raw(`maxlength="${f.maxlength}"`) : ''}>${f.type === 'lines' && Array.isArray(val) ? val.join('\n') : val}</textarea>`);
    case 'select':
      return wrap(html`${label}<select class="select" id="${id}" name="${f.name}" ${raw(req)} ${raw(d)}>${f.placeholder !== false ? html`<option value="">${f.placeholder || 'Select…'}</option>` : ''}${(f.options || []).map((o) => html`<option value="${o.value}" ${String(o.value) === String(val) ? raw('selected') : ''}>${o.label}</option>`)}</select>`);
    case 'checkbox':
      return html`<div class="field ${f.wide ? 'field--wide' : ''}" data-field="${f.name}"><label class="check"><input type="checkbox" id="${id}" name="${f.name}" ${val ? raw('checked') : ''}><span>${f.label}${f.hint ? html`<br><span class="hint">${f.hint}</span>` : ''}</span></label></div>`;
    case 'file': {
      const up = CONFIG.UPLOAD[f.kind || 'doc'];
      return wrap(html`${label}<div class="filepick" data-filepick><span class="filepick__icon">${icon(f.kind === 'image' ? 'image' : 'upload', 20)}</span><div class="filepick__meta"><div class="filepick__name">${val?.name || 'Choose a file'}</div><div class="filepick__hint">${up.label}</div></div><input type="file" id="${id}" name="${f.name}" accept="${up.accept}" data-kind="${f.kind || 'doc'}" ${raw(req)} ${raw(d)}></div>`);
    }
    default:
      return wrap(html`${label}<input class="input" id="${id}" name="${f.name}" type="${f.type === 'datetime' ? 'datetime-local' : f.type || 'text'}" value="${f.type === 'datetime' ? toISTInput(val) : val}" ${raw(req)} ${raw(d)} ${f.placeholder ? raw(`placeholder="${esc(f.placeholder)}"`) : ''} ${f.min != null ? raw(`min="${f.min}"`) : ''} ${f.max != null ? raw(`max="${f.max}"`) : ''} ${f.step ? raw(`step="${f.step}"`) : ''} ${f.maxlength ? raw(`maxlength="${f.maxlength}"`) : ''} ${f.autocomplete ? raw(`autocomplete="${f.autocomplete}"`) : ''} ${f.inputmode ? raw(`inputmode="${f.inputmode}"`) : ''} ${f.readonly ? raw('readonly') : ''}>`);
  }
}
export const fieldsHtml = (fields, values = {}) => html`${fields.map((f) => field(f, values[f.name]))}`;

export function setFieldError(wrap, msg) {
  if (!wrap) return;
  wrap.classList.toggle('has-error', !!msg);
  const e = wrap.querySelector('.err'); if (e) e.textContent = msg || '';
  const i = wrap.querySelector('input,select,textarea'); if (i) i.setAttribute('aria-invalid', msg ? 'true' : 'false');
}
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^(?:\+91[\s-]?)?[6-9]\d{9}$/;
export const isEmail = (s) => EMAIL.test(String(s).trim());
export const isPhone = (s) => PHONE.test(String(s).replace(/[\s-]/g, '').replace(/^\+91/, '+91'));
export const isHttpUrl = (s) => { try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; } };
export const isGithubRepo = (s) => /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?(\.git)?$/.test(String(s).trim());

export function readFields(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.name]; if (!el) continue;
    if (f.type === 'checkbox') out[f.name] = el.checked;
    else if (f.type === 'file') out[f.name] = el.files?.[0] || form.__files?.[f.name] || null;
    else if (f.type === 'number') out[f.name] = el.value === '' ? null : Number(el.value);
    else if (f.type === 'datetime') out[f.name] = fromISTInput(el.value);
    else if (f.type === 'lines') out[f.name] = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else out[f.name] = el.value.trim();
  }
  return out;
}
export function validateFields(form, fields, extra = {}) {
  let first = null;
  for (const f of fields) {
    const wrap = form.querySelector(`[data-field="${f.name}"]`); if (!wrap) continue;
    const el = form.elements[f.name]; if (!el || el.disabled) continue;
    let msg = '';
    if (f.type === 'file') {
      const file = el.files?.[0] || form.__files?.[f.name];
      if (!file && f.required) msg = 'Please choose a file.';
      else if (file && file instanceof File) {
        const up = CONFIG.UPLOAD[f.kind || 'doc'];
        if (!up.accept.split(',').includes(file.type)) msg = `Unsupported file type. ${up.label}.`;
        else if (file.size > up.maxMB * 1048576) msg = `File is too large (max ${up.maxMB} MB).`;
      }
    } else if (f.type !== 'checkbox') {
      const v = el.value.trim();
      if (!v) { if (f.required) msg = 'This field is required.'; }
      else if (f.type === 'email' && !isEmail(v)) msg = 'Enter a valid email address.';
      else if (f.type === 'tel' && !isPhone(v)) msg = 'Enter a valid 10-digit Indian mobile number.';
      else if (f.type === 'url' && !isHttpUrl(v)) msg = 'Enter a valid URL starting with https://';
      else if (f.type === 'number' && (isNaN(Number(v)) || (f.min != null && Number(v) < f.min) || (f.max != null && Number(v) > f.max))) msg = `Enter a number${f.min != null ? ` between ${f.min} and ${f.max ?? '∞'}` : ''}.`;
      else if (f.minlength && v.length < f.minlength) msg = `Use at least ${f.minlength} characters.`;
      else if (f.validate) msg = f.validate(v, form) || '';
    } else if (f.required && !el.checked) msg = 'Please confirm to continue.';
    setFieldError(wrap, msg);
    if (msg && !first) first = el;
  }
  if (first) { first.focus(); first.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  return !first;
}
/** File picker preview — call once per root. */
export function bindFilePickers(root) {
  root.addEventListener('change', (e) => {
    const input = e.target.closest('[data-filepick] input[type=file]'); if (!input) return;
    const box = input.closest('[data-filepick]'), file = input.files[0];
    box.querySelector('.filepick__name').textContent = file ? file.name : 'Choose a file';
    box.querySelector('.filepick__hint').textContent = file ? fmtBytes(file.size) : CONFIG.UPLOAD[input.dataset.kind || 'doc'].label;
    const ic = box.querySelector('.filepick__icon');
    if (file && file.type.startsWith('image/')) { const img = new Image(); img.alt = ''; img.src = URL.createObjectURL(file); ic.replaceChildren(img); }
    setFieldError(input.closest('.field'), '');
  });
}
/** Convert a File to a small JSON-safe record (used only by the mock layer). */
export async function fileToRecord(file, maxPx = 640) {
  if (!file) return null;
  if (!(file instanceof File)) return file;
  const rec = { name: file.name, size: file.size, type: file.type };
  if (file.type.startsWith('image/')) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      rec.dataUrl = c.toDataURL('image/jpeg', 0.78);
    } catch { /* leave metadata only */ }
  }
  return rec;
}
export async function copyText(text, msg = 'Copied to clipboard') {
  try { await navigator.clipboard.writeText(text); toast(msg, 'ok', 2000); } catch { toast('Copy failed — select and copy manually.', 'warn'); }
}
/** Disable a button while an async action runs */
export async function withLoading(btn, fn) {
  btn.classList.add('is-loading'); btn.disabled = true;
  try { return await fn(); } finally { btn.classList.remove('is-loading'); btn.disabled = false; }
}

/* ---------- countdown ---------- */
export function countdownHtml(parts = ['d', 'h', 'm', 's']) {
  const L = { d: 'Days', h: 'Hrs', m: 'Min', s: 'Sec' };
  return html`<div class="countdown" role="timer" aria-label="Countdown">${parts.map((p, i) => html`${i ? html`<span class="countdown__sep" aria-hidden="true">:</span>` : ''}<div class="countdown__seg"><span class="countdown__val" data-cd="${p}">--</span><span class="countdown__lab">${L[p]}</span></div>`)}</div>`;
}
/** Drives any element containing [data-cd] segments toward a target ISO. Returns stop(). */
export function runCountdown(root, targetISO, { onDone, serverNowAt } = {}) {
  const target = new Date(targetISO).getTime(); let last = {}; let timer;
  const vals = {}; $$('[data-cd]', root).forEach((e) => (vals[e.dataset.cd] = e));
  const hasDays = !!vals.d;
  const paint = () => {
    const rem = target - clock.now();
    let { d, h, m, s, total } = splitDuration(rem);
    if (!hasDays) h += d * 24;
    const next = { d: pad(d), h: pad(h), m: pad(m), s: pad(s) };
    for (const k in vals) if (last[k] !== next[k]) { vals[k].textContent = next[k]; if (k === 's' || last[k] !== undefined) { vals[k].classList.remove('tick'); void vals[k].offsetWidth; vals[k].classList.add('tick'); } }
    last = next;
    if (total <= 0) { clearInterval(timer); onDone && onDone(); }
  };
  paint(); timer = setInterval(paint, 1000);
  return () => clearInterval(timer);
}

/* ---------- misc ---------- */
export function revealOnScroll(root = document) {
  const els = $$('.reveal', root);
  if (!('IntersectionObserver' in window)) return els.forEach((e) => e.classList.add('is-in'));
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}
export function setTitle(t, eventName) { document.title = eventName ? `${t} · ${eventName}` : t; }
export function pickDomainClass(accent) { return 'dom-' + (['blue', 'amber', 'green', 'coral', 'teal', 'violet'].includes(accent) ? accent : 'blue'); }
export function downloadJSON(name, obj) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' })); a.download = name; a.click(); }
export { href };
