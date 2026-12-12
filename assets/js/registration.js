/* registration.js — entry paths + reusable multi-step wizard (leader / member / executive) */
(function (HX) {
  'use strict';
  const { html, raw, icon, $, $$ } = HX;
  const P = HX.pages;
  const yr = () => HX.cfg.yearOptions;
  const nextSteps = (items) => html`<ol class="next-list">${items.map((s) => html`<li><div><b>${s[0]}</b><p>${s[1]}</p></div></li>`)}</ol>`;
  const watchApprovalStatus = (host, statusToken, initial, render, hasPending) => {
    let checking = false, lastChecked = 0, pending = hasPending(initial);
    let timer;
    const check = async (button) => {
      if (!pending || checking || Date.now() - lastChecked < 60000) return;
      checking = true;
      lastChecked = Date.now();
      if (button) { button.disabled = true; button.classList.add('is-loading'); }
      try {
        const status = await HX.api.post('/auth/registration-status', { statusToken });
        if (!status.registered) throw new Error('No application was found for this email.');
        render(status);
        pending = hasPending(status);
        const error = $('[data-status-error]', host);
        if (error) { error.textContent = ''; error.hidden = true; }
        const refreshButton = $('[data-refresh-status]', host);
        if (refreshButton) refreshButton.hidden = !pending;
        if (!pending && timer) clearInterval(timer);
      } catch (error) {
        const message = $('[data-status-error]', host);
        if (message) { message.textContent = 'Could not refresh status: ' + error.message; message.hidden = false; }
      } finally {
        checking = false;
        if (button) { button.disabled = false; button.classList.remove('is-loading'); }
      }
    };
    HX.on(host, 'click', '[data-refresh-status]', (e, button) => check(button));
    const refreshWhenActive = () => { if (!document.hidden) check(); };
    const refreshButton = $('[data-refresh-status]', host);
    if (refreshButton) refreshButton.hidden = !pending;
    if (pending) {
      timer = window.setInterval(refreshWhenActive, 60000);
      document.addEventListener('visibilitychange', refreshWhenActive);
      window.addEventListener('focus', refreshWhenActive);
    }
  };

  /* ----------------------------- generic wizard ----------------------------- */
  function wizard(el, cfg) {
    const st = cfg.state || {}; let i = 0, back = false; const steps = cfg.steps;
    const privateDraftFields = new Set([
      "password",
      "confirmPassword",
      "confirm",
      "photo",
      "photoCrop",
      "photoCropSource",
    ]);
    let restoredDraft = false, draftErrorShown = false, saveCurrentForm = () => {};
    const saveDraft = () => {
      if (!cfg.draftKey) return;
      const state = {};
      Object.keys(st).forEach((key) => {
        const value = st[key];
        if (
          privateDraftFields.has(key) ||
          /password|photo|confirm/i.test(key) ||
          typeof File !== "undefined" && value instanceof File ||
          typeof value === "string" && value.startsWith("data:")
        ) return;
        state[key] = value;
      });
      try {
        sessionStorage.setItem(cfg.draftKey, JSON.stringify({ step: i, state }));
      } catch (error) {
        if (!draftErrorShown) {
          draftErrorShown = true;
          HX.toast("Your registration draft could not be saved in this browser.", "err");
        }
      }
    };
    const clearDraft = () => {
      if (!cfg.draftKey) return;
      saveCurrentForm = () => {};
      try {
        sessionStorage.removeItem(cfg.draftKey);
      } catch (error) {
        HX.toast("Your submitted registration draft could not be cleared from this browser.", "err");
      }
    };
    if (cfg.draftKey) {
      window.addEventListener("pagehide", () => saveCurrentForm());
      try {
        const saved = JSON.parse(sessionStorage.getItem(cfg.draftKey) || "null");
        if (saved && saved.state && typeof saved.state === "object") {
          Object.keys(saved.state).forEach((key) => {
            if (
              /^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) &&
              !privateDraftFields.has(key) &&
              !/password|photo|confirm/i.test(key)
            ) st[key] = saved.state[key];
          });
          if (Number.isInteger(saved.step)) {
            i = Math.max(0, Math.min(saved.step, steps.length - 1));
            if (Number.isInteger(cfg.sensitiveStep) && i > cfg.sensitiveStep)
              i = cfg.sensitiveStep;
          }
          restoredDraft = true;
        }
      } catch (error) {
        HX.toast("The saved registration draft could not be restored.", "err");
      }
    }
    const defsOf = (s) => (s.fields ? s.fields(st) : []).concat(s.confirm ? [{ name: 'confirm', type: 'checkbox', label: s.confirm, required: true }] : []);
    function draw() {
      const s = steps[i], last = i === steps.length - 1;
      HX.mount(el, html`<section class="section" style="padding-top:clamp(32px,5vw,64px)"><div class="container wiz"><aside class="wiz-rail"><div><a class="wiz-back" href="${HX.url(HX.page === 'reg-executive' ? 'executive/login.html' : 'register/index.html')}">${icon('arrow-left', { size: 13 })} ${HX.page === 'reg-executive' ? 'Executive sign in' : 'All entry paths'}</a><h1 style="margin-top:12px">${cfg.title}</h1></div>
        <div class="wiz-mob"><span>Step ${i + 1} of ${steps.length}</span><span>${s.title}</span></div>
        <ol class="wiz-steps">${steps.map((x, k) => html`<li class="${k === i ? 'on' : k < i ? 'done' : ''}" ${k === i ? raw('aria-current="step"') : ''}>${x.title}</li>`)}</ol>
        ${cfg.needs ? html`<div class="wiz-need"><h4>Keep ready</h4><ul>${cfg.needs.map((n) => html`<li>${n}</li>`)}</ul></div>` : ''}</aside>
        <div class="wiz-main panel"><header class="wiz-head"><span class="eyebrow">Step ${i + 1} of ${steps.length}</span><h2>${s.title}</h2>${s.desc ? html`<p>${s.desc}</p>` : ''}${cfg.draftKey ? html`<p class="field-hint" role="status">${restoredDraft ? 'Saved draft restored. ' : ''}Your progress saves in this tab automatically; passwords, photos, and confirmation are not saved.</p>` : ''}</header>
        <form class="wiz-body ${back ? 'back' : ''} form-grid" novalidate>${s.render ? s.render(st) : HX.fields.render(defsOf(s), st)}${s.render && s.confirm ? HX.fields.render(defsOf(s).slice(-1), st) : ''}<p class="form-err" role="alert" hidden></p></form>
        <footer class="wiz-foot"><button class="btn btn-ghost" type="button" data-back ${i === 0 ? 'disabled' : ''}>${icon('arrow-left', { size: 16 })} Back</button><button class="btn btn-primary" type="button" data-next>${last ? cfg.submitLabel || 'Submit' : 'Continue'} ${last ? '' : icon('arrow-right', { size: 16 })}</button></footer></div></div></section>`);
      const form = $('form', el); HX.fields.bind(form);
      if (cfg.draftKey) {
        const persistFormDraft = () => {
          const values = HX.fields.read(form, defsOf(s));
          Object.keys(values).forEach((key) => {
            if (
              !privateDraftFields.has(key) &&
              !/password|photo|confirm/i.test(key) &&
              !(typeof File !== "undefined" && values[key] instanceof File)
            ) st[key] = values[key];
          });
          saveDraft();
        };
        saveCurrentForm = persistFormDraft;
        const saveFormDraft = HX.debounce(persistFormDraft, 250);
        form.addEventListener("input", saveFormDraft);
        form.addEventListener("change", saveFormDraft);
      }
      HX.passwordToggle(form);
      defsOf(s).forEach((d) => { if (d.type === 'file' && st[d.name]) { const lab = form.querySelector('label.file-drop[for="f-' + d.name + '"] .file-name'); if (lab) lab.textContent = st[d.name].name + ' (kept)'; } });
      if (s.bind) s.bind(form, st, { next: go, form });
      const first = form.querySelector('input:not([type=hidden]),select,textarea'); if (first && !s.render) first.focus({ preventScroll: true });
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - 80), behavior: 'smooth' });
    }
    const showForm = (m) => { const e = $('.form-err', el); e.textContent = m; e.hidden = !m; };
    async function go() {
      const s = steps[i], form = $('form', el), btn = $('[data-next]', el); showForm('');
      if (btn.disabled) return;
      const defs = defsOf(s).map((d) => (d.type === 'file' && st[d.name] ? Object.assign({}, d, { current: true }) : d));
      if (defs.length) {
        const vals = HX.fields.read(form, defs), errs = HX.fields.validate(defs, vals); HX.fields.showErrors(form, errs);
        if (Object.keys(errs).length) { const f = form.querySelector('[aria-invalid="true"]'); if (f) f.focus(); return; }
        defs.forEach((d) => { if (d.type === 'heading') return; if (d.type === 'file' && !vals[d.name]) return; st[d.name] = vals[d.name]; });
      }
      if (s.check) {
        btn.disabled = true; btn.classList.add('is-loading');
        try { const m = await s.check(st, form); if (m) { showForm(m); return; } }
        catch (e) { showForm(e.message || 'Could not verify this information. Try again.'); return; }
        finally { btn.disabled = false; btn.classList.remove('is-loading'); }
      }
      if (i === steps.length - 1) {
        btn.disabled = true; btn.classList.add('is-loading');
        try { const r = await cfg.submit(st); clearDraft(); cfg.success(el, r, st); window.scrollTo({ top: 0, behavior: 'smooth' }); }
        catch (e) {
          btn.disabled = false; btn.classList.remove('is-loading');
          const f = e.fields || {}; const k = Object.keys(f)[0];
          if (k) { const idx = steps.findIndex((x) => defsOf(x).some((d) => d.name === k)); if (idx >= 0) { i = idx; back = true; draw(); HX.fields.showErrors($('form', el), f); showForm(e.message); return; } }
          showForm(e.message);
        }
        return;
      }
      i++; back = false; saveDraft(); draw();
    }
    HX.on(el, 'click', '[data-next]', go); HX.on(el, 'click', '[data-back]', () => { if (i > 0) { i--; back = true; draw(); } });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input:not([type=file]):not([type=checkbox])') && !e.target.closest('[data-noenter]')) { e.preventDefault(); go(); } });
    draw();
  }

  const closedView = (el, st) => HX.mount(el, html`<section class="section"><div class="container closed">${HX.empty({ icon: 'lock', title: st.label, text: 'Team registration is not accepting new applications right now. Check back for updates or contact the organisers.', action: '<a class="btn btn-primary" href="' + HX.url('contact.html') + '">Contact organisers</a>' })}</div></section>`);
  const review = (groups) => html`<div class="review" style="grid-column:1/-1">${groups.map((g) => html`<section><h3>${g[0]}</h3><dl class="kv">${g[1].map((r) => html`<dt>${r[0]}</dt><dd>${r[1] == null || r[1] === '' ? '—' : r[1]}</dd>`)}</dl></section>`)}</div>`;
  const person = (st) => [['Name', st.name], ['Email', st.email], ['Phone', st.phone], ['College', st.college], ['Department', st.department], ['Year', st.year], ['Section', st.section]];
  const personDefs = () => [
    { name: 'name', label: 'Full name', required: true, autocomplete: 'name' }, { name: 'email', label: 'Email address', type: 'email', required: true, autocomplete: 'email' },
    { name: 'phone', label: 'Phone', type: 'tel', required: true, autocomplete: 'tel', hint: '10-digit mobile number' }, { name: 'college', label: 'College', required: true },
    { name: 'department', label: 'Department', required: true }, { name: 'year', label: 'Year', type: 'select', required: true, options: yr() }, { name: 'section', label: 'Section', required: true, maxlength: 6 }
  ];

  /* ============================= INDEX ============================= */
  P['reg-index'] = async () => location.replace(HX.url('register/leader.html'));

  /* ============================= LEADER ============================= */
  P['reg-leader'] = async ({ el }) => {
    HX.setTitle('Register a team'); const c = HX.ed || {}, es = HX.eventState(); if (es.key !== 'open') return closedView(el, es);
    const opts = await HX.api.get('/public/options'); const fee = Number(c.registrationFee) || 0;
    const sizes = []; for (let n = c.teamSizeMin || 1; n <= (c.teamSizeMax || 4); n++) sizes.push({ value: n, label: n + (n === 1 ? ' member' : ' members') });
    const st = { members: [] };
    const memberEmailResults = new Map();
    const getMemberEmailStatus = (email) => {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      const cached = memberEmailResults.get(normalizedEmail);
      if (cached && cached.result && Date.now() - cached.checkedAt < 60000)
        return Promise.resolve(cached.result);
      if (cached && cached.promise) return cached.promise;
      const pending = HX.api.post('/auth/registration-status', { email: normalizedEmail })
        .then((result) => {
          memberEmailResults.set(normalizedEmail, { result, checkedAt: Date.now() });
          return result;
        })
        .catch((error) => {
          memberEmailResults.delete(normalizedEmail);
          throw error;
        });
      memberEmailResults.set(normalizedEmail, { promise: pending });
      return pending;
    };
    const total = () => (Number(st.teamSize) || 0) * fee;
    const pay = c.payment || {};
    const teamFields = () => [
      { name: 'teamName', label: 'Team name', required: true, maxlength: 40, full: true },
      { name: 'teamSize', label: 'Team size', type: 'select', required: true, options: sizes, hint: 'Including you.' },
      { name: 'domainId', label: 'Domain', type: 'select', required: true, options: opts.domains.map((d) => {
        const capacity = d.isFull ? 'Full' : d.availableTeams == null ? 'Open' : d.availableTeams + (d.availableTeams === 1 ? ' team spot' : ' team spots') + ' available';
        return { value: d.id, label: d.name + ' — ' + capacity };
      }), hint: 'Each submitted team reserves one spot until it is rejected or deleted.' }
    ];
    const steps = [
      { title: 'Team', desc: 'Name your team and choose the domain you will compete in.', fields: teamFields,
        render: (s) => html`${HX.fields.render(teamFields(), s)}<p class="field-full domain-capacity-note" data-domain-capacity role="status">Choose a domain to see its current team spots.</p>`,
        bind: (form) => {
          const select = form.elements.domainId;
          const note = $('[data-domain-capacity]', form);
          const updateCapacity = () => {
            const domain = opts.domains.find((item) => item.id === select.value);
            note.classList.remove('is-available', 'is-full');
            Array.from(select.options).forEach((option) => {
              const optionDomain = opts.domains.find((item) => item.id === option.value);
              if (optionDomain) option.disabled = optionDomain.isFull;
            });
            if (!domain) {
              const openDomains = opts.domains.filter((item) => !item.isFull);
              if (opts.domains.length && !openDomains.length) {
                note.classList.add('is-full');
                note.textContent = 'All domains are full. Registration spots may reopen if an application is rejected or deleted.';
              } else {
                note.textContent = 'Choose a domain to see its current team spots.';
              }
              return;
            }
            if (domain.isFull) {
              note.classList.add('is-full');
              note.textContent = 'This domain is full. Choose another domain.';
            } else if (domain.availableTeams == null) {
              note.classList.add('is-available');
              note.textContent = 'This domain has no team limit.';
            } else {
              note.classList.add('is-available');
              note.textContent = domain.availableTeams + (domain.availableTeams === 1 ? ' team spot is' : ' team spots are') + ' available.';
            }
          };
          form.addEventListener('change', (event) => {
            if (event.target === select) updateCapacity();
          });
          updateCapacity();
        } },
      { title: 'Team leader', desc: 'Your details and password. This is the only account for your team.', fields: () => personDefs().concat([{ name: 'password', label: 'Password', type: 'password', required: true, minlength: 12, maxlength: 128, autocomplete: 'new-password', hint: 'Use at least 12 characters.' }, { name: 'confirmPassword', label: 'Confirm password', type: 'password', required: true, minlength: 12, maxlength: 128, autocomplete: 'new-password' }]),
        check: async (s) => {
          if (s.password !== s.confirmPassword) return 'Passwords do not match.';
          const current = await HX.api.post('/auth/registration-status', { email: s.email });
          return current.registered ? (current.message || 'An application already exists for this email.') : null;
        } },
      { title: 'Members', desc: 'Add the rest of the roster. Team members do not create accounts or sign in.',
        fields: () => { const n = Number(st.teamSize) - 1, d = []; for (let k = 0; k < n; k++) d.push({ type: 'heading', label: 'Member ' + (k + 2) }, { name: 'm' + k + '_name', label: 'Full name', required: true, skip: false }, { name: 'm' + k + '_email', label: 'Email', type: 'email', required: true, hint: 'Availability is checked automatically.' }, { name: 'm' + k + '_phone', label: 'Phone', type: 'tel', required: true }); return d; },
        render: (s) => { const n = Number(s.teamSize) - 1; if (n < 1) return html`<p class="field-full muted" style="grid-column:1/-1">You are registering a one-person team. Continue to payment.</p>`; return html`${Array.from({ length: n }, (_, k) => html`<div class="member-row"><h3>Member ${k + 2}</h3>${HX.fields.render([{ name: 'm' + k + '_name', label: 'Full name', required: true }, { name: 'm' + k + '_email', label: 'Email', type: 'email', required: true, hint: 'Availability is checked automatically.' }, { name: 'm' + k + '_phone', label: 'Phone', type: 'tel', required: true }], s)}</div>`)}`; },
        bind: (form, state) => {
          const inputs = Array.from(form.querySelectorAll('input[type="email"]'));
          const checks = new Map();
          const normalizeEmail = (value) => String(value || '').trim().toLowerCase();
          const showEmailStatus = (input, message, kind) => {
            const field = input.closest('[data-field]');
            const status = field.querySelector('[data-member-email-availability]');
            const problem = ['invalid', 'duplicate', 'taken', 'error'].includes(kind);
            status.textContent = message;
            status.className = 'email-availability' + (kind ? ' is-' + kind : '');
            status.setAttribute('role', problem ? 'alert' : 'status');
            status.setAttribute('aria-live', problem ? 'assertive' : 'polite');
            field.classList.toggle('has-err', ['invalid', 'duplicate', 'taken'].includes(kind));
            field.classList.toggle('has-ok', kind === 'available');
            if (['invalid', 'duplicate', 'taken'].includes(kind))
              input.setAttribute('aria-invalid', 'true');
            else if (kind === 'available')
              input.setAttribute('aria-invalid', 'false');
            else input.removeAttribute('aria-invalid');
          };
          const refreshEmail = (input) => {
            let check = checks.get(input);
            if (!check) {
              check = { value: '', status: 'idle', timer: null, request: 0 };
              checks.set(input, check);
            }
            const email = normalizeEmail(input.value);
            const changed = check.value !== email;
            if (changed) {
              clearTimeout(check.timer);
              check.timer = null;
              check.request++;
              check.value = email;
              check.status = 'idle';
            }
            if (!email) {
              check.status = 'idle';
              showEmailStatus(input, '', '');
              return;
            }
            if (input.validity.typeMismatch || input.validity.valueMissing) {
              check.status = 'invalid';
              showEmailStatus(input, 'Enter a valid email address.', 'invalid');
              return;
            }
            const matchesLeader = email === normalizeEmail(state.email);
            const matchesMember = inputs.some((other) =>
              other !== input && normalizeEmail(other.value) === email
            );
            if (matchesLeader || matchesMember) {
              if (check.status !== 'duplicate') {
                clearTimeout(check.timer);
                check.timer = null;
                check.request++;
              }
              check.status = 'duplicate';
              showEmailStatus(
                input,
                matchesLeader
                  ? 'This email is already used by the team leader.'
                  : 'This email is already used by another team member.',
                'duplicate'
              );
              return;
            }
            if (!changed && ['available', 'checking', 'invalid', 'taken', 'unverified'].includes(check.status))
              return;
            if (!changed && check.status === 'error') return;

            check.status = 'checking';
            showEmailStatus(input, 'Checking email availability...', 'checking');
            const request = ++check.request;
            check.timer = setTimeout(() => {
              check.timer = null;
              getMemberEmailStatus(email).then((result) => {
                if (check.request !== request || normalizeEmail(input.value) !== email) return;
                check.status = result.registered
                  ? 'taken'
                  : result.checkable === false
                    ? 'unverified'
                    : 'available';
                showEmailStatus(
                  input,
                  result.registered
                    ? result.message || 'This email is already registered or has an application on this platform.'
                    : result.checkable === false
                      ? 'Availability is checked when you submit.'
                      : 'Email is available.',
                  check.status
                );
              }).catch((error) => {
                if (check.request !== request || normalizeEmail(input.value) !== email) return;
                check.status = 'error';
                showEmailStatus(input, 'Could not verify this email: ' + error.message, 'error');
              });
            }, 500);
          };

          inputs.forEach((input) => {
            const field = input.closest('[data-field]');
            const status = document.createElement('p');
            status.dataset.memberEmailAvailability = '';
            status.className = 'email-availability';
            status.setAttribute('role', 'status');
            status.setAttribute('aria-live', 'polite');
            field.append(status);
          });
          form.addEventListener('input', (event) => {
            if (event.target.matches('input[type="email"]'))
              inputs.forEach(refreshEmail);
          });
          inputs.forEach(refreshEmail);
        },
        check: async (s) => {
          const n = Number(s.teamSize) - 1;
          s.members = Array.from({ length: n }, (_, k) => ({
            name: s['m' + k + '_name'],
            email: s['m' + k + '_email'],
            phone: s['m' + k + '_phone']
          }));
          const em = [s.email].concat(s.members.map((m) => m.email)).map((email) => String(email || '').trim().toLowerCase());
          if (new Set(em).size !== em.length) return 'Each team member must have a unique email address.';
          const statuses = await Promise.all(s.members.map((member) => getMemberEmailStatus(member.email)));
          const registeredIndex = statuses.findIndex((status) => status.registered);
          return registeredIndex >= 0
            ? 'Member ' + (registeredIndex + 2) + ': ' + (statuses[registeredIndex].message || 'This email is already registered or has an application on this platform.')
            : null;
        } },
      { title: 'Payment', desc: fee ? 'Pay outside this site and provide the transaction reference. Organisers verify payment manually.' : 'No registration fee is configured for this edition.',
        fields: () => (total() ? [{ name: 'payerName', label: 'Payer name (exactly as shown in bank account/transaction)', required: true, hint: 'Enter the name exactly as it appears on the bank account or transaction record.' }, { name: 'payRef', label: 'Transaction / UTR reference', required: true }, { name: 'payAmount', label: 'Amount paid (₹)', type: 'number', required: true, default: total(), min: 0 }, { name: 'payDate', label: 'Payment date', type: 'date', required: true }] : []),
        render: (s) => html`<div style="grid-column:1/-1"><div class="fee"><div class="fee-row"><span>Registered members</span><span class="mono">${s.teamSize}</span></div><div class="fee-row"><span>Fee per person</span><span class="mono">${fee ? HX.fmt.money(fee) : 'Not configured'}</span></div><div class="fee-row"><span>Total payable</span><span class="mono">${HX.fmt.money(total())}</span></div></div>
          ${total() ? html`<div class="pay-info">${pay.payee ? html`<div><span><small>Payee</small><b>${pay.payee}</b></span></div>` : ''}${pay.upiId ? html`<div><span><small>UPI ID</small><b>${pay.upiId}</b></span><button type="button" class="btn btn-ghost btn-sm" data-copy="${pay.upiId}">${icon('copy', { size: 14 })} Copy</button></div>` : ''}${pay.bankDetails ? html`<div><span><small>Bank details</small><b style="white-space:pre-line">${pay.bankDetails}</b></span></div>` : ''}${pay.instructions ? html`<div><span><small>Instructions</small>${pay.instructions}</span></div>` : ''}${!pay.payee && !pay.upiId && !pay.bankDetails ? html`<div class="muted">Payment instructions have not been published yet. Contact the organisers before paying.</div>` : ''}</div>` : ''}</div>${HX.fields.render(total() ? [{ name: 'payerName', label: 'Payer name (exactly as shown in bank account/transaction)', required: true, hint: 'Enter the name exactly as it appears on the bank account or transaction record.' }, { name: 'payRef', label: 'Transaction / UTR reference', required: true }, { name: 'payAmount', label: 'Amount paid (₹)', type: 'number', required: true, default: total(), min: 0 }, { name: 'payDate', label: 'Payment date', type: 'date', required: true }] : [], Object.assign({ payAmount: total() }, s))}`,
        bind: (form) => form.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) HX.copy(b.dataset.copy); }),
        check: (s) => (total() && Number(s.payAmount) !== total() ? 'Amount paid must equal the total payable (' + HX.fmt.money(total()) + ').' : null) },
      { title: 'Review', confirm: 'I confirm the information is accurate and every team member listed is aware of this registration.', desc: 'Check everything. Your application goes to the organisers for review and approval.',
        render: (s) => html`${review([['Team', [['Team name', s.teamName], ['Size', s.teamSize], ['Domain', (opts.domains.find((d) => d.id === s.domainId) || {}).name]]], ['Team leader', person(s)], ['Members', s.members.length ? s.members.map((m, k) => ['Member ' + (k + 2), m.name + ' · ' + m.email + ' · ' + m.phone]) : [['—', 'No other members']]], ['Payment', [['Reference', s.payRef], ['Date', s.payDate]]]])}` }
    ];
    wizard(el, { title: 'Team leader registration', steps, state: st, draftKey: 'kquest.registration.team-draft', sensitiveStep: 1, submitLabel: 'Submit application', needs: ['Name, email and phone of every member', 'Payment instructions are shown in the Payment step.'],
      submit: (s) => HX.api.post('/register/leader', { password: s.password, teamName: s.teamName, teamSize: s.teamSize, domainId: s.domainId, name: s.name, email: s.email, phone: s.phone, college: s.college, department: s.department, year: s.year, section: s.section, members: s.members, payment: total() ? { payerName: s.payerName, reference: s.payRef, amount: s.payAmount, date: s.payDate } : null }),
      success: (host, r) => {
        HX.mount(host, HX.pendingApplicationView(r.teamName, false));
      } });
    HX.on(el, 'click', '[data-copy]', (e, b) => HX.copy(b.dataset.copy));
  };

  /* ============================= MEMBER ============================= */
  /* Team members never register separately: the leader submits the full roster
     at registration time. Members sign in with their email after approval. */
  P['reg-member'] = async ({ el }) => {
    HX.setTitle('Join a team');
    HX.mount(el, html`<section class="section"><div class="container closed">${HX.empty({ icon: 'users', title: 'Members do not register here', text: 'Your team leader adds every member during team registration. Once the team is approved, sign in with your email instead.', action: '<a class="btn btn-primary" href="' + HX.url('participant/login.html') + '">Sign in</a>' })}</div></section>`);
  };

  /* ============================= EXECUTIVE ============================= */
  P['reg-executive'] = async ({ el }) => {
    HX.setTitle('Executive registration'); const o = await HX.api.get('/public/options'); const st = {};
    if (!o.clubs.length || !o.designations.length) { HX.mount(el, html`<section class="section"><div class="container closed">${HX.empty({ icon: 'users', title: 'Executive registration is not set up yet', text: 'The admin must create at least one club and one designation first.' })}</div></section>`); return; }
    const assignmentSummary = (assignments) => (assignments || []).map((assignment) => {
      const club = o.clubs.find((item) => item.id === assignment.clubId);
      const designation = o.designations.find((item) => item.id === assignment.designationId);
      return (club && club.name || 'Club') + ' — ' + (designation && designation.name || 'Designation');
    }).join(', ');
    const steps = [
      { title: 'Your details', desc: 'Submit your application for administrator review. Your account becomes available after approval.', fields: () => [{ name: 'name', label: 'Full name', required: true, autocomplete: 'name', hint: 'Will be saved in UPPERCASE.' }, { name: 'email', label: 'Email address', type: 'email', required: true }, { name: 'password', label: 'Password', type: 'password', required: true, minlength: 12, maxlength: 128, autocomplete: 'new-password', hint: 'Use at least 12 characters.' }, { name: 'confirmPassword', label: 'Confirm password', type: 'password', required: true, minlength: 12, maxlength: 128, autocomplete: 'new-password' }, { name: 'clubAssignments', label: 'Clubs and designations', type: 'clubassignments', required: true, options: o.clubs.map((c) => ({ value: c.id, label: c.name })), designationOptions: o.designations.map((d) => ({ value: d.id, label: d.name })), hint: 'Select each club and choose its designation.' }, { name: 'year', label: 'Year / education', type: 'suggest', required: true, maxlength: 80, options: yr(), hint: 'Choose a suggestion or type your education.' }, { name: 'section', label: 'Section', maxlength: 6, optional: true }, { name: 'linkedinUrl', label: 'LinkedIn profile URL (optional)', type: 'url', maxlength: 300, hint: 'Link to your professional profile on the Our Team page.', validate: (value) => value && !/^https:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_%.-]+\/?$/i.test(value) ? 'Enter a LinkedIn profile URL such as https://www.linkedin.com/in/your-name.' : null }],
        check: async (s) => {
          if (s.password !== s.confirmPassword) return 'Passwords do not match.';
          const current = await HX.api.post('/auth/registration-status', { email: s.email });
          return current.registered ? (current.message || 'An application already exists for this email.') : null;
        } },
      { title: 'Review', confirm: 'I confirm the information is accurate.', desc: 'Your application stays pending until an admin approves it. Only approved executives appear on the public Our Team page.', render: (s) => html`${review([['Application', [['Name', (s.name || '').toUpperCase()], ['Email', s.email], ['Club and designation', assignmentSummary(s.clubAssignments)], ['Year', s.year], ['Section', s.section]]]])}` }
    ];
    wizard(el, { title: 'Executive registration', steps, state: st, draftKey: 'kquest.registration.executive-draft', sensitiveStep: 0, submitLabel: 'Submit application', needs: ['Your club and designation'],
      submit: (s) => HX.api.post('/register/executive', { name: s.name, email: s.email, password: s.password, clubAssignments: s.clubAssignments, year: s.year, section: s.section, linkedinUrl: s.linkedinUrl || '' }),
      success: (host, r, state) => {
        HX.mount(host, html`<section class="section"><div class="container success"><div class="success-mark">${icon('check', { size: 34, stroke: 2.5 })}</div><div><span class="eyebrow">Application received</span><h1 style="margin-top:14px">Thanks, ${r.name}.</h1></div><div class="row" data-application-status aria-live="polite"></div><p class="muted" data-status-message aria-live="polite"></p><p class="form-err" data-status-error role="alert" hidden></p><button type="button" class="btn btn-ghost btn-sm" data-refresh-status>Check status</button>${nextSteps([['Admin review', 'Your password-protected account becomes active when an admin approves your application.'], ['Members Dashboard', 'After approval, sign in from the executive login page to open your committee and mentor workspace.']])}<div class="row"><a class="btn btn-primary" href="${HX.url('executive/login.html')}">Executive sign in</a><a class="btn btn-ghost" href="${HX.url('index.html')}">Back to home</a></div></div></section>`);
        const render = (status) => {
          HX.mount($('[data-application-status]', host), HX.status('exec', status.status));
          $('[data-status-message]', host).textContent = status.status === 'approved'
            ? 'Your application is approved. Sign in to open your workspace.'
            : 'Your application status updates automatically when the admin reviews it.';
        };
        render(r);
        watchApprovalStatus(host, r.statusToken, r, render, (status) => status.status === 'pending');
      } });
  };
})(window.HX);
