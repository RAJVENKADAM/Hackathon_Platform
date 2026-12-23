/* admin.js — operations console. All data via /admin/* endpoints; the backend enforces every rule. */
(function (HX) {
  'use strict';
  const { html, raw, icon, $, $$ } = HX;
  const P = HX.pages, api = HX.api;
  const head = (t, s, actions) => html`<div class="a-head"><div><h1>${t}</h1>${s ? html`<p>${s}</p>` : ''}</div><div class="row">${actions || ''}</div></div>`;
  const toast = (e) => HX.toast(e.message || String(e), 'err');
  const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e); } };
  const withButtonLoading = async (button, action) => {
    if (button.disabled) return;
    button.disabled = true;
    button.classList.add('is-loading');
    try { return await action(); }
    finally { button.disabled = false; button.classList.remove('is-loading'); }
  };
  const clean = (v) => { const o = {}; Object.keys(v).forEach((k) => { if (v[k] instanceof File) return; o[k] = v[k]; }); return o; };
  const imgData = (file, max) => new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); const r = Math.min(1, max / Math.max(i.width, i.height)), cv = document.createElement('canvas'); cv.width = i.width * r; cv.height = i.height * r; const ctx = cv.getContext('2d'); if (!ctx) return rej(new Error('Could not process the uploaded image.')); ctx.drawImage(i, 0, 0, cv.width, cv.height); res(cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82)); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Could not read the uploaded image.')); }; i.src = u; });
  const sw = (on) => (on ? HX.badge('Yes', 'ok') : HX.badge('No'));
  const avatar = (p, n) => (p ? html`<img class="thumb" src="${p}" alt="${HX.esc(n ? n + ' profile photo' : 'Participant profile photo')}" width="48" height="48">` : html`<span class="thumb">${(n || '?').charAt(0)}</span>`);

  /* ======================= generic table + resource CRUD ======================= */
  function table(cols, rows, o) {
    o = o || {};
    if (!rows.length) return HX.empty({ icon: o.icon || 'layers', title: o.emptyTitle || 'Nothing here yet', text: o.emptyText || 'Records you create will be listed here.' });
    return html`<div class="table-wrap"><table class="table"><thead><tr>${cols.map((c) => html`<th class="${c.cls || ''}">${c.label}</th>`)}</tr></thead><tbody>${rows.map((r, i) => html`<tr data-id="${r.id}">${cols.map((c) => html`<td class="${c.cls || ''}">${c.render ? c.render(r, i) : r[c.key]}</td>`)}</tr>`)}</tbody></table></div>`;
  }
  /* renders a CRUD manager for a collection into host element */
  async function resourceView(host, c) {
    let rows = [], q = '';
    const load = async () => { rows = await api.get('/admin/' + c.res); draw(); };
    const view = () => rows.filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase()));
    const rowActions = (r) => html`${c.rowActions ? c.rowActions(r) : ''}<button class="btn btn-ghost btn-sm btn-icon" data-edit="${r.id}" aria-label="Edit">${icon('pencil', { size: 14 })}</button> ${!c.canDelete || c.canDelete(r) ? html`<button class="btn btn-danger-ghost btn-sm btn-icon" data-del="${r.id}" aria-label="Delete">${icon('trash', { size: 14 })}</button>` : ''}`;
    function draw() {
      const v = view();
      HX.mount(host, html`<div class="toolbar"><div class="search">${icon('search', { size: 15 })}<input class="input" type="search" placeholder="Search ${c.noun}s…" aria-label="Search" value="${q}"></div>${c.toolbar || ''}<button class="btn btn-primary btn-sm" data-new>${icon('plus', { size: 14 })} New ${c.noun}</button><span class="count">${v.length} of ${rows.length}</span></div>${table(c.cols.concat([{ label: '', cls: 'actions', render: rowActions }]), v, { emptyTitle: c.emptyTitle || 'No ' + c.noun + 's yet', emptyText: c.emptyText })}`);
      const s = $('input[type=search]', host); s.addEventListener('input', HX.debounce((e) => { q = e.target.value; draw(); const n = $('input[type=search]', host); n.focus(); n.setSelectionRange(q.length, q.length); }, 200));
    }
    const form = async (row) => {
      const opts = c.loadOptions ? await c.loadOptions() : {}; const fields = c.fields(opts);
      return HX.formModal({ title: (row ? 'Edit ' : 'New ') + c.noun, fields, size: 'lg', values: row ? (c.toForm ? c.toForm(row) : row) : (c.defaults || {}), submitLabel: row ? 'Save changes' : 'Create',
        onSubmit: async (v) => { const body = c.fromForm ? await c.fromForm(clean(v), row, v) : clean(v); return row ? api.put('/admin/' + c.res + '/' + row.id, body) : api.post('/admin/' + c.res, body); } });
    };
    HX.on(host, 'click', '[data-new]', guard(async () => { if (await form(null)) { HX.toast(c.noun + ' created', 'ok'); load(); } }));
    HX.on(host, 'click', '[data-edit]', guard(async (e, b) => { if (await form(rows.find((r) => r.id === b.dataset.edit))) { HX.toast('Saved', 'ok'); load(); } }));
    HX.on(host, 'click', '[data-del]', guard(async (e, b) => { const r = rows.find((x) => x.id === b.dataset.del); if (await HX.confirm({ title: 'Delete ' + c.noun + '?', message: 'This permanently removes “' + (r.name || r.title || r.activity || r.q || r.id) + '”.', confirmLabel: 'Delete', tone: 'danger' })) { await api.del('/admin/' + c.res + '/' + r.id); HX.toast('Deleted', 'ok'); load(); } }));
    HX.on(host, 'click', '[data-act]', guard(async (e, b) => { const r = rows.find((x) => x.id === b.dataset.id); await c.onAct(b.dataset.act, r, load); }));
    await load(); return { reload: load, rows: () => rows };
  }
  const pageResource = (c) => async ({ el }) => { HX.setTitle(c.title); HX.mount(el, html`${head(c.title, c.sub, c.headActions ? c.headActions() : '')}<div id="rv"></div>`); const rv = await resourceView($('#rv', el), c); if (c.afterMount) c.afterMount(el, rv); };

  const D = {}; /* resource definitions */
  D.domains = { res: 'domains', noun: 'domain', title: 'Domains', sub: 'Competition domains for the current edition.', defaults: { openInnovation: false, maxTeams: null },
    cols: [{ label: 'Name', render: (r) => html`<span class="cell-main">${r.name}</span>` }, { label: 'Statements', key: 'problemCount', cls: 'num' }, { label: 'Team capacity', render: (r) => r.maxTeams == null ? (r.reservedTeams || 0) + ' · Unlimited' : (r.reservedTeams || 0) + ' / ' + r.maxTeams }, { label: 'Open innovation', render: (r) => sw(r.openInnovation) }, { label: 'Order', key: 'order', cls: 'num' }],
    fields: () => [{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description', type: 'textarea', required: true, full: true }, { name: 'maxTeams', label: 'Maximum teams', type: 'number', min: 1, hint: 'Optional. Each submitted team reserves one spot until rejected or deleted; blank means unlimited.' }, { name: 'order', label: 'Display order', type: 'number' }, { name: 'openInnovation', label: 'Open Innovation (teams may propose their own problem)', type: 'checkbox' }] };
  D.problems = { res: 'problems', noun: 'problem statement', title: 'Problem statements', sub: 'Only published statements whose release time has passed are visible to the public.', defaults: { status: 'draft' },
    loadOptions: async () => ({ domains: await api.get('/admin/domains') }),
    cols: [{ label: 'Title', render: (r) => html`<span class="cell-main">${r.title}</span>` }, { label: 'Domain', render: (r) => r.domainName || '' }, { label: 'Capacity', render: (r) => r.capacity == null ? HX.badge('Set before release', 'warn') : (r.remainingCapacity == null ? r.capacity : r.remainingCapacity) + ' / ' + r.capacity }, { label: 'Release', render: (r) => (r.releaseAt ? HX.fmt.dateTime(r.releaseAt) : 'Immediately') }, { label: 'Status', render: (r) => HX.status('publish', r.status) }],
    rowActions: (r) => html`<button class="btn btn-ghost btn-sm" data-act="toggle" data-id="${r.id}">${r.status === 'published' ? 'Unpublish' : 'Publish'}</button> `,
    onAct: async (a, r, reload) => { await api.put('/admin/problems/' + r.id, { status: r.status === 'published' ? 'draft' : 'published' }); HX.toast('Updated', 'ok'); reload(); },
    fields: (o) => [{ name: 'title', label: 'Title', required: true, full: true }, { name: 'domainId', label: 'Domain', type: 'select', required: true, options: o.domains.map((d) => ({ value: d.id, label: d.name })) }, { name: 'capacity', label: 'Team capacity', type: 'number', min: 1, max: 10000, required: true, hint: 'Required. Maximum number of teams that may choose this statement.' }, { name: 'status', label: 'Status', type: 'select', required: true, options: [{ value: 'draft', label: 'Draft' }, { value: 'published', label: 'Published' }] }, { name: 'description', label: 'Description', type: 'textarea', required: true, full: true, rows: 5 }, { name: 'outcome', label: 'Expected outcome', type: 'textarea', full: true }, { name: 'constraints', label: 'Constraints', type: 'textarea', full: true }, { name: 'releaseAt', label: 'Release time (IST)', type: 'datetime', hint: 'Blank = release as soon as published.' }, { name: 'attachmentsText', label: 'Attachments', type: 'list', full: true, hint: 'One per line: Label | https://url' }],
    toForm: (r) => Object.assign({}, r, { attachmentsText: (r.attachments || []).map((a) => a.label + ' | ' + a.url) }),
    fromForm: (v, row) => { const att = (v.attachmentsText || []).map((l) => { const p = l.split('|').map((x) => x.trim()); return p.length > 1 ? { label: p[0], url: p[1] } : { label: p[0], url: p[0] }; }); delete v.attachmentsText; v.attachments = att; return v; }};
  D.timeline = { res: 'timeline', noun: 'timeline event', title: 'Timeline', sub: 'Times are Indian Standard Time (Asia/Kolkata). Published events with notifications enabled generate reminders.', defaults: { status: 'scheduled', published: false, notify: true },
    cols: [{ label: 'When (IST)', render: (r) => html`<span class="num">${r.date}</span><br><span class="cell-sub">${r.startTime || ''}${r.endTime ? ' – ' + r.endTime : ''}</span>` }, { label: 'Activity', render: (r) => html`<span class="cell-main">${r.activity}</span><br><span class="cell-sub">${r.venue || ''}</span>` }, { label: 'Status', render: (r) => HX.badge(r.status, r.status === 'cancelled' ? 'err' : r.status === 'rescheduled' ? 'warn' : 'neutral') }, { label: 'Published', render: (r) => sw(r.published) }, { label: 'Notify', render: (r) => sw(r.notify) }],
    rowActions: (r) => html`<button class="btn btn-ghost btn-sm" data-act="pub" data-id="${r.id}">${r.published ? 'Unpublish' : 'Publish'}</button> ${r.status !== 'cancelled' ? html`<button class="btn btn-ghost btn-sm" data-act="cancel" data-id="${r.id}">Cancel</button>` : ''} `,
    onAct: async (a, r, reload) => { if (a === 'pub') await api.put('/admin/timeline/' + r.id, { published: !r.published }); else { if (!(await HX.confirm({ title: 'Cancel this event?', message: 'It stays visible on the timeline marked as cancelled.', confirmLabel: 'Cancel event', tone: 'danger' }))) return; await api.put('/admin/timeline/' + r.id, { status: 'cancelled' }); } reload(); },
    fields: () => [{ name: 'activity', label: 'Activity', required: true, full: true }, { name: 'description', label: 'Description', type: 'textarea', full: true }, { name: 'date', label: 'Date', type: 'date', required: true }, { name: 'status', label: 'Status', type: 'select', required: true, options: ['scheduled', 'rescheduled', 'cancelled', 'completed'] }, { name: 'startTime', label: 'Start time (IST)', type: 'time' }, { name: 'endTime', label: 'End time (IST)', type: 'time' }, { name: 'venue', label: 'Venue', full: true }, { name: 'published', label: 'Published on the public timeline', type: 'checkbox' }, { name: 'notify', label: 'Generate reminder notifications', type: 'checkbox' }],
    headActions: () => html`<button class="btn btn-ghost" data-announce>${icon('megaphone', { size: 15 })} Send announcement</button>` };
  D.organisers = { res: 'organisers', noun: 'organiser', title: 'Organisers', cols: [{ label: 'Name', render: (r) => html`${avatar(r.logo, r.name)}<span class="cell-main">${r.name}</span>` }, { label: 'Role', key: 'role' }, { label: 'Order', key: 'order', cls: 'num' }], fields: () => [{ name: 'name', label: 'Name', required: true, full: true }, { name: 'short', label: 'Short code', maxlength: 4 }, { name: 'role', label: 'Role', required: true }, { name: 'description', label: 'Description', type: 'textarea', full: true }, { name: 'url', label: 'Website', type: 'url' }, { name: 'logoFile', label: 'Organisation logo', type: 'file', accept: '.png,.jpg,.jpeg,.webp', optional: true, full: true }, { name: 'order', label: 'Order', type: 'number' }], fromForm: async (v, row, raw0) => { delete v.logoFile; if (raw0.logoFile) v.logo = await imgData(raw0.logoFile, 360); else if (row && row.logo) v.logo = row.logo; return v; } };
  D.sponsors = { res: 'sponsors', noun: 'sponsor', title: 'Sponsors', cols: [{ label: 'Name', render: (r) => html`${avatar(r.logo, r.name)}<span class="cell-main">${r.name}</span>` }, { label: 'Tier', key: 'tier' }, { label: 'Website', render: (r) => r.url || '' }], fields: () => [{ name: 'name', label: 'Name', required: true }, { name: 'tier', label: 'Tier / category' }, { name: 'url', label: 'Website', type: 'url' }, { name: 'logoFile', label: 'Logo', type: 'file', accept: '.png,.jpg,.jpeg,.webp', optional: true }], fromForm: async (v, row, raw0) => { delete v.logoFile; if (raw0.logoFile) v.logo = await imgData(raw0.logoFile, 256); return v; } };
  D.faculty = { res: 'faculty', noun: 'faculty organiser', title: 'Faculty', cols: [{ label: 'Name', render: (r) => html`<span class="cell-main">${r.name}</span>` }, { label: 'Designation', key: 'designation' }, { label: 'Visible', render: (r) => sw(r.visible !== false) }], defaults: { visible: true }, fields: () => [{ name: 'name', label: 'Name', required: true }, { name: 'designation', label: 'Designation', required: true }, { name: 'department', label: 'Department' }, { name: 'order', label: 'Order', type: 'number' }, { name: 'visible', label: 'Visible publicly', type: 'checkbox' }] };
  D.clubs = { res: 'clubs', noun: 'club', title: 'Clubs', cols: [{ label: 'Name', render: (r) => html`<span class="cell-main">${r.name}</span>` }], fields: () => [{ name: 'name', label: 'Club name', required: true, full: true }] };
  D.designations = { res: 'designations', noun: 'designation', title: 'Designations', cols: [{ label: 'Name', render: (r) => html`<span class="cell-main">${r.name}</span>` }, { label: 'Registration order', key: 'priority', cls: 'num' }], fields: () => [{ name: 'name', label: 'Designation', required: true }, { name: 'priority', label: 'Registration form order (1 = first)', type: 'number', required: true, min: 1 }], defaults: { priority: 10 } };
  D['executive-rows'] = { res: 'executive-rows', noun: 'public display row', title: 'Public display rows', sub: 'Rows appear as sections on the public Our Team page.', cols: [{ label: 'Row name', render: (r) => html`<span class="cell-main">${r.name}</span>` }, { label: 'Row', key: 'order', cls: 'num' }],
    fields: () => [{ name: 'name', label: 'Row name', required: true, maxlength: 80, full: true }],
    fromForm: async (v, row) => { if (row) v.order = row.order; else { const existing = await api.get('/admin/executive-rows'); v.order = existing.reduce((max, item) => Math.max(max, item.order || 0), 0) + 1; } return v; },
    rowActions: (r) => html`<button class="btn btn-ghost btn-sm btn-icon" data-act="up" data-id="${r.id}" aria-label="Move row up" ${r.order <= 1 ? 'disabled' : ''}>${icon('chevron-down', { size: 14, cls: 'flip' })}</button><button class="btn btn-ghost btn-sm btn-icon" data-act="down" data-id="${r.id}" aria-label="Move row down">${icon('chevron-down', { size: 14 })}</button> `,
    onAct: async (action, row, reload) => { const ordered = (await api.get('/admin/executive-rows')).sort((a, b) => a.order - b.order); const index = ordered.findIndex((item) => item.id === row.id), next = index + (action === 'up' ? -1 : 1); if (next < 0 || next >= ordered.length) return; await api.put('/admin/executive-rows/' + row.id + '/position', { position: next + 1 }); HX.toast('Display row order updated', 'ok'); reload(); },
    canDelete: (row) => row.id !== 'row_hod_faculty' };
  D.committees = { res: 'committees', noun: 'committee', title: 'Committees', sub: 'Describe each committee’s purpose and work. Committee assignments are separate from club executive membership.', cols: [{ label: 'Name', render: (r) => html`<span class="cell-main">${r.name}</span><br><span class="cell-sub">${r.description || ''}</span>` }, { label: 'Members', render: (r) => (r.members || []).length, cls: 'num' }], fields: () => [{ name: 'name', label: 'Committee name', required: true, full: true }, { name: 'description', label: 'Description', type: 'textarea', required: true, full: true }, { name: 'responsibilities', label: 'Committee work / responsibilities', type: 'textarea', required: true, full: true, hint: 'Describe the work members are responsible for.' }],
    rowActions: (r) => html`<button class="btn btn-ghost btn-sm" data-act="members" data-id="${r.id}">${icon('users', { size: 14 })} Members</button> `,
    onAct: async (a, r, reload) => { const ex = (await api.get('/admin/executives', { query: { limit: 200 } })).filter((x) => x.status === 'approved'); const m = HX.modal({ title: r.name + ' — members', size: 'lg', body: '' });
      const draw = () => { HX.mount(m.body, html`${ex.length ? html`<div class="toolbar"><select class="input" id="cm-e"><option value="">Add executive…</option>${ex.filter((x) => !(r.members || []).some((y) => y.execId === x.id)).map((x) => html`<option value="${x.id}">${x.name}</option>`)}</select><select class="input" id="cm-r"><option>Executive Member</option><option>Committee Lead</option></select><button class="btn btn-primary btn-sm" data-add>Add</button></div>` : html`<p class="muted">Approve executives first.</p>`}${table([{ label: 'Executive', render: (x) => (ex.find((e) => e.id === x.execId) || {}).name || '(removed)' }, { label: 'Role', render: (x) => html`<select class="input" data-role="${x.execId}">${['Executive Member', 'Committee Lead'].map((o) => html`<option ${o === x.role ? raw('selected') : ''}>${o}</option>`)}</select>` }, { label: '', cls: 'actions', render: (x) => html`<button class="btn btn-danger-ghost btn-sm" data-rm="${x.execId}">Remove</button>` }], (r.members || []).map((x) => Object.assign({ id: x.execId }, x)), { emptyTitle: 'No members assigned' })}`); };
      const save = async () => { await api.put('/admin/committees/' + r.id, { members: r.members }); reload(); };
      draw(); HX.on(m.body, 'click', '[data-add]', guard(async () => { const id = $('#cm-e', m.body).value; if (!id) return; r.members = (r.members || []).concat([{ execId: id, role: $('#cm-r', m.body).value }]); await save(); draw(); }));
      HX.on(m.body, 'click', '[data-rm]', guard(async (e, b) => { r.members = r.members.filter((x) => x.execId !== b.dataset.rm); await save(); draw(); })); m.body.addEventListener('change', guard(async (e) => { if (e.target.dataset.role) { r.members.find((x) => x.execId === e.target.dataset.role).role = e.target.value; await save(); } })); } };
  P.domains = pageResource(D.domains); P.problems = pageResource(Object.assign({}, D.problems)); P.timeline = pageResource(D.timeline); P.committees = pageResource(D.committees);

  let biddingAdminPoll;
  P.bidding = async ({ el }) => {
    clearInterval(biddingAdminPoll);
    HX.setTitle('Bidding operations');
    let data;
    const render = () => {
      const control = data.control;
      const actions = html`${control.status === 'idle' ? html`<button class="btn btn-primary" data-bidding-start>${icon('play', { size: 15 })} Start Bidding</button>` : ''}
        ${control.status === 'active' && !control.statementsReleasedAt ? html`<button class="btn btn-primary" data-bidding-release>${icon('unlock', { size: 15 })} Release Problem Statements</button>` : ''}
        ${control.statementsReleasedAt ? html`<button class="btn btn-ghost" data-bidding-reopen>${icon('rotate-ccw', { size: 15 })} Reopen / Resume</button>` : ''}
        ${control.status === 'active' ? html`<button class="btn btn-danger" data-bidding-reset>Reset Bidding</button>` : ''}`;
      const domainViews = data.domains.map((domain) => html`<section class="panel bidding-admin-domain">
        <div class="panel-h"><div><span class="eyebrow">${domain.openInnovation ? 'Open-ended domain' : 'Mathematical game'}</span><h2>${domain.name}</h2></div><span class="muted">${domain.teams.length} approved teams</span></div>
        ${domain.openInnovation
          ? html`<p class="panel-pad muted">Open Innovation teams submit their problem statement and are not included in game rankings.</p>`
          : table([
              { label: 'Rank', render: (team) => team.rank || '—', cls: 'num' },
              { label: 'Team', render: (team) => html`<span class="cell-main">${team.name}</span>` },
              { label: 'Progress', render: (team) => team.started ? (team.completed ? '5 / 5 · Complete' : team.completedRounds + ' / 5 rounds scored') : 'Not started' },
              { label: 'BITS', render: (team) => team.totalBits == null ? '—' : team.totalBits, cls: 'num' },
              { label: 'Allocation', render: (team) => team.problemId ? HX.badge('Assigned', 'ok') : HX.badge(team.allocationStatus, team.allocationStatus === 'handled' ? 'warn' : 'neutral') },
              { label: '', cls: 'actions', render: (team) => html`${control.status === 'active' && !control.statementsReleasedAt && !team.completed ? html`<button class="btn btn-ghost btn-sm" data-bidding-skip="${team.id}">Skip round</button>` : ''}${control.statementsReleasedAt && !team.problemId && team.allocationStatus === 'pending' ? html`<button class="btn btn-ghost btn-sm" data-bidding-handle="${team.id}">Handle team</button>` : ''}` },
            ], domain.teams, { emptyTitle: 'No approved teams in this domain' })}
      </section>`);
      HX.mount(el, html`${head('Bidding operations', 'Start the domain game, monitor validated progress, and release statements without requiring every team to finish.', actions)}
        <div class="bidding-admin-state"><span>Game status <b>${control.status === 'active' ? 'Active' : 'Not started'}</b></span><span>Started <b>${control.startedAt ? HX.fmt.dateTime(control.startedAt) : '—'}</b></span><span>Statements <b>${control.statementsReleasedAt ? 'Released ' + HX.fmt.dateTime(control.statementsReleasedAt) : 'Not released'}</b></span></div>
        ${control.status === 'active' && !control.statementsReleasedAt ? html`<p class="muted bidding-admin-note">Release remains available if some teams are still in progress. Their queue position uses only server-validated round results available at release.</p>` : ''}
        <section class="panel bidding-admin-problems"><div class="panel-h"><h2>Published Problem Statement capacity</h2><a class="link" href="problems.html">Manage statements</a></div>
          ${table([{ label: 'Statement', render: (problem) => html`<span class="cell-main">${problem.title}</span>` }, { label: 'Domain', render: (problem) => (data.domains.find((domain) => domain.id === problem.domainId) || {}).name || '—' }, { label: 'Capacity', render: (problem) => problem.capacity == null ? HX.badge('Missing capacity', 'err') : (problem.remainingCapacity == null ? problem.capacity : problem.remainingCapacity) + ' / ' + problem.capacity, cls: 'num' }, { label: 'Status', key: 'status' }], data.problems, { emptyTitle: 'No Problem Statements', emptyText: 'Add and publish statements in the existing Problems manager.' })}
        </section>
        ${domainViews}
        <section class="panel bidding-admin-audit"><div class="panel-h"><h2>Recent bidding audit</h2></div>
          ${table([{ label: 'When', render: (entry) => HX.fmt.dateTime(entry.at) }, { label: 'Action', key: 'action' }, { label: 'Actor', key: 'actor' }, { label: 'Team / domain', render: (entry) => entry.teamId || (data.domains.find((domain) => domain.id === entry.domainId) || {}).name || '—' }], data.audit, { emptyTitle: 'No bidding actions yet' })}
        </section>`);
    };
    const load = async () => {
      try {
        data = await api.get('/admin/bidding');
        render();
      } catch (error) {
        HX.mount(el, HX.errorState(error));
      }
    };
    const act = async (button, path, body) => withButtonLoading(button, async () => {
      await api.post(path, body || {});
      await load();
    });
    HX.on(el, 'click', '[data-bidding-start]', guard(async (_event, button) => act(button, '/admin/bidding/start')));
    HX.on(el, 'click', '[data-bidding-reopen]', guard(async (_event, button) => act(button, '/admin/bidding/reopen')));
    HX.on(el, 'click', '[data-bidding-reset]', guard(async (_event, button) => {
      if (!(await HX.confirm({
        title: 'Reset bidding and assignments?',
        message: 'This clears all round progress and scores, removes assignments made by bidding, restores their Problem Statement capacity, and returns bidding to Not started. This cannot be undone. The audit history is retained.',
        confirmLabel: 'Reset bidding',
        tone: 'danger',
      }))) return;
      await act(button, '/admin/bidding/reset');
    }));
    HX.on(el, 'click', '[data-bidding-release]', guard(async (_event, button) => {
      if (!(await HX.confirm({ title: 'Release Problem Statements?', message: 'This snapshots domain rankings and opens the ranked allocation queue. Incomplete teams will not block release.', confirmLabel: 'Release statements' }))) return;
      await act(button, '/admin/bidding/release');
    }));
    HX.on(el, 'click', '[data-bidding-skip]', guard(async (_event, button) => {
      if (!(await HX.confirm({ title: 'Skip this round?', message: 'The current server-validated result is retained; an unstarted round scores zero.', confirmLabel: 'Skip round' }))) return;
      await act(button, '/admin/bidding/skip/' + encodeURIComponent(button.dataset.biddingSkip));
    }));
    HX.on(el, 'click', '[data-bidding-handle]', guard(async (_event, button) => {
      const reason = window.prompt('Optional note for the audit history:') || '';
      await act(button, '/admin/bidding/handle/' + encodeURIComponent(button.dataset.biddingHandle), { reason });
    }));
    await load();
    biddingAdminPoll = setInterval(load, 10000);
  };

  /* announcement + problem-lock header actions (event delegation at document level) */
  document.addEventListener('click', guard(async (e) => {
    if (e.target.closest('[data-announce]')) { const r = await HX.formModal({ title: 'Send announcement', intro: 'Appears immediately in every participant’s notifications and the site top bar.', fields: [{ name: 'title', label: 'Title', required: true, full: true }, { name: 'body', label: 'Message', type: 'textarea', required: true, full: true }], submitLabel: 'Send now', onSubmit: (v) => api.post('/admin/announcements', v) }); if (r) HX.toast('Announcement sent', 'ok'); }
  }));

  /* ======================= login ======================= */
  P['a-login'] = async ({ el }) => {
    HX.setTitle('Admin sign in'); document.body.classList.add('auth-admin'); if (HX.session.get('admin')) { location.replace('dashboard.html'); return; }
    HX.mount(el, html`<div class="auth-card"><div><span class="lockup">${icon('lock', { size: 14 })} Restricted</span><h1 style="margin-top:14px">Admin sign in</h1><p class="muted" style="margin-top:8px">Sign in with the administrator credentials configured on the server.</p></div><form novalidate>${HX.fields.render([{ name: 'username', label: 'Administrator email', type: 'email', required: true, autocomplete: 'username' }, { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }], {})}<p class="form-err" role="alert" hidden></p><button class="btn btn-primary btn-lg">Sign in</button></form></div>`);
    const f = $('form', el); HX.fields.bind(f);
    HX.passwordToggle(f);
    const submitButton = $('button', f);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitButton.disabled) return;
      const v = HX.fields.read(f, [{ name: 'username' }, { name: 'password' }]);
      submitButton.disabled = true;
      submitButton.classList.add('is-loading');
      try {
        const r = await api.post('/auth/admin/login', v);
        HX.session.set('admin', r.token);
        location.href = 'dashboard.html';
      } catch (x) {
        submitButton.disabled = false;
        submitButton.classList.remove('is-loading');
        const fe = $('.form-err', f);
        fe.textContent = x.message;
        fe.hidden = false;
      }
    });
  };

  /* ======================= dashboard ======================= */
  P.dashboard = async ({ el }) => {
    HX.setTitle('Dashboard'); const s = await api.get('/admin/stats');
    const st = (l, v, href, pending) => {
      const hasPending = pending && Number(v) > 0;
      const label = html`<span class="l">${l}${hasPending ? html`<span class="stat-indicator" role="img" aria-label="Pending items need attention"></span>` : ''}</span>`;
      return href
      ? html`<a class="stat ${hasPending ? 'has-pending' : ''}" href="${href}" ${hasPending ? 'title="Pending items need attention"' : ''}>${label}<span class="v">${v}</span></a>`
      : html`<div class="stat" title="Counts distinct browsers, not repeat page views."><span class="l">${l}</span><span class="v">${v}</span></div>`;
    };
    HX.mount(el, html`${head('Dashboard', 'Live figures for the current event. Nothing here is estimated.')}
      <div class="stat-grid">${st('Total applications', s.applications, 'registrations.html')}${st('Pending payment verification', s.pendingPayment, 'registrations.html?payment=pending', true)}${st('Pending team approval', s.pendingApproval, 'registrations.html?approval=pending', true)}${st('Approved teams', s.approved, 'teams.html')}${st('Registered participants', s.participants, 'teams.html')}${st('Unique visitors', s.visitors)}${st('Active challenges', s.activeChallenges, 'teams.html')}</div>`);
  };

  P['event-editor'] = async ({ el }) => {
    HX.setTitle('Event settings'); const ed = await api.get('/admin/event'); const c = ed.cfg;
    const payment = c.payment || {}, prize = c.prize || {}, contact = c.contact || {};
    const sections = [
      ['Edition', 'The event name is fixed as KQuest. Set only the edition year.', [{ name: 'edition', label: 'Year', type: 'number', required: true, min: 2027, max: 9999 }]],
      ['Dates & registration', 'All times in IST. Every team shares one 24-hour event window.', [{ name: 'eventDate', label: 'Event begins', type: 'datetime' }, { name: 'eventDuration', label: 'Global challenge duration (hours)', type: 'number', min: 24, max: 24, required: true, readonly: true, default: 24 }, { name: 'registrationStatus', label: 'Registration status', type: 'select', options: ['upcoming', 'open', 'closed', 'ended'], required: true }, { name: 'registrationDeadline', label: 'Registration deadline', type: 'datetime' }, { name: 'challengeOpensAt', label: 'Global hackathon start', type: 'datetime', hint: 'The global 24-hour challenge starts at this time. Leave blank to use Event begins.' }]],
      ['Teams & fee', 'Registration is ₹350 per participant. Food expenses are not included; preferred food ordering support is available and separate accommodations will be provided for boys and girls.', [{ name: 'teamSizeMin', label: 'Minimum team size', type: 'number', min: 1, required: true }, { name: 'teamSizeMax', label: 'Maximum team size', type: 'number', min: 1, required: true }]],
      ['Payment instructions', 'Shown to team leaders. No online gateway is used.', [{ name: 'pay_payee', label: 'Payee name' }, { name: 'pay_upi', label: 'UPI ID' }, { name: 'pay_bank', label: 'Bank details', type: 'textarea', full: true }, { name: 'pay_instr', label: 'Instructions', type: 'textarea', full: true }]],
      ['Prizes', 'Leave empty to hide the prize section.', [{ name: 'prizeHeadline', label: 'Prize headline', full: true }, { name: 'prizeItems', label: 'Prizes', type: 'list', full: true, hint: 'One per line: Label | Value' }]],
      ['Contact', 'Set up to three contacts. Only names and mobile numbers appear publicly.', [
        { name: 'contactName1', label: 'Person 1 name' }, { name: 'contactMobile1', label: 'Person 1 mobile number', type: 'tel' },
        { name: 'contactName2', label: 'Person 2 name' }, { name: 'contactMobile2', label: 'Person 2 mobile number', type: 'tel' },
        { name: 'contactName3', label: 'Person 3 name' }, { name: 'contactMobile3', label: 'Person 3 mobile number', type: 'tel' }
      ]]
    ];
    const initialContacts = Array.isArray(contact.people)
      ? contact.people.slice(0, 3)
      : [];
    if (
      !initialContacts.length &&
      (contact.name || contact.mobile || contact.phone)
    ) {
      initialContacts.push({
        name: contact.name || "",
        mobile: contact.mobile || contact.phone || "",
      });
    }
    if (initialContacts.length) {
      const firstContact = initialContacts[0] || {};
      initialContacts[0] = Object.assign({}, firstContact, {
        name: firstContact.name || contact.name || "",
        mobile:
          firstContact.mobile ||
          firstContact.phone ||
          contact.mobile ||
          contact.phone ||
          "",
      });
    }
    const vals = Object.assign({}, c, { edition: c.edition || '2027', eventDuration: 24, pay_payee: payment.payee, pay_upi: payment.upiId, pay_bank: payment.bankDetails, pay_instr: payment.instructions, prizeHeadline: prize.headline, prizeItems: (prize.items || []).map((p) => p.label + ' | ' + p.value) });
    for (let i = 0; i < 3; i++) {
      const person = initialContacts[i] || {};
      vals[`contactName${i + 1}`] = person.name || "";
      vals[`contactMobile${i + 1}`] = person.mobile || person.phone || "";
    }
    const all = sections.flatMap((s) => s[2]);
    HX.mount(el, html`${head('Event settings', html`Editing: <i class="brand-k">K</i>Quest ${c.edition || '2027'}`)}<form novalidate class="editor-grid">${sections.map((s) => html`<section class="editor-sec"><header><h3>${s[0]}</h3>${s[1] ? html`<p>${s[1]}</p>` : ''}</header><div class="body form-grid">${HX.fields.render(s[2], vals)}</div></section>`)}<div class="save-bar"><span class="muted">Changes apply to the public site immediately.</span><button class="btn btn-primary">${icon('check', { size: 15 })} Save event settings</button></div></form>`);
    const f = $('form', el); HX.fields.bind(f);
    f.addEventListener(
      "submit",
      guard(async (e) => {
        e.preventDefault();
        const v = HX.fields.read(f, all);
        const er = HX.fields.validate(all, v);
        for (let i = 1; i <= 3; i++) {
          const hasName = String(v[`contactName${i}`] || "").trim().length > 0;
          const hasMobile =
            String(v[`contactMobile${i}`] || "").trim().length > 0;
          if (hasName !== hasMobile) {
            er[`contactName${i}`] = "Enter both a name and mobile number.";
            er[`contactMobile${i}`] =
              "Enter both a name and mobile number.";
          }
        }
        HX.fields.showErrors(f, er);
        if (Object.keys(er).length) {
          HX.toast("Fix the highlighted fields", "err");
          return;
        }

        const pr = (v.prizeItems || []).map((l) => {
          const p = l.split("|").map((x) => x.trim());
          return { label: p[0], value: p[1] || "" };
        });
        const contactPeople = Array.from({ length: 3 }, (_, index) => {
          const person = index + 1;
          return {
            name: String(v[`contactName${person}`] || "").trim(),
            mobile: String(v[`contactMobile${person}`] || "").trim(),
          };
        }).filter((person) => person.name && person.mobile);
        const cfg = {
          eventName: "KQuest",
          eventShortName: "KQuest",
          edition: String(v.edition),
          eventDate: v.eventDate,
          eventDuration: 24,
          registrationStatus: v.registrationStatus,
          registrationDeadline: v.registrationDeadline,
          challengeOpensAt: v.challengeOpensAt,
          registrationFee: 350,
          teamSizeMin: v.teamSizeMin,
          teamSizeMax: v.teamSizeMax,
          openInnovationRules: c.openInnovationRules,
          payment: {
            payee: v.pay_payee,
            upiId: v.pay_upi,
            bankDetails: v.pay_bank,
            instructions: v.pay_instr,
          },
          prize: pr.length
            ? { headline: v.prizeHeadline, items: pr }
            : null,
          contact: { people: contactPeople },
        };
        if (HX.ed && cfg.teamSizeMin > cfg.teamSizeMax) {
          HX.toast("Minimum team size cannot exceed maximum", "err");
          return;
        }
        await api.put("/admin/event", { cfg });
        HX.toast("Event settings saved", "ok");
      }),
    );
  };

  /* ======================= registrations & teams ======================= */
  function teamDrawer(t0, mode, reload) {
    let t = t0, proofUrl = '', proofLoading = false, proofError = '';
    const m = HX.modal({ title: t.name, drawer: true, body: '' });
    const lead = () => t.members.find((x) => x.role === 'leader') || {};
    const doAct = (path, body, ok, button) => guard(async () => {
      await withButtonLoading(button, async () => {
        t = await api.post('/admin/teams/' + t.id + path, body);
        const latest = (await api.get('/admin/teams', { query: { limit: 200 } })).find((x) => x.id === t.id);
        if (!latest) throw new Error('The updated team could not be reloaded.');
        t = latest;
        HX.toast(ok || 'Done', 'ok');
        await reload();
        draw();
      });
    })();
    const ask = (title, label, req) => HX.formModal({ title, size: 'sm', fields: [{ name: 'reason', label, type: 'textarea', required: req !== false, full: true }], submitLabel: 'Confirm' });
    function draw() {
      const ch = t.challenge;
      const leader = lead();
      HX.mount(m.body, html`<div class="row team-review-status" style="margin-bottom:16px">${HX.status('payment', t.paymentStatus)}${HX.status('approval', t.approvalStatus)}</div>
        <section class="drawer-sec"><h4>Team details</h4><dl class="kv"><dt>Domain</dt><dd>${t.domainName}</dd><dt>Size</dt><dd>${t.members.length} registered of ${t.size}</dd><dt>Fee</dt><dd>${HX.fmt.money(t.fee)} (${t.size} × ₹350 per person)</dd><dt>Team leader</dt><dd><span class="team-contact-line"><b>${leader.name || '—'}</b><a href="tel:${leader.phone || ''}">${leader.phone || '—'}</a></span><span class="cell-sub">${leader.email || ''}</span></dd><dt>College</dt><dd>${leader.college || '—'} · ${leader.department || '—'} · ${leader.year || '—'} · ${leader.section || '—'}</dd><dt>Submitted</dt><dd>${HX.fmt.dateTime(t.createdAt)}</dd>${t.correction ? html`<dt>Correction asked</dt><dd>${t.correction}</dd>` : ''}${t.rejectionReason ? html`<dt>Rejection reason</dt><dd>${t.rejectionReason}</dd>` : ''}</dl></section>
        ${mode === 'reg' ? html`<section class="drawer-sec"><h4>Team roster ${HX.badge(t.members.length + '/' + t.size)}</h4><ul class="registration-roster">${t.members.map((member, index) => html`<li class="registration-roster-item"><span class="registration-roster-index">${index + 1}</span><div class="registration-roster-details"><div class="registration-roster-contact"><b>${member.name || 'Unnamed member'}</b>${member.role === 'leader' ? HX.badge('Leader', 'info') : ''}<a href="tel:${member.phone || ''}">${member.phone || 'Phone unavailable'}</a></div><div class="registration-roster-email">${member.email || 'Email unavailable'}</div></div></li>`)}</ul></section>
          <section class="drawer-sec"><h4>Payment review</h4>${t.payment ? html`<dl class="kv"><dt>Payer name</dt><dd>${t.payment.payerName}</dd><dt>Transaction reference</dt><dd class="mono">${t.payment.reference}</dd><dt>Amount paid</dt><dd>${HX.fmt.money(t.payment.amount)} ${Number(t.payment.amount) === t.fee ? HX.badge('Matches fee', 'ok') : HX.badge('Fee is ' + HX.fmt.money(t.fee), 'err')}</dd><dt>Payment date</dt><dd>${t.payment.date}</dd></dl>${t.payment.screenshot ? proofUrl ? html`<figure class="payment-proof"><img src="${proofUrl}" alt="Payment screenshot for ${t.name}"><figcaption>${t.payment.screenshot.name || 'Payment screenshot'}</figcaption></figure>` : html`<p class="muted payment-proof-status" role="status">${proofError || (proofLoading ? 'Loading payment screenshot…' : 'Payment screenshot is loading.')}</p>` : ''}<div class="drawer-actions"><button class="btn btn-primary btn-sm" data-pay="verified" ${t.paymentStatus === 'verified' ? 'disabled' : ''}>Verify payment</button></div>` : html`<div class="muted">No payment is required for this edition.</div>`}</section>
          <section class="drawer-sec"><h4>Team decision</h4><div class="muted">Assign a mentor before approving. Payment must be verified before approval when a fee applies.</div><div class="drawer-actions"><button class="btn btn-primary btn-sm" data-ap="approved" ${t.approvalStatus === 'approved' ? 'disabled' : ''}>Approve</button><button class="btn btn-danger-ghost btn-sm" data-ap="rejected" ${t.approvalStatus === 'rejected' ? 'disabled' : ''}>Reject</button><button class="btn btn-danger-ghost btn-sm" data-delete-team="${t.id}">Delete permanently</button></div></section>` : ''}
        ${mode === 'team' ? html`<div class="drawer-actions"><button class="btn btn-danger-ghost btn-sm" data-delete-team="${t.id}">Delete permanently</button></div><section class="drawer-sec"><h4>Members ${HX.badge(t.members.length + '/' + t.size)}</h4>${table([{ label: 'Name', render: (x) => html`<span class="cell-main">${x.name}</span><br><span class="cell-sub">${x.email}</span>` }, { label: 'Role', render: (x) => (x.role === 'leader' ? HX.badge('Leader', 'info') : 'Member') }, { label: '', cls: 'actions', render: (x) => (x.role === 'leader' ? '' : html`<button class="btn btn-ghost btn-sm" data-lead="${x.id}">Make leader</button> <button class="btn btn-danger-ghost btn-sm" data-rmm="${x.id}">Remove</button>`) }], t.members)}<div class="drawer-actions"><button class="btn btn-ghost btn-sm" data-lock="${t.membershipLocked ? '0' : '1'}">${icon('lock', { size: 14 })} ${t.membershipLocked ? 'Unlock membership' : 'Lock membership'}</button></div></section>
          <section class="drawer-sec"><h4>Assigned mentor</h4>${t.mentor ? html`<dl class="kv"><dt>Name</dt><dd>${t.mentor.name}</dd><dt>Contact</dt><dd><a href="tel:${t.mentor.phone}">${t.mentor.phone}</a></dd><dt>Email</dt><dd><a href="mailto:${t.mentor.email}">${t.mentor.email}</a></dd></dl>` : html`<p class="muted">Mentor details are collected when the team is approved.</p>`}</section>
          <section class="drawer-sec"><h4>Challenge timer ${HX.status('challenge', t.challengeState)}</h4>${ch ? html`<dl class="kv"><dt>Started</dt><dd>${HX.fmt.dateTime(ch.startedAt)}</dd><dt>Ends</dt><dd>${HX.fmt.dateTime(ch.endsAt)}</dd><dt>Adjustments</dt><dd>${(ch.extensions || []).map((x) => x.action + ' ' + x.minutes + ' min — ' + x.reason).join('; ') || 'None'}</dd></dl><div class="drawer-actions"><button class="btn btn-ghost btn-sm" data-ch="extend">Extend time</button><button class="btn btn-ghost btn-sm" data-ch="reopen">Reopen window</button></div>` : html`<div class="muted">The team has not started the clock.</div>`}</section>` : ''}
        <section class="drawer-sec"><h4>History</h4><div><ul class="hist">${(Array.isArray(t.history) ? t.history : []).slice().reverse().map((h) => html`<li><time>${HX.fmt.dateTime(h.at)}</time>${h.text}</li>`)}</ul></div></section>`);
    }
    draw();
    if (mode === 'reg' && t.payment && t.payment.screenshot) {
      proofLoading = true;
      api.get('/admin/teams/' + encodeURIComponent(t.id) + '/payment-proof')
        .then((proof) => { proofUrl = proof.dataUrl; draw(); })
        .catch((error) => { proofError = 'Could not load payment screenshot: ' + error.message; draw(); })
        .finally(() => { proofLoading = false; });
    }
    HX.on(m.body, 'click', '[data-delete-team]', guard(async (e, button) => {
      if (!(await HX.confirm({
        title: 'Permanently delete team?',
        message: 'This permanently deletes ' + t.name + ', every participant account and credential, sessions, and verification codes. This cannot be undone.',
        confirmLabel: 'Delete all data',
        tone: 'danger',
      }))) return;
      await withButtonLoading(button, async () => {
        await api.del('/admin/teams/' + t.id);
        m.close();
        HX.toast('Team and participant data permanently deleted', 'ok');
        await reload();
      });
    }));
    HX.on(m.body, 'click', '[data-pay]', async (e, b) => { const s = b.dataset.pay; let note = ''; if (s === 'rejected') { const r = await ask('Reject payment', 'Reason (shared with the team)'); if (!r) return; note = r.reason; } await doAct('/payment', { status: s, note }, 'Payment ' + s, b); });
    HX.on(m.body, 'click', '[data-ap]', async (e, b) => {
      const status = b.dataset.ap;
      let body = { status };
      if (status === 'approved') {
        const mentor = await HX.formModal({
          title: 'Assign a mentor before approval',
          size: 'sm',
          values: t.mentor || {},
          fields: [
            { name: 'name', label: 'Mentor name', required: true },
            { name: 'phone', label: 'Mentor contact number', type: 'tel', required: true },
            { name: 'email', label: 'Mentor email', type: 'email', required: true },
          ],
          submitLabel: 'Approve team',
        });
        if (!mentor) return;
        body.mentor = mentor;
      } else if (status === 'rejected' || status === 'correction') {
        const result = await ask(status === 'rejected' ? 'Reject team' : 'Request correction', status === 'rejected' ? 'Rejection reason' : 'What needs correcting?');
        if (!result) return;
        body.reason = result.reason;
      }
      await doAct('/approval', body, 'Team ' + status, b);
    });
    HX.on(m.body, 'click', '[data-lead]', async (e, b) => { if (await HX.confirm({ title: 'Transfer leadership?', message: 'The new leader controls the challenge clock, problem and repository.', confirmLabel: 'Transfer' })) await doAct('/leader', { memberId: b.dataset.lead }, 'Leadership transferred', b); });
    HX.on(m.body, 'click', '[data-rmm]', async (e, b) => { if (await HX.confirm({ title: 'Remove member?', message: 'They lose access to the team workspace.', confirmLabel: 'Remove', tone: 'danger' })) await doAct('/remove-member', { memberId: b.dataset.rmm }, 'Member removed', b); });
    HX.on(m.body, 'click', '[data-lock]', (e, b) => doAct('/lock', { locked: b.dataset.lock === '1' }, 'Membership updated', b));
    HX.on(m.body, 'click', '[data-ch]', async (e, b) => { const r = await HX.formModal({ title: b.dataset.ch === 'extend' ? 'Extend challenge time' : 'Reopen challenge window', size: 'sm', fields: [{ name: 'minutes', label: 'Minutes', type: 'number', required: true, min: 1, default: 30 }, { name: 'reason', label: 'Reason', type: 'textarea', required: true, full: true }], submitLabel: 'Apply' }); if (r) await doAct('/challenge', { action: b.dataset.ch, minutes: r.minutes, reason: r.reason }, 'Timer updated', b); });
    m.body.addEventListener('click', (e) => { const z = e.target.closest('[data-zoom]'); if (z) HX.modal({ title: 'Document preview', size: 'lg', body: html`<img src="${z.src}" alt="Uploaded participant document" width="960" height="720" style="max-height:70vh;width:auto;height:auto;margin:auto">` }); });
  }
  function teamsPage(mode) {
    return async ({ el }) => {
      HX.setTitle(mode === 'reg' ? 'Registrations' : 'Teams'); let rows = [], f = { q: '', pay: HX.params().get('payment') || '', ap: HX.params().get('approval') || (mode === 'team' ? 'approved' : ''), ch: '' };
      const load = async () => { rows = await api.get('/admin/teams', { query: { limit: 200 } }); draw(); };
      const view = () => rows.filter((t) => (!f.q || JSON.stringify([t.name, t.members.map((m) => [m.name, m.email])]).toLowerCase().includes(f.q.toLowerCase())) && (!f.pay || t.paymentStatus === f.pay) && (!f.ap || t.approvalStatus === f.ap) && (!f.ch || t.challengeState === f.ch));
      const sel = (k, label, opts) => html`<select class="input" data-f="${k}" aria-label="${label}"><option value="">${label}: all</option>${opts.map((o) => html`<option value="${o}" ${f[k] === o ? raw('selected') : ''}>${o.replace('_', ' ')}</option>`)}</select>`;
      function draw() {
        const v = view(); const ld = (t) => t.members.find((m) => m.role === 'leader') || {};
        const cols = mode === 'reg' ? [{ label: 'Team', render: (t) => html`<span class="cell-main">${t.name}</span><br><span class="cell-sub">${t.domainName}</span>` }, { label: 'Leader', render: (t) => html`<span class="team-contact-line"><b>${ld(t).name || '—'}</b><a href="tel:${ld(t).phone || ''}">${ld(t).phone || '—'}</a></span><br><span class="cell-sub">${ld(t).email || ''}</span>` }, { label: 'Members', render: (t) => t.members.length + '/' + t.size, cls: 'num' }, { label: 'Fee', render: (t) => HX.fmt.money(t.fee), cls: 'num' }, { label: 'Payment', render: (t) => HX.status('payment', t.paymentStatus) }, { label: 'Approval', render: (t) => HX.status('approval', t.approvalStatus) }, { label: 'Submitted', render: (t) => HX.fmt.date(t.createdAt) }]
          : [{ label: 'Team', render: (t) => html`<span class="cell-main">${t.name}</span><br><span class="cell-sub">${t.domainName}</span>` }, { label: 'Leader', render: (t) => ld(t).name }, { label: 'Members', render: (t) => t.members.length + '/' + t.size + (t.membershipLocked ? ' · locked' : ''), cls: 'num' }, { label: 'Mentor', render: (t) => (t.mentor ? t.mentor.name : '—') }, { label: 'Challenge', render: (t) => HX.status('challenge', t.challengeState) }];
        HX.mount($('#tt', el), table(cols.concat([{ label: '', cls: 'actions', render: (t) => html`<button class="btn btn-ghost btn-sm" data-open="${t.id}">${mode === 'reg' ? 'Review' : 'Manage'}</button>` }]), v, { icon: 'users', emptyTitle: rows.length ? 'No matches' : mode === 'reg' ? 'No applications yet' : 'No teams yet', emptyText: rows.length ? 'Adjust the filters.' : 'Applications appear here as teams register.' }));
        $('.count', el).textContent = v.length + ' of ' + rows.length;
      }
      HX.mount(el, html`${head(mode === 'reg' ? 'Registrations' : 'Teams', mode === 'reg' ? 'Review the roster, verify payment, and make an approval decision.' : 'Approved teams: members, mentors, membership lock and challenge timers.')}<div class="toolbar"><div class="search">${icon('search', { size: 15 })}<input class="input" type="search" placeholder="Search team, name, email…" aria-label="Search" data-f="q"></div>${mode === 'reg' ? sel('pay', 'Payment', ['pending', 'verified', 'rejected', 'not_required']) : ''}${sel('ap', 'Approval', ['pending', 'approved', 'correction', 'rejected'])}${mode === 'team' ? sel('ch', 'Challenge', ['not_started', 'running', 'ended']) : ''}<span class="count"></span></div><div id="tt"></div>`);
      el.addEventListener('input', HX.debounce((e) => { if (e.target.dataset.f === 'q') { f.q = e.target.value; draw(); } }, 200)); el.addEventListener('change', (e) => { if (e.target.dataset.f && e.target.tagName === 'SELECT') { f[e.target.dataset.f] = e.target.value; draw(); } });
      HX.on(el, 'click', '[data-open]', (e, b) => teamDrawer(rows.find((t) => t.id === b.dataset.open), mode, load)); await load();
    };
  }
  P.registrations = teamsPage('reg'); P.teams = teamsPage('team');

  /* ======================= executives ======================= */
  P.executives = async ({ el }) => {
    HX.setTitle('Executives'); let rows = [], opts = {}, f = { q: '', status: HX.params().get('status') || '', club: '', des: '', year: '', section: '' };
    const load = async () => { const [r, c, d, p] = await Promise.all([api.get('/admin/executives', { query: { limit: 200 } }), api.get('/admin/clubs'), api.get('/admin/designations'), api.get('/admin/executive-rows')]); rows = r; opts = { clubs: c, des: d, rows: p }; draw(); };
    const nm = (list, id) => (list.find((x) => x.id === id) || {}).name || '—';
    const assignments = (x) => Array.isArray(x.clubAssignments) && x.clubAssignments.length
      ? x.clubAssignments
      : (Array.isArray(x.clubIds) && x.clubIds.length ? x.clubIds : [x.clubId]).map((clubId) => ({ clubId, designationId: x.designationId }));
    const clubNames = (x) => assignments(x).map((assignment) => {
      const club = nm(opts.clubs, assignment.clubId);
      const designation = nm(opts.des, assignment.designationId);
      return club === '—' ? club : club + (designation === '—' ? '' : ' · ' + designation);
    }).filter((name) => name !== '—').join(', ') || '—';
    const view = () => rows.filter((x) => (!f.q || x.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.status || x.status === f.status) && (!f.club || assignments(x).some((assignment) => assignment.clubId === f.club)) && (!f.des || assignments(x).some((assignment) => assignment.designationId === f.des)) && (!f.year || x.year === f.year) && (!f.section || x.section.toLowerCase() === f.section.toLowerCase()));
    function draw() {
      const v = view();
      HX.mount(el, html`${head('Executives', 'Assign each person a public row and place. Approved executives without a placement cannot be published.', html`<button class="btn btn-ghost" data-man="executive-rows">Display rows</button><button class="btn btn-ghost" data-man="clubs">Clubs</button><button class="btn btn-ghost" data-man="designations">Designations</button>`)}
        <div class="toolbar"><div class="search">${icon('search', { size: 15 })}<input class="input" type="search" placeholder="Search name…" value="${f.q}" data-f="q" aria-label="Search"></div>
          <select class="input" data-f="status" aria-label="Status"><option value="">Status: all</option>${['pending', 'approved', 'rejected'].map((s) => html`<option ${f.status === s ? raw('selected') : ''}>${s}</option>`)}</select>
          <select class="input" data-f="club" aria-label="Club"><option value="">Club: all</option>${opts.clubs.map((c) => html`<option value="${c.id}" ${f.club === c.id ? raw('selected') : ''}>${c.name}</option>`)}</select>
          <select class="input" data-f="des" aria-label="Designation"><option value="">Designation: all</option>${opts.des.map((c) => html`<option value="${c.id}" ${f.des === c.id ? raw('selected') : ''}>${c.name}</option>`)}</select>
          <select class="input" data-f="year" aria-label="Year"><option value="">Year: all</option>${HX.cfg.yearOptions.map((y) => html`<option ${f.year === y ? raw('selected') : ''}>${y}</option>`)}</select>
          <input class="input" data-f="section" placeholder="Section" value="${f.section}" style="width:90px" aria-label="Section"><span class="count">${v.length} of ${rows.length}</span></div>
        ${table([{ label: 'Club · designation', render: (x) => clubNames(x) }, { label: 'Name', render: (x) => html`${avatar('', x.name)}<span class="cell-main">${x.name}</span><br><span class="cell-sub" style="margin-left:46px">${x.email}</span>` }, { label: 'Year / Sec', render: (x) => x.year + ' · ' + x.section },
          { label: '', cls: 'actions', render: (x) => html`${x.status === 'pending' ? html`<button class="btn btn-primary btn-sm" data-st="approved" data-id="${x.id}">Approve</button> <button class="btn btn-danger-ghost btn-sm" data-st="rejected" data-id="${x.id}">Reject</button>` : html`<button class="btn btn-ghost btn-sm" data-vis="${x.id}">${x.visible === false ? 'Show' : 'Hide'}</button>`} <button class="btn btn-ghost btn-sm" data-place="${x.id}">Set row / place</button><button class="btn btn-ghost btn-sm btn-icon" data-edit="${x.id}" aria-label="Edit">${icon('pencil', { size: 14 })}</button> <button class="btn btn-danger-ghost btn-sm btn-icon" data-del="${x.id}" aria-label="Delete">${icon('trash', { size: 14 })}</button>` }], v, { icon: 'user', emptyTitle: rows.length ? 'No matches' : 'No executive applications yet', emptyText: rows.length ? 'Adjust the filters.' : 'Applications arrive through the public executive registration form.' })}`);
    }
    el.addEventListener('input', HX.debounce((e) => { if (e.target.dataset.f && e.target.tagName === 'INPUT') { f[e.target.dataset.f] = e.target.value; const p = e.target.selectionStart, k = e.target.dataset.f; draw(); const n = $('[data-f=' + k + ']', el); n.focus(); n.setSelectionRange(p, p); } }, 200));
    el.addEventListener('change', (e) => { if (e.target.dataset.f && e.target.tagName === 'SELECT') { f[e.target.dataset.f] = e.target.value; draw(); } });
    HX.on(el, 'click', '[data-st]', guard(async (e, b) => {
      await withButtonLoading(b, async () => {
        await api.put('/admin/executives/' + b.dataset.id, { status: b.dataset.st });
        HX.toast('Updated', 'ok');
        await load();
      });
    }));
    HX.on(el, 'click', '[data-vis]', guard(async (e, b) => { const x = rows.find((r) => r.id === b.dataset.vis); await api.put('/admin/executives/' + x.id, { visible: x.visible === false }); load(); }));
    HX.on(el, 'click', '[data-place]', guard(async (e, b) => { const x = rows.find((r) => r.id === b.dataset.place); const result = await HX.formModal({ title: 'Set public row and place', size: 'sm', values: { rowId: x.rowId || (opts.rows[0] || {}).id, place: x.rowId ? x.order : 1 }, fields: [{ name: 'rowId', label: 'Public row', type: 'select', required: true, options: opts.rows.map((r) => ({ value: r.id, label: r.name })) }, { name: 'place', label: 'Place within row', type: 'number', required: true, min: 1, step: 1, hint: 'People at this place and below will move down.' }], submitLabel: 'Save placement', onSubmit: (v) => api.put('/admin/executives/' + x.id + '/placement', { rowId: v.rowId, place: v.place }) }); if (result) { HX.toast('Row and place saved; other people shifted down as needed', 'ok'); await load(); } }));
    HX.on(el, 'click', '[data-del]', guard(async (e, b) => { const x = rows.find((r) => r.id === b.dataset.del); if (await HX.confirm({ title: 'Permanently delete executive?', message: 'Deletes ' + x.name + ' and removes their committee and mentor assignments. This cannot be undone.', confirmLabel: 'Delete all data', tone: 'danger' })) { await api.del('/admin/executives/' + x.id); HX.toast('Executive application permanently deleted', 'ok'); load(); } }));
    HX.on(el, 'click', '[data-edit]', guard(async (_event, button) => {
      const executive = rows.find((row) => row.id === button.dataset.edit);
      const result = await HX.formModal({
        title: 'Edit executive',
        size: 'lg',
        values: Object.assign({}, executive, {
          clubAssignments: assignments(executive),
        }),
        fields: [
          { name: 'name', label: 'Name', required: true, hint: 'Saved in UPPERCASE.' },
          { name: 'email', label: 'Email', type: 'email', required: true },
          {
            name: 'clubAssignments',
            label: 'Clubs and designations',
            type: 'clubassignments',
            required: true,
            options: opts.clubs.map((club) => ({
              value: club.id,
              label: club.name,
            })),
            designationOptions: opts.des.map((designation) => ({
              value: designation.id,
              label: designation.name,
            })),
            hint: 'Choose a designation for each club.',
          },
          { name: 'year', label: 'Year / education', type: 'suggest', options: HX.cfg.yearOptions, required: true, maxlength: 80 },
          { name: 'section', label: 'Section', optional: true, maxlength: 6 },
          {
            name: 'linkedinUrl',
            label: 'LinkedIn profile URL (optional)',
            type: 'url',
            maxlength: 300,
            validate: (value) => value && !/^https:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_%.-]+\/?$/i.test(value)
              ? 'Enter a valid LinkedIn profile URL.'
              : null,
          },
        ],
        onSubmit: (values) =>
          api.put('/admin/executives/' + executive.id, clean(values)),
      });
      if (result) {
        await load();
        HX.toast('Saved', 'ok');
      }
    }));
    HX.on(el, 'click', '[data-man]', (e, b) => { const manager = D[b.dataset.man]; const m = HX.modal({ title: 'Manage ' + manager.title.toLowerCase(), size: 'lg', body: html`<div id="mv"></div>`, onClose: load }); resourceView($('#mv', m.el), manager); });
    await load();
  };

  /* ======================= mentors ======================= */
  P.mentors = async ({ el }) => {
    HX.setTitle('Mentors'); const load = async () => {
      const [ex, teams] = await Promise.all([api.get('/admin/executives', { query: { limit: 200 } }), api.get('/admin/teams', { query: { limit: 200 } })]); const ap = ex.filter((x) => x.status === 'approved'), mentors = ap.filter((x) => x.isMentor), act = teams.filter((t) => t.approvalStatus === 'approved');
      HX.mount(el, html`${head('Mentors', 'Mentors are chosen from approved executives and appear only inside each team’s private workspace.')}<div class="diff"><section><div class="a-head" style="margin-bottom:8px"><h3>Mentor pool</h3></div>${table([{ label: 'Executive', render: (x) => html`${avatar('', x.name)}<span class="cell-main">${x.name}</span>` }, { label: 'Teams', render: (x) => act.filter((t) => t.mentorExecId === x.id).length, cls: 'num' }, { label: 'Mentor', cls: 'actions', render: (x) => html`<button class="btn ${x.isMentor ? 'btn-primary' : 'btn-ghost'} btn-sm" data-tog="${x.id}">${x.isMentor ? 'Mentor' : 'Make mentor'}</button>` }], ap, { icon: 'graduation-cap', emptyTitle: 'No approved executives', emptyText: 'Approve executive applications first.' })}</section>
        <section><div class="a-head" style="margin-bottom:8px"><h3>Team assignments</h3></div>${table([{ label: 'Team', render: (t) => html`<span class="cell-main">${t.name}</span>` }, { label: 'Mentor', cls: 'actions', render: (t) => html`<select class="input" data-asg="${t.id}" style="min-width:150px"><option value="">— none —</option>${mentors.map((x) => html`<option value="${x.id}" ${x.id === t.mentorExecId ? raw('selected') : ''}>${x.name}</option>`)}</select>` }], act, { icon: 'users', emptyTitle: 'No approved teams yet' })}</section></div>`);
    };
    HX.on(el, 'click', '[data-tog]', guard(async (e, b) => { const x = (await api.get('/admin/executives', { query: { limit: 200 } })).find((r) => r.id === b.dataset.tog); await api.put('/admin/executives/' + x.id, { isMentor: !x.isMentor }); load(); }));
    el.addEventListener('change', guard(async (e) => { if (e.target.dataset.asg) { await api.post('/admin/teams/' + e.target.dataset.asg + '/mentor', { execId: e.target.value || null }); HX.toast('Mentor updated', 'ok'); load(); } }));
    await load();
  };

  /* ======================= GitHub monitor ======================= */
  P['github-monitor'] = async ({ el }) => {
    HX.setTitle('GitHub monitor');
    let teams = [], total = 0, selectedId = '', offset = 0;
    const section = (title, data) => html`<section class="panel"><div class="panel-h"><h3>${title}</h3></div><div class="panel-pad"><p>${data.summary}</p>${data.evidence.length ? html`<ul class="fact-list" style="margin-top:12px">${data.evidence.map((item) => html`<li>${item}</li>`)}</ul>` : ''}</div></section>`;
    const draw = () => {
      const selected = teams.find((team) => team.id === selectedId);
      const report = selected && selected.analysis;
      HX.mount(el, html`${head('GitHub monitor', 'Monitor every team repository and generate qualitative consistency, code-similarity, and system-design summaries.', html`<button class="btn btn-ghost btn-sm" data-prev ${offset <= 0 ? 'disabled' : ''}>Previous</button><button class="btn btn-ghost btn-sm" data-next ${offset + teams.length >= total ? 'disabled' : ''}>Next</button><button class="btn btn-ghost btn-sm" data-refresh>${icon('refresh-cw', { size: 14 })} Refresh</button>`)}
        <p class="muted" style="margin:-8px 0 16px">Showing ${total ? offset + 1 : 0}–${offset + teams.length} of ${total} teams. Analyze each connected repository to include it in later cross-team similarity comparisons.</p>
        ${table([
          { label: 'Team', render: (team) => html`<span class="cell-main">${team.name}</span><br><span class="cell-sub">${HX.badge(team.approvalStatus, team.approvalStatus === 'approved' ? 'ok' : 'neutral')}</span>` },
          { label: 'Repository', render: (team) => team.repoUrl ? html`<a class="link" href="${team.repoUrl}" target="_blank" rel="noopener">${team.repoUrl.replace('https://github.com/', '')}</a>` : html`<span class="muted">Not connected</span>` },
          { label: 'AI summary', render: (team) => team.analysis ? html`<span>${HX.badge('Ready', 'ok')}</span><br><span class="cell-sub">${HX.fmt.dateTime(team.analysis.analyzedAt)}</span>` : html`<span class="muted">Not analyzed</span>` },
          { label: '', cls: 'actions', render: (team) => html`${team.analysis ? html`<button class="btn btn-ghost btn-sm" data-view="${team.id}">View summary</button>` : ''}<button class="btn btn-primary btn-sm" data-analyze="${team.id}" ${team.repoUrl ? '' : 'disabled'}>${icon('sparkles', { size: 14 })} ${team.analysis ? 'Analyze again' : 'Analyze'}</button>` },
        ], teams, { icon: 'github', emptyTitle: 'No teams yet', emptyText: 'Registered teams will appear here.' })}
        ${report ? html`<section class="panel" style="margin-top:20px"><div class="panel-h"><div><h2>${selected.name}</h2><p class="muted">AI summary · ${HX.fmt.dateTime(report.analyzedAt)}</p></div></div><div class="panel-pad"><p>${report.summary}</p>
          ${report.repositorySignals ? html`<div class="tiles" style="margin:18px 0">${[['Language', report.repositorySignals.primaryLanguage], ['Source files', report.repositorySignals.sourceFileCount], ['Test files', report.repositorySignals.testFileCount], ['Recent commits', report.repositorySignals.recentCommitCount], ['Contributors', report.repositorySignals.contributorCount]].map((item) => html`<div class="tile"><span class="l">${item[0]}</span><span class="v">${item[1]}</span></div>`)}</div>` : ''}
          <div class="diff" style="margin-top:16px">${section('Code consistency', report.consistency)}${section('Plagiarism / similarity indicators', report.plagiarism)}${section('System design', report.systemDesign)}</div>
          <section class="panel" style="margin-top:16px"><div class="panel-h"><h3>Exact source-file matches</h3></div><div class="panel-pad"><p class="muted">Exact matches are comparison leads only, not a plagiarism finding. AI-generated authorship cannot be reliably determined.</p>${report.exactMatches && report.exactMatches.length ? html`<ul class="fact-list" style="margin-top:12px">${report.exactMatches.map((match) => html`<li><b>${match.teamName}</b> — ${match.fileCount} matching file(s)${match.examples.map((example) => html`<br><code>${example.targetPath}</code> ↔ <code>${example.otherPath}</code>`)}</li>`)}</ul>` : html`<p style="margin-top:12px">No exact matches found in the previously scanned repositories.</p>`}
          ${report.comparisonCoverage ? html`<p class="muted" style="margin-top:12px">Compared ${report.comparisonCoverage.scannedRepositories} of ${report.comparisonCoverage.connectedRepositories} other connected repositories. ${report.comparisonCoverage.unscannedRepositories} have not been analyzed yet.</p>` : ''}</div></section>
          <ul class="fact-list lim" style="margin-top:16px">${report.limitations.map((item) => html`<li>${item}</li>`)}</ul></div></section>` : selected ? html`<div class="panel panel-pad" style="margin-top:20px"><h3>${selected.name}</h3><p class="muted">${selected.repoUrl ? 'Run an AI summary to inspect repository signals.' : 'This team has not connected a GitHub repository.'}</p></div>` : ''}
      `);
    };
    const load = async () => {
      const result = await api.get('/admin/github-monitor', { query: { limit: 200, offset } });
      teams = result.teams;
      total = result.total;
      if (selectedId && !teams.some((team) => team.id === selectedId))
        selectedId = '';
      draw();
    };
    HX.on(el, 'click', '[data-refresh]', guard(load));
    HX.on(el, 'click', '[data-prev]', guard(async () => {
      offset = Math.max(0, offset - 200);
      await load();
    }));
    HX.on(el, 'click', '[data-next]', guard(async () => {
      if (offset + teams.length < total) {
        offset += teams.length;
        await load();
      }
    }));
    HX.on(el, 'click', '[data-view]', (event, button) => {
      selectedId = button.dataset.view;
      draw();
    });
    HX.on(el, 'click', '[data-analyze]', guard(async (event, button) => {
      await withButtonLoading(button, async () => {
        const report = await api.post('/admin/github/' + button.dataset.analyze + '/analyze', {});
        const team = teams.find((item) => item.id === button.dataset.analyze);
        if (team) team.analysis = report;
        selectedId = button.dataset.analyze;
        draw();
        HX.toast('Repository summary generated', 'ok');
      });
    }));
    await load();
  };

  /* ======================= team reviews ======================= */
  P.reviews = async ({ el }) => {
    HX.setTitle('Reviews');
    let forms = [], formBuilder = null, sheet = null, selectedTeamId = null;
    const defaultCriteria = [
      'Problem identification',
      'Communication',
      'Technical ability',
      'Feasibility of solution',
      'Innovation and originality',
      'Teamwork',
      'Repository evidence and progress'
    ].map((label) => ({ label, maxScore: 10 }));
    const reviewUrl = (formId, teamId) => '/admin/review-forms/' + formId + '/teams/' + teamId;
    const readReview = () => {
      const scores = {};
      $$('[data-review-score]', el).forEach((input) => {
        if (input.value !== '') scores[input.dataset.reviewScore] = Number(input.value);
      });
      return {
        scores,
        reviewerNotes: $('[data-review-notes]', el).value
      };
    };
    const currentTeam = () => sheet && sheet.teams.find((team) => team.id === selectedTeamId);
    const draw = () => {
      const selected = currentTeam();
      HX.mount(el, html`${head('Reviews', 'Create review forms and keep each team’s rubric scores and reviewer notes private to administrators.')}
        <section class="panel" style="margin-bottom:20px"><div class="panel-h"><h3>Review forms</h3><button class="btn btn-primary btn-sm" data-new-review-form>${icon('plus', { size: 14 })} New form</button></div>
          ${forms.length ? html`<ul class="list-rows">${forms.map((form) => html`<li><span><b>${form.title}</b><span class="sub">${form.criteria.length} criteria · ${form.reviewCount || 0} of ${form.teamCount || 0} teams reviewed</span></span><span class="row"><button class="btn btn-ghost btn-sm" data-edit-review-form="${form.id}">Edit</button><button class="btn btn-primary btn-sm" data-open-review-form="${form.id}">Open sheets</button></span></li>`)}</ul>` : html`<p class="muted panel-pad">Create a form to start reviewing approved teams.</p>`}
        </section>
        ${formBuilder ? html`<section class="panel" style="margin-bottom:20px"><div class="panel-h"><h3>${formBuilder.id ? 'Edit review form' : 'Create review form'}</h3><button class="btn btn-ghost btn-sm" data-close-review-form>Close</button></div><div class="panel-pad">
          <label class="field"><span>Form title</span><input class="input" data-form-title maxlength="120" value="${formBuilder.title}" required></label>
          <div style="margin-top:20px"><div class="row" style="justify-content:space-between"><h4>Criteria</h4>${formBuilder.locked ? '' : html`<button class="btn btn-ghost btn-sm" data-add-review-criterion>${icon('plus', { size: 14 })} Add criterion</button>`}</div>
          ${formBuilder.locked ? html`<p class="muted" style="margin:8px 0">Criteria are locked after a review has started. You can still update the form title.</p>` : ''}
          <div class="stack" style="--gap:10px;margin-top:12px">${formBuilder.criteria.map((criterion, index) => html`<div class="form-grid" style="grid-template-columns:minmax(0,1fr) 150px auto;align-items:end" data-criterion-row>
            <label class="field"><span>Criterion ${index + 1}</span><input class="input" data-criterion-label value="${criterion.label}" maxlength="100" ${formBuilder.locked ? raw('disabled') : ''}></label>
            <label class="field"><span>Maximum points</span><input class="input" data-criterion-max type="number" min="1" max="100" value="${criterion.maxScore}" ${formBuilder.locked ? raw('disabled') : ''}></label>
            ${formBuilder.locked ? '' : html`<button class="btn btn-danger-ghost btn-sm" data-remove-review-criterion="${index}" aria-label="Remove criterion">Remove</button>`}
            <input type="hidden" data-criterion-id value="${criterion.id || ''}">
          </div>`)}</div></div>
          <div class="row" style="justify-content:flex-end;margin-top:20px"><button class="btn btn-primary" data-save-review-form>Save form</button></div>
        </div></section>` : ''}
        ${sheet ? html`<section class="panel"><div class="panel-h"><div><h3>${sheet.form.title}</h3><p class="muted">Private administrator review sheets · nothing from these sheets is published.</p></div><button class="btn btn-ghost btn-sm" data-close-review-sheet>Close sheets</button></div>
          <div class="diff" style="align-items:start"><div class="table-wrap"><table class="table"><thead><tr><th>Team</th><th>Leader</th><th>Repository</th><th>Review</th><th></th></tr></thead><tbody>${sheet.teams.length ? sheet.teams.map((team) => {
            const review = team.review;
            return html`<tr><td class="cell-main">${team.name}</td><td>${team.leader.name || '—'}</td><td>${team.repoUrl ? html`<a class="link" href="${team.repoUrl}" target="_blank" rel="noopener">Open repo</a>` : 'Not connected'}</td><td>${review ? HX.badge('Review saved', 'ok') : HX.badge('Not reviewed')}</td><td><button class="btn btn-ghost btn-sm" data-select-review-team="${team.id}">${selectedTeamId === team.id ? 'Selected' : 'Review'}</button></td></tr>`;
          }) : html`<tr><td colspan="5" class="muted">No approved teams are available to review yet.</td></tr>`}</tbody></table></div>
          ${selected ? html`<div class="panel" style="align-self:start"><div class="panel-h"><div><h3>${selected.name}</h3><p class="muted">Leader: ${selected.leader.name || '—'}${selected.leader.email ? ' · ' + selected.leader.email : ''}</p></div></div>
            <div class="panel-pad stack" style="--gap:16px">
              ${selected.repoUrl ? html`<a class="link" href="${selected.repoUrl}" target="_blank" rel="noopener">Open public GitHub repository</a>` : html`<p class="muted">This team has not connected a public repository.</p>`}
              ${sheet.form.criteria.map((criterion) => html`<label class="field"><span>${criterion.label} <small class="muted">/ ${criterion.maxScore}</small></span><input class="input" type="number" min="0" max="${criterion.maxScore}" step="1" data-review-score="${criterion.id}" value="${selected.review && selected.review.scores ? selected.review.scores[criterion.id] ?? '' : ''}"></label>`)}
              <label class="field"><span>Private reviewer notes</span><textarea class="input" rows="3" maxlength="3000" data-review-notes>${selected.review ? selected.review.reviewerNotes || '' : ''}</textarea></label>
              <div class="row"><button class="btn btn-primary" data-save-team-review>Save private review</button></div>
            </div></div>` : html`<p class="muted panel-pad">Choose a team to open its review sheet.</p>`}
          </div></section>` : ''}
      `);
    };
    const loadForms = async () => { forms = await api.get('/admin/review-forms', { query: { limit: 200 } }); draw(); };
    const loadSheet = async (formId) => {
      sheet = await api.get('/admin/review-forms/' + formId + '/teams', { query: { limit: 200 } });
      selectedTeamId = sheet.teams.some((team) => team.id === selectedTeamId) ? selectedTeamId : null;
      draw();
    };
    const collectForm = () => {
      const title = $('[data-form-title]', el).value.trim();
      const criteria = $$('[data-criterion-row]', el).map((row) => ({
        id: $('[data-criterion-id]', row).value || undefined,
        label: $('[data-criterion-label]', row).value.trim(),
        maxScore: Number($('[data-criterion-max]', row).value)
      }));
      return { title, criteria };
    };
    HX.on(el, 'click', '[data-new-review-form]', () => {
      formBuilder = { id: null, title: '', criteria: defaultCriteria.map((item) => Object.assign({}, item)), locked: false };
      draw();
    });
    HX.on(el, 'click', '[data-edit-review-form]', (e, button) => {
      const form = forms.find((item) => item.id === button.dataset.editReviewForm);
      formBuilder = {
        id: form.id,
        title: form.title,
        criteria: form.criteria.map((item) => Object.assign({}, item)),
        locked: form.reviewCount > 0
      };
      draw();
    });
    HX.on(el, 'click', '[data-close-review-form]', () => { formBuilder = null; draw(); });
    HX.on(el, 'click', '[data-add-review-criterion]', () => {
      formBuilder.criteria.push({ label: '', maxScore: 10 });
      draw();
    });
    HX.on(el, 'click', '[data-remove-review-criterion]', (e, button) => {
      formBuilder.criteria.splice(Number(button.dataset.removeReviewCriterion), 1);
      draw();
    });
    HX.on(el, 'click', '[data-save-review-form]', guard(async () => {
      const data = collectForm();
      if (!data.title || data.criteria.length < 3 || data.criteria.some((item) => !item.label || !Number.isInteger(item.maxScore) || item.maxScore < 1 || item.maxScore > 100)) {
        HX.toast('Add a title and at least three valid criteria (maximum 100 points each).', 'err');
        return;
      }
      const saved = formBuilder.id
        ? await api.put('/admin/review-forms/' + formBuilder.id, data)
        : await api.post('/admin/review-forms', data);
      HX.toast('Review form saved', 'ok');
      formBuilder = null;
      await loadForms();
      if (sheet && sheet.form.id === saved.id) await loadSheet(saved.id);
    }));
    HX.on(el, 'click', '[data-open-review-form]', guard(async (e, button) => {
      selectedTeamId = null;
      await loadSheet(button.dataset.openReviewForm);
    }));
    HX.on(el, 'click', '[data-close-review-sheet]', () => { sheet = null; selectedTeamId = null; draw(); });
    HX.on(el, 'click', '[data-select-review-team]', (e, button) => {
      selectedTeamId = button.dataset.selectReviewTeam;
      draw();
    });
    HX.on(el, 'click', '[data-save-team-review]', guard(async () => {
      const team = currentTeam();
      const saved = await api.put(reviewUrl(sheet.form.id, team.id), readReview());
      team.review = saved;
      HX.toast('Review saved privately', 'ok');
      draw();
    }));
    await loadForms();
  };

  /* ======================= content + settings ======================= */
  P.content = async ({ el }) => {
    HX.setTitle('Content'); const tabs = [['sponsors', 'Sponsors'], ['footer', 'Footer & social']]; const requestedTab = HX.params().get('tab'); let cur = tabs.some((tab) => tab[0] === requestedTab) ? requestedTab : 'sponsors';
    const draw = async () => { HX.mount(el, html`${head('Content', 'Manage public-site content. Contact details and prizes live in the Event editor.')}<div class="tabs" role="tablist">${tabs.map((t) => html`<button role="tab" data-tab="${t[0]}" aria-selected="${t[0] === cur}">${t[1]}</button>`)}</div><div id="tp" style="padding-top:20px"></div>`);
      const host = $('#tp', el); if (cur === 'footer') { const c = await api.get('/admin/content'); const defs = [{ name: 'blurb', label: 'Footer blurb', type: 'textarea', full: true }].concat(['website', 'github', 'linkedin', 'instagram', 'twitter', 'youtube'].map((k) => ({ name: k, label: k[0].toUpperCase() + k.slice(1) + ' URL', type: 'url', optional: true }))); HX.mount(host, html`<form class="editor-sec" novalidate><div class="body form-grid">${HX.fields.render(defs, Object.assign({}, c.footer, c.social))}<div class="field-full"><button class="btn btn-primary">Save</button></div></div></form>`); const f = $('form', host); HX.fields.bind(f); f.addEventListener('submit', guard(async (e) => { e.preventDefault(); const v = HX.fields.read(f, defs), er = HX.fields.validate(defs, v); HX.fields.showErrors(f, er); if (Object.keys(er).length) return; const { blurb, ...soc } = v; await api.put('/admin/content', { footer: { blurb }, social: soc }); HX.toast('Saved', 'ok'); })); }
      else resourceView(host, D[cur]); };
    HX.on(el, 'click', '[data-tab]', (e, b) => { cur = b.dataset.tab; draw(); }); await draw();
  };
  P.settings = async ({ el }) => {
    HX.setTitle('Settings'); const c = await api.get('/admin/content');
    const theme = c.theme && c.theme.default ? c.theme.default : 'system';
    const registration = c.registration || {};
    const defs = [{ type: 'heading', label: 'Theme' }, { name: 'theme', label: 'Default theme for first-time visitors', type: 'select', options: [{ value: 'system', label: 'Follow system' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], required: true }, { type: 'heading', label: 'Registration policy' }, { name: 'requirePaymentBeforeApproval', label: 'Require verified payment before a team can be approved', type: 'checkbox' }];
    HX.mount(el, html`${head('Settings', 'Platform-wide behaviour. Edition-specific values are in the Event editor.')}<form class="editor-sec" novalidate><div class="body form-grid">${HX.fields.render(defs, { theme, requirePaymentBeforeApproval: registration.requirePaymentBeforeApproval !== false })}<div class="field-full"><button class="btn btn-primary">Save settings</button></div></div></form>
      <section class="editor-sec" style="margin-top:24px"><header><h3>Notifications</h3></header><div class="body"><p class="muted" style="max-width:70ch">Notifications are generated by the backend from configured event times and each team’s actual start time (Asia/Kolkata): registration deadlines, problem releases, timeline events with reminders enabled, approvals, payment updates, challenge reminders at 6 h and 1 h remaining, and manual announcements (send from the Timeline page).</p></div></section>`);
    const f = $('form', el); HX.fields.bind(f); f.addEventListener('submit', guard(async (e) => { e.preventDefault(); const v = HX.fields.read(f, defs); await api.put('/admin/content', { theme: { default: v.theme }, registration: { requirePaymentBeforeApproval: v.requirePaymentBeforeApproval, memberIdProofRequired: v.memberIdProofRequired } }); HX.toast('Settings saved', 'ok'); }));
  };
})(window.HX);
