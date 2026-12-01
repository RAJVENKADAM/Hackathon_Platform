/* participant.js — private competition workspace. Authorisation is enforced by the backend; the UI only reflects it. */
(function (HX) {
  'use strict';
  const { html, raw, icon, $ } = HX;
  const P = HX.pages;
  let ME = null;
  async function me(force) { if (!ME || force) { ME = await HX.api.get('/participant/me'); HX.setClock(ME.serverTime); HX.ed = ME.edition.cfg; const t = $('#top-team'); if (t) t.textContent = ME.team.name + (ME.team.teamId ? ' · ' + ME.team.teamId : ''); } return ME; }
  const head = (t, s) => html`<div class="pg-head"><span class="eyebrow">${ME ? ME.team.name : 'Workspace'}</span><h1>${t}</h1>${s ? html`<p>${s}</p>` : ''}</div>`;
  const tile = (l, v, mono) => html`<div class="tile"><span class="l">${l}</span><span class="v ${mono ? 'mono' : ''}">${v}</span></div>`;
  const isLeader = () => ME.participant.role === 'leader';
  const approved = () => ME.team.approvalStatus === 'approved';
  const alert = (tone, title, text) => html`<div class="alert alert-${tone}">${icon(tone === 'ok' ? 'check-circle' : 'alert-triangle', { size: 18 })}<div><b>${title}</b>${text}</div></div>`;
  const stateAlert = () => { const t = ME.team; return t.approvalStatus === 'rejected' ? alert('err', 'Application rejected', t.rejectionReason || '') : t.approvalStatus === 'correction' ? alert('warn', 'Correction requested', t.correction || '') : t.paymentStatus === 'rejected' ? alert('err', 'Payment rejected', t.paymentNote || '') : !approved() ? alert('info', 'Awaiting approval', 'Organisers verify payment and review your team separately. Your Team ID appears here once approved.') : ''; };

  /* -------------------- login -------------------- */
  P['p-login'] = async ({ el }) => {
    HX.setTitle('Sign in'); if (HX.session.get('participant')) { location.replace('dashboard.html'); return; }
    const defs = [
      { name: 'email', label: 'Email address', type: 'email', required: true, autocomplete: 'email' },
      { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password' }
    ];
    HX.mount(el, html`<div class="auth-card"><div><span class="eyebrow"><i class="brand-k">K</i>Quest ${HX.brand.year()} · Team leader</span><h1 style="margin-top:14px">Sign in</h1><p class="muted" style="margin-top:8px">Use the team leader email and password created during registration. Team members do not sign in.</p></div><form novalidate>${HX.fields.render(defs, {})}<p class="form-err" hidden role="alert"></p><button class="btn btn-primary btn-lg" style="margin-top:6px">Sign in</button></form><p class="muted" style="font-size:.88rem">New team or executive application? <a class="link" href="${HX.url('register/index.html')}">Register</a></p></div>`);
    const f = $('form', el); HX.fields.bind(f);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const values = HX.fields.read(f, defs), errors = HX.fields.validate(defs, values); HX.fields.showErrors(f, errors);
      if (Object.keys(errors).length) return;
      const button = $('button', f); button.classList.add('is-loading');
      try {
        await HX.api.post('/auth/participant/login', values);
        HX.session.set('participant');
        const next = HX.params().get('next');
        location.href = next && /^participant\//.test(next) ? HX.url(next) : 'dashboard.html';
      } catch (error) {
        button.classList.remove('is-loading');
        const message = $('.form-err', f); message.textContent = error.message; message.hidden = false;
      }
    });
  };

  /* -------------------- dashboard -------------------- */
  P.dashboard = async ({ el }) => {
    HX.setTitle('Dashboard'); await me(true); const t = ME.team, ch = t.challengeState;
    HX.mount(el, html`${head('Dashboard', 'Everything about your team in one place.')}${stateAlert()}
      <div class="tiles">${tile('Team ID', t.teamId || 'Pending approval', true)}${tile('Registration', HX.status('approval', t.approvalStatus))}${tile('Payment', HX.status('payment', t.paymentStatus))}${tile('Domain', ME.domain ? ME.domain.name : '—')}${tile('Problem', ME.problem ? ME.problem.title : t.customProblem ? t.customProblem.title : 'Not selected')}${tile('Mentor', ME.mentor ? ME.mentor.name : 'Not assigned')}${tile('Challenge', HX.status('challenge', ch))}</div>
      <div class="cols"><div class="stack" style="--gap:24px"><section class="panel"><div class="panel-h"><h3>Team members (${t.members.length}/${t.size})</h3><a class="link" href="team.html">Open workspace</a></div><ul class="list-rows">${t.members.map((m) => html`<li><span>${m.name}<span class="sub">${m.email}</span></span>${m.role === 'leader' ? HX.badge('Leader', 'info') : HX.badge('Member')}</li>`)}</ul></section>
        <section class="panel"><div class="panel-h"><h3>Announcements</h3></div>${ME.announcements.length ? html`<ul class="list-rows">${ME.announcements.map((a) => html`<li><span><b>${a.title}</b><span class="sub">${a.body}</span></span><time class="sub mono">${HX.fmt.rel(a.at)}</time></li>`)}</ul>` : html`<p class="muted panel-pad">No announcements yet.</p>`}</section>
</div>
        <section class="panel"><div class="panel-h"><h3>Important deadlines</h3></div>${ME.deadlines.length ? html`<ul class="list-rows">${ME.deadlines.map((d) => html`<li><span>${d.activity}<span class="sub">${HX.fmt.dateTime(HX.fmt.wall(d.date, d.startTime))}</span></span></li>`)}</ul>` : html`<p class="muted panel-pad">The organisers have not published deadlines.</p>`}        ${t.challenge ? html`<div class="panel-pad" style="border-top:1px solid var(--line)"><span class="eyebrow">Challenge ends</span><p class="mono" style="margin-top:8px;font-weight:600">${HX.fmt.dateTime(t.challenge.endsAt)}</p></div>` : ''}</section></div>`);
  };

  /* -------------------- team workspace -------------------- */
  P.team = async ({ el }) => {
    HX.setTitle('Team workspace'); await me(true); const t = ME.team, c = ME.edition.cfg; const open = ME.domain && ME.domain.openInnovation;
    const locked = c.problemSelectionLocked || t.challengeState !== 'not_started';
    HX.mount(el, html`${head('Team workspace', 'Private to your team and the organisers.')}${stateAlert()}
      <div class="cols"><div class="stack" style="--gap:24px"><section class="panel"><div class="panel-h"><h3>Team</h3></div><dl class="kv panel-pad" style="padding-block:6px"><dt>Name</dt><dd>${t.name}</dd><dt>Team ID</dt><dd class="mono">${t.teamId || 'Pending approval'}</dd><dt>Domain</dt><dd>${ME.domain ? ME.domain.name : '—'}</dd><dt>Leader</dt><dd>${(t.members.find((m) => m.role === 'leader') || {}).name}</dd><dt>Mentor</dt><dd>${ME.mentor ? html`${ME.mentor.name}<br><span class="muted">${ME.mentor.designation || ''} · ${ME.mentor.club || ''}</span><br><a class="link" href="mailto:${ME.mentor.email}">${ME.mentor.email}</a>` : 'Not assigned yet'}</dd><dt>Repository</dt><dd>${t.repoUrl ? html`<a class="link" href="${t.repoUrl}" target="_blank" rel="noopener">${t.repoUrl}</a>` : 'Not connected'}</dd></dl></section>
        <section class="panel"><div class="panel-h"><h3>Members</h3>${HX.badge(t.members.length + ' of ' + t.size + ' joined')}</div><div class="table-wrap" style="border:0;border-radius:0"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>College</th><th>Role</th></tr></thead><tbody>${t.members.map((m) => html`<tr><td class="cell-main">${m.name}</td><td>${m.email}</td><td class="num">${m.phone}</td><td>${m.college}</td><td>${m.role === 'leader' ? 'Leader' : 'Member'}</td></tr>`)}</tbody></table></div></section></div>
        <div class="stack" style="--gap:24px"><section class="panel"><div class="panel-h"><h3>Selected problem</h3></div><div class="panel-pad">${ME.problem ? html`<h3>${ME.problem.title}</h3><p class="muted" style="margin-top:8px;white-space:pre-line">${ME.problem.description}</p>` : t.customProblem ? html`<h3>${t.customProblem.title}</h3><p class="muted" style="margin-top:8px">${t.customProblem.description}</p>` : html`<p class="muted">No problem selected yet.</p>`}${isLeader() && approved() && !locked ? html`<button class="btn btn-ghost btn-sm" style="margin-top:16px" data-pick>${icon('target', { size: 15 })} ${ME.problem || t.customProblem ? 'Change' : 'Select'} problem</button>` : isLeader() && locked ? html`<p class="muted" style="margin-top:12px;font-size:.85rem">${icon('lock', { size: 13 })} Selection is locked.</p>` : ''}</div></section>
        <section class="panel"><div class="panel-h"><h3>GitHub repository</h3></div><div class="panel-pad">${isLeader() ? html`<p class="muted" style="font-size:.9rem;margin-bottom:12px">Public repositories only.</p><button class="btn btn-ghost btn-sm" data-repo>${icon('github', { size: 15 })} ${t.repoUrl ? 'Change' : 'Connect'} repository</button>` : html`<p class="muted">The team leader connects the repository.</p>`}</div></section>
        <section class="panel"><div class="panel-h"><h3>Challenge</h3>${HX.status('challenge', t.challengeState)}</div><div class="panel-pad"><a class="btn btn-primary btn-sm" href="challenge.html">Open challenge ${icon('arrow-right', { size: 14 })}</a></div></section></div></div>`);
    HX.on(el, 'click', '[data-repo]', async () => { const r = await HX.formModal({ title: 'Connect GitHub repository', fields: [{ name: 'url', label: 'Public repository URL', type: 'url', required: true, placeholder: 'https://github.com/owner/repo', full: true, default: t.repoUrl }], submitLabel: 'Connect', onSubmit: (v) => HX.api.put('/participant/repo', { url: v.url }) }); if (r) { HX.toast('Repository connected', 'ok'); P.team({ el }); } });
    HX.on(el, 'click', '[data-pick]', async () => {
      const opts = ME.problems.filter((p) => p.domainId === t.domainId).map((p) => ({ value: p.id, label: p.title })); if (open) opts.push({ value: '__custom', label: 'Propose my own problem' });
      if (!opts.length) { HX.toast('No problem statements have been released for your domain yet.', 'err'); return; }
      const r = await HX.formModal({ title: 'Select problem', fields: [{ name: 'problemId', label: 'Problem', type: 'select', required: true, options: opts, full: true, default: t.problemId }, { name: 'customTitle', label: 'Your problem title', hint: 'Only for “Propose my own problem”.', full: true, optional: true }, { name: 'customDescription', label: 'Describe the problem', type: 'textarea', full: true, optional: true }], onSubmit: (v) => HX.api.put('/participant/problem', v.problemId === '__custom' ? { customTitle: v.customTitle, customDescription: v.customDescription } : { problemId: v.problemId }) }); if (r) { HX.toast('Problem saved', 'ok'); P.team({ el }); }
    });
  };

  /* -------------------- challenge -------------------- */
  let tm;
  P.challenge = async ({ el }) => {
    HX.setTitle('Challenge'); clearInterval(tm); await me(true); const t = ME.team, hrs = 24;
    const draw = () => {
      const ch = ME.team.challenge, state = ME.team.challengeState;
      HX.mount(el, html`${head('Challenge', 'Every team shares the same global 24-hour event window.')}
        <div class="timer-stage">${state === 'not_started' ? html`<span class="status status-neutral">Global event starts</span><div class="timer-big" id="tb">--:--:--</div><p class="lede">${ch ? 'The event starts at ' + HX.fmt.dateTime(ch.startedAt) + '. The clock will begin automatically for all teams.' : 'The organisers have not published the global start time yet.'}</p>`
        : html`<span class="status status-${state === 'running' ? 'ok' : 'neutral'}">${state === 'running' ? 'Clock running' : 'Challenge ended'}</span><div class="timer-big" id="tb" aria-live="off">--:--:--</div><div class="timer-bar" aria-hidden="true"><i id="tbar"></i></div><div class="timer-meta"><span>Started<b>${HX.fmt.dateTime(ch.startedAt)}</b></span><span>Ends<b>${HX.fmt.dateTime(ch.endsAt)}</b></span>${(ch.extensions || []).length ? html`<span>Admin adjustments<b>${ch.extensions.length}</b></span>` : ''}</div>${state === 'running' ? html`<div class="row"><a class="btn btn-primary" href="github-activity.html">View GitHub activity ${icon('arrow-right', { size: 15 })}</a></div>` : ''}`}</div>
        ${ME.problem || t.customProblem ? html`<section class="panel" style="margin-top:24px"><div class="panel-h"><h3>Your brief</h3></div><div class="panel-pad"><h3>${(ME.problem || t.customProblem).title}</h3><p style="white-space:pre-line;margin-top:10px;color:var(--ink-2)">${(ME.problem || t.customProblem).description}</p>${ME.problem && ME.problem.outcome ? html`<h4 style="margin-top:20px">Expected outcome</h4><p style="white-space:pre-line">${ME.problem.outcome}</p>` : ''}${ME.problem && ME.problem.constraints ? html`<h4 style="margin-top:20px">Constraints</h4><p style="white-space:pre-line">${ME.problem.constraints}</p>` : ''}</div></section>` : html`<div style="margin-top:24px">${HX.empty({ icon: 'file-text', title: 'No problem selected', text: 'Select a problem in the team workspace.', action: '<a class="btn btn-ghost btn-sm" href="team.html">Team workspace</a>' })}</div>`}`);
      if (ch && (state === 'running' || state === 'not_started')) { const tb = $('#tb'), bar = $('#tbar'), total = ch.endsAt - ch.startedAt; const upd = () => { const target = state === 'not_started' ? ch.startedAt : ch.endsAt, left = target - HX.now(); if (tb) tb.textContent = HX.fmt.hms(left); if (tb) tb.classList.toggle('low', state === 'running' && left < 6 * 36e5); if (tb) tb.classList.toggle('crit', state === 'running' && left < 36e5); if (bar) bar.style.width = Math.max(0, (left / total) * 100) + '%'; if (left <= 0) { clearInterval(tm); me(true).then(draw); } }; upd(); tm = setInterval(upd, 1000); }
      else if (ch && $('#tb')) $('#tb').textContent = '00:00:00';
    };
    draw(); setInterval(() => { if (navigator.onLine) me(true).then(draw).catch(() => {}); }, 60000);
  };

  /* -------------------- github activity -------------------- */
  P['github-activity'] = async ({ el }) => {
    HX.setTitle('GitHub activity'); await me(true);
    const load = async () => {
      HX.mount($('#gh', el), HX.skeleton(3)); const g = await HX.api.get('/participant/github');
      if (!g.connected) return HX.mount($('#gh', el), HX.empty({ icon: 'github', title: 'No repository connected', text: isLeader() ? 'Connect your public repository from the team workspace.' : 'Your team leader connects the repository.', action: '<a class="btn btn-primary btn-sm" href="team.html">Team workspace</a>' }));
      if (g.error) return HX.mount($('#gh', el), HX.errorState({ message: g.error }));
      const authors = [...new Set(g.commits.map((c) => c.author))];
      HX.mount($('#gh', el), html`<div class="tiles" style="margin-bottom:24px">${tile('Repository', html`<a class="link" href="${g.repo.url}" target="_blank" rel="noopener">${g.repo.fullName}</a>`)}${tile('Latest activity', g.commits[0] ? HX.fmt.dateTime(g.commits[0].date) : 'None')}${tile('Commits fetched', g.commits.length)}${tile('Authors', authors.length)}${tile('Branches', g.branches.length)}</div>
        <div class="cols"><section class="panel"><div class="panel-h"><h3>Commits</h3></div>${g.commits.length ? g.commits.map((c) => html`<div class="commit">${icon('git-commit', { size: 18 })}<div><a href="${c.url}" target="_blank" rel="noopener"><b>${c.message}</b></a><br><code>${c.sha.slice(0, 7)}</code> · ${c.author}</div><small>${HX.fmt.dateTime(c.date)}</small></div>`) : html`<p class="muted panel-pad">No commits yet.</p>`}</section>
        <div class="stack" style="--gap:24px"><section class="panel"><div class="panel-h"><h3>Pushes</h3></div>${g.pushes.length ? html`<ul class="list-rows">${g.pushes.slice(0, 8).map((p) => html`<li><span>${p.actor}<span class="sub">${icon('git-branch', { size: 12 })} ${p.branch} · ${p.commits} commit(s)</span></span><span class="sub mono">${HX.fmt.rel(p.at)}</span></li>`)}</ul>` : html`<p class="muted panel-pad">No recent push events.</p>`}</section>
        <section class="panel"><div class="panel-h"><h3>Branches</h3></div><div class="panel-pad row">${g.branches.map((b) => html`<span class="chip">${b}</span>`)}</div></section>
        <section class="panel"><div class="panel-h"><h3>Latest file changes</h3></div>${g.latestFiles.length ? html`<ul class="list-rows">${g.latestFiles.map((f) => html`<li><span class="mono" style="font-size:.8rem;overflow-wrap:anywhere">${f.name}</span><span class="sub mono">+${f.additions} −${f.deletions}</span></li>`)}</ul>` : html`<p class="muted panel-pad">No file data.</p>`}</section></div></div>`);
    };
    HX.mount(el, html`${head('GitHub activity', 'Visible to your team and the organisers only.')}<div class="row" style="margin:-8px 0 20px"><button class="btn btn-ghost btn-sm" data-refresh>${icon('refresh', { size: 14 })} Refresh</button></div><div id="gh"></div>`);
    HX.on(el, 'click', '[data-refresh]', load); await load();
  };

})(window.HX);
