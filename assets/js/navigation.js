/* navigation.js — shared shells: public header/footer, participant rail, admin sidebar, notification centre */
(function (HX) {
  'use strict';
  const { html, raw, icon, $, $$ } = HX;
  const NAV = [['about.html', 'About', 'about'], ['organisers.html', 'Organisers', 'organisers'], ['faq.html', 'FAQ', 'faq'], ['contact.html', 'Contact', 'contact']];
  const PNAV = [['dashboard.html', 'Dashboard', 'layout-dashboard', 'dashboard'], ['team.html', 'Team workspace', 'users', 'team'], ['problems.html', 'Problem statements', 'file-text', 'problems'], ['timeline.html', 'Timeline', 'calendar', 'timeline'], ['challenge.html', 'Challenge', 'timer', 'challenge'], ['github-activity.html', 'GitHub activity', 'github', 'github-activity']];
  const ENAV = [['members-dashboard.html', 'Members Dashboard', 'layout-dashboard', 'members-dashboard']];
  const ANAV = [
    ['Overview', [['dashboard.html', 'Dashboard', 'layout-dashboard', 'dashboard'], ['audit.html', 'Audit log', 'history', 'audit']]],
    ['Event', [['editions.html', 'Editions', 'layers', 'editions'], ['event-editor.html', 'Event editor', 'pencil', 'event-editor'], ['domains.html', 'Domains', 'target', 'domains'], ['problems.html', 'Problems', 'file-text', 'problems'], ['timeline.html', 'Timeline', 'calendar', 'timeline']]],
    ['People', [['registrations.html', 'Registrations', 'shield-check', 'registrations'], ['teams.html', 'Teams', 'users', 'teams'], ['executives.html', 'Executives', 'user', 'executives'], ['committees.html', 'Committees', 'briefcase', 'committees'], ['mentors.html', 'Mentors', 'graduation-cap', 'mentors']]],
    ['Review', [['github-review.html', 'GitHub activity', 'github', 'github-review'], ['reviews.html', 'Reviews', 'clipboard-check', 'reviews']]],
    ['Site', [['content.html', 'Content', 'megaphone', 'content'], ['settings.html', 'Settings', 'sliders', 'settings']]]
  ];

  const brandLink = (href) => html`<a class="brand" href="${href}" aria-label="${HX.brand.name()} — home"><span class="brand-txt"><b><i class="brand-k">K</i>Quest ${HX.brand.year()}</b></span></a>`;
  const themeBtn = () => html`<button class="btn btn-icon btn-ghost" data-theme-toggle type="button"></button>`;
  HX.contactPeople = () => {
    const contact = (HX.ed && HX.ed.contact) || {};
    const people = (Array.isArray(contact.people) ? contact.people : [])
      .slice(0, 3)
      .map((person, index) => ({
        name: person && (person.name || (index === 0 ? contact.name : "")),
        mobile:
          person &&
          (person.mobile ||
            person.phone ||
            (index === 0 ? contact.mobile || contact.phone : "")),
      }))
      .filter((person) => person.name && person.mobile);
    if (
      !people.length &&
      contact.name &&
      (contact.mobile || contact.phone)
    ) {
      people.push({
        name: contact.name,
        mobile: contact.mobile || contact.phone,
      });
    }
    return people;
  };
  HX.pendingApplicationView = (teamName, returningLogin) => {
    HX.setTitle("Application pending");
    const people = HX.contactPeople();
    return html`<section class="section">
      <div class="container pending-view">
        <header class="pending-summary">
          <span class="eyebrow">Application status</span>
          <h1>Pending review</h1>
          <p>
            ${returningLogin
              ? html`Your application for <b>${teamName}</b> is still pending.`
              : html`Your registration for <b>${teamName}</b> has been submitted and is pending review.`}
          </p>
          ${HX.status("approval", "pending")}
        </header>
        <section>
          <h2>What happens next?</h2>
          <ol class="pending-steps">
            <li><div><b>Organiser approval</b><p>The organisers will review your application and payment details, then approve it.</p></div></li>
            <li><div><b>Mentor guidance</b><p>After approval, your mentor will contact your team with the next steps.</p></div></li>
            <li><div><b>Check your status</b><p>${returningLogin ? "This page shows your current status. Sign in again later to check for updates." : "Sign in to your account to see status updates."} Workspace access is available after approval.</p></div></li>
          </ol>
        </section>
        ${returningLogin
          ? ""
          : html`<div class="row">
              <a class="btn btn-primary" href="${HX.url("participant/login.html")}">Sign in to view status ${icon("arrow-right", { size: 16 })}</a>
              <a class="btn btn-ghost" href="${HX.url("index.html")}">Back to home</a>
            </div>`}
        <section class="pending-contact">
          <h2>Need help?</h2>
          ${people.length
            ? html`<div class="contact-grid" aria-label="KQuest phone contacts">
                ${people.map(
                  (person) =>
                    html`<article class="contact-card">
                      <span class="contact-card-icon" aria-hidden="true">${icon("phone", { size: 20 })}</span>
                      <div class="contact-card-line">
                        <h2>${person.name}</h2>
                        <a class="contact-mobile" href="tel:${person.mobile}">${person.mobile}</a>
                      </div>
                    </article>`,
                )}
              </div>`
            : html`<p class="muted">Contact details have not been published yet. Visit the <a class="link" href="${HX.url("contact.html")}">contact page</a> for updates.</p>`}
        </section>
      </div>
    </section>`;
  };

  /* -------- notification centre -------- */
  const RK = 'hx.notif.read';
  function bell() { return html`<div class="notif"><button class="btn btn-icon btn-ghost" id="bell" aria-haspopup="true" aria-expanded="false" aria-controls="notif-panel" aria-label="Notifications">${icon('bell')}<i class="notif-n" hidden></i></button><div class="notif-panel" id="notif-panel" hidden><header><b>Notifications</b><button class="link-btn" data-readall>Mark all read</button></header><div class="notif-list" aria-live="polite"></div></div></div>`; }
  async function initNotifs() {
    const btn = $('#bell'); if (!btn) return; const panel = $('#notif-panel'), list = $('.notif-list', panel), dot = $('.notif-n', btn);
    const scope = HX.scope === 'admin' ? 'admin' : HX.scope === 'participant' ? (HX.session.get('role') === 'executive' ? 'executive' : 'participant') : 'public';
    const readKey = RK + '.' + scope, dismissedKey = 'hx.announce.dismissed.' + scope;
    let items = [];
    const read = () => new Set(HX.store.get(readKey, []));
    const paint = () => {
      const r = read(), n = items.filter((x) => !r.has(x.id)).length; dot.hidden = !n; dot.textContent = n > 9 ? '9+' : n;
      HX.mount(list, items.length ? items.map((x) => html`<article class="notif-item ${r.has(x.id) ? '' : 'unread'} lv-${x.level}"><span class="notif-ic">${icon(x.type === 'deadline' || x.level === 'warn' ? 'clock' : x.type === 'approval' || x.type === 'payment' ? 'shield-check' : x.type === 'challenge' ? 'timer' : 'megaphone', { size: 16 })}</span><div><b>${x.title}</b><p>${x.body}</p><time>${HX.fmt.rel(x.at)}</time></div></article>`) : html`<p class="notif-empty">You're all caught up. Notifications appear here when something needs your attention.</p>`);
    };
    try { items = await HX.api.get('/notifications', { query: { scope } }); } catch (e) { if (HX.scope === 'admin') HX.toast(e.message || 'Could not load notifications.', 'err'); items = []; }
    paint(); setBanner(items.find((x) => x.level === 'err' || x.level === 'warn'), dismissedKey);
    const toggle = (open) => { panel.hidden = !open; btn.setAttribute('aria-expanded', open); if (open) paint(); };
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(panel.hidden); });
    document.addEventListener('click', (e) => { if (!panel.hidden && !e.target.closest('.notif')) toggle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { toggle(false); btn.focus(); } });
    $('[data-readall]', panel).addEventListener('click', () => { HX.store.set(readKey, items.map((x) => x.id)); paint(); });
  }
  /* slim top-bar announcement for the most urgent notification */
  function setBanner(n, dismissedKey) {
    const host = $('#hx-announce'); if (!host || !n || HX.store.get(dismissedKey) === n.id) { if (host) host.hidden = true; return; }
    host.hidden = false; HX.mount(host, html`<div class="container announce-in lv-${n.level}">${icon('megaphone', { size: 15 })}<span><b>${n.title}.</b> ${n.body}</span><button class="btn btn-icon btn-subtle" aria-label="Dismiss" data-dismiss>${icon('x', { size: 14 })}</button></div>`);
    $('[data-dismiss]', host).addEventListener('click', () => { HX.store.set(dismissedKey, n.id); host.hidden = true; });
  }



  /* -------- public shell -------- */
  function publicShell() {
    const page = HX.page, root = HX.root, hasSession = !!HX.session.get('participant');
    const link = (h, t, k) => html`<a href="${HX.url(h)}" ${page === k ? raw('aria-current="page"') : ''}>${t}</a>`;
    const st = HX.eventState();
    HX.mount($('#hx-header'), html`<div class="container nav-row">${brandLink(HX.url('index.html'))}
      <nav class="nav-main" aria-label="Primary">${NAV.map((n) => link(n[0], n[1], n[2]))}</nav>
      <div class="nav-tools">${bell()}${themeBtn()}<a class="btn btn-ghost btn-sm nav-login" href="${HX.url(hasSession ? 'participant/dashboard.html' : 'participant/login.html')}">${hasSession ? 'My workspace' : 'Login'}</a>
        <button class="btn btn-icon btn-ghost nav-burger" aria-label="Open menu" aria-expanded="false" data-burger>${icon('menu')}</button></div></div>`);
    const sheet = document.createElement('div'); sheet.className = 'sheet'; sheet.hidden = true; sheet.id = 'sheet';
    sheet.innerHTML = '<div class="sheet-in"><nav aria-label="Mobile">' + [['index.html', 'Home']].concat(NAV.map((n) => [n[0], n[1]])).map((n) => '<a href="' + HX.url(n[0]) + '">' + HX.esc(n[1]) + '<span>' + icon('arrow-up-right', { size: 18 }).s + '</span></a>').join('') + '</nav><div class="sheet-cta"><a class="btn btn-ghost btn-lg" href="' + HX.url(hasSession ? 'participant/dashboard.html' : 'participant/login.html') + '">' + (hasSession ? 'My workspace' : 'Login') + '</a></div></div>';
    document.body.appendChild(sheet);
    const burger = $('[data-burger]'); const setSheet = (o) => { sheet.hidden = !o; burger.setAttribute('aria-expanded', o); burger.innerHTML = (o ? icon('x') : icon('menu')).s; document.body.classList.toggle('no-scroll', o); };
    burger.addEventListener('click', () => setSheet(sheet.hidden)); sheet.addEventListener('click', (e) => { if (e.target.closest('a')) setSheet(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) setSheet(false); });
    footer(); initNotifs();
  }

  function footer() {
    const f = $('#hx-footer'); if (!f) return; const c = HX.ed || {}, contacts = HX.contactPeople(), soc = (HX.site.content || {}).social || {}, orgs = HX.site.organisers || [];
    const socials = Object.keys(soc).filter((k) => soc[k]);
    HX.mount(f, html`<div class="container foot-top"><div class="foot-brand"><div class="foot-word"><i class="brand-k">K</i>Quest ${HX.brand.year()}</div>${(HX.site.content.footer || {}).blurb ? html`<p class="foot-blurb">${HX.site.content.footer.blurb}</p>` : ''}</div>
      <div class="foot-cols"><div><h4>Event</h4>${NAV.filter((n) => n[2] === 'about' || n[2] === 'organisers').map((n) => html`<a href="${HX.url(n[0])}">${n[1]}</a>`)}</div><div><h4>Participate</h4><a href="${HX.url('participant/login.html')}">Login</a>${NAV.filter((n) => n[2] === 'faq' || n[2] === 'contact').map((n) => html`<a href="${HX.url(n[0])}">${n[1]}</a>`)}</div>
      <div class="foot-contact"><h4>Contact</h4>${contacts.length ? html`<div class="foot-contact-list">${contacts.map((person) => html`<article class="foot-contact-card"><strong class="foot-contact-name">${person.name}</strong><a class="foot-contact-phone" href="tel:${person.mobile}" aria-label="Call ${person.name} at ${person.mobile}">${icon('phone', { size: 16 })}<span>${person.mobile}</span></a></article>`)}</div>` : html`<span class="muted">Contact details to be announced</span>`}${socials.map((k) => html`<a href="${soc[k]}" rel="noopener" target="_blank">${k[0].toUpperCase() + k.slice(1)}</a>`)}</div></div></div>
      <div class="container foot-org"><span class="eyebrow">Organised by</span><ul>${orgs.length ? orgs.map((o) => html`<li>${o.name}</li>`) : html`<li class="muted">Organisers to be announced</li>`}</ul></div>
      <div class="container foot-bot"><span>© ${new Date().getFullYear()} ${HX.brand.name()}</span><span><a href="${HX.url('organisers.html')}">Organisers</a></span></div>`);
  }

  /* -------- participant shell -------- */
  async function participantShell() {
    const page = HX.page, executive = HX.session.get('role') === 'executive';
    const nav = executive ? ENAV : PNAV;
    HX.mount($('#hx-side'), html`<div class="side-brand">${brandLink(HX.url('index.html'))}</div><nav aria-label="Workspace">${nav.map((n) => html`<a href="${n[0]}" ${page === n[3] ? raw('aria-current="page"') : ''}>${icon(n[2], { size: 18 })}<span>${n[1]}</span></a>`)}</nav><div class="side-foot"><a href="${HX.url('index.html')}">${icon('arrow-left', { size: 14 })} Public site</a></div>`);
    HX.mount($('#hx-header'), html`<div class="app-top-in"><span class="eyebrow" id="top-team">${executive ? 'Executive workspace' : 'Team workspace'}</span><div class="nav-tools">${bell()}${themeBtn()}<button class="btn btn-ghost btn-sm" data-logout>${icon('log-out', { size: 15 })}<span class="hide-sm">Sign out</span></button></div></div>`);
    $('[data-logout]').addEventListener('click', async () => { const loginPath = HX.session.get('role') === 'executive' ? 'executive/login.html' : 'participant/login.html'; try { await HX.api.post('/auth/logout'); } catch (e) { HX.toast(e.message, 'err'); return; } HX.session.clear('participant'); HX.session.clear('executive'); HX.session.clear('role'); location.replace(HX.url(loginPath)); });
    initNotifs();
  }

  /* -------- admin shell -------- */
  function adminShell() {
    const page = HX.page;
    HX.mount($('#hx-side'), html`<div class="side-brand">${brandLink(HX.url('index.html'))}<span class="chip">Admin</span></div><nav aria-label="Admin">${ANAV.map((g) => html`<div class="side-group"><h4>${g[0]}</h4>${g[1].map((n) => html`<a href="${n[0]}" ${page === n[3] ? raw('aria-current="page"') : ''}>${icon(n[2], { size: 16 })}<span>${n[1]}</span></a>`)}</div>`)}</nav>`);
    HX.mount($('#hx-header'), html`<div class="app-top-in"><button class="btn btn-icon btn-ghost side-toggle" aria-label="Open navigation" aria-controls="hx-side" aria-expanded="false" data-side>${icon('menu')}</button><span class="top-edition" id="top-ed"></span><div class="nav-tools">${bell()}${themeBtn()}<button class="btn btn-ghost btn-sm" data-logout>${icon('log-out', { size: 15 })}<span class="hide-sm">Sign out</span></button></div></div>`);
    $('#top-ed').innerHTML = '<span class="brand-k">K</span>Quest ' + HX.esc(HX.brand.year());
    const sideToggle = $('[data-side]');
    const setSide = (open) => {
      document.body.classList.toggle('side-open', open);
      sideToggle.setAttribute('aria-expanded', open);
      sideToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      sideToggle.innerHTML = (open ? icon('x') : icon('menu')).s;
    };
    sideToggle.addEventListener('click', () => setSide(!document.body.classList.contains('side-open')));
    $('#main').addEventListener('click', () => setSide(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setSide(false); });
    $('[data-logout]').addEventListener('click', async () => { try { await HX.api.post('/auth/logout'); } catch (e) { HX.toast(e.message, 'err'); return; } HX.session.clear('admin'); HX.session.clear('role'); location.replace(HX.url('admin/login.html')); });
    initNotifs();
  }

  function authShell() {
    HX.mount($('#hx-header'), html`<div class="container nav-row">${brandLink(HX.url('index.html'))}<div class="nav-tools"><a class="btn btn-ghost btn-sm" href="${HX.url('index.html')}">${icon('arrow-left', { size: 14 })} Back to site</a>${themeBtn()}</div></div>`);
  }

  HX.nav = {
    render() {
      const s = HX.scope; document.body.classList.add('scope-' + s);
      if (s === 'public' || s === 'register') publicShell(); else if (s === 'participant') participantShell(); else if (s === 'admin') adminShell(); else authShell();
      HX.theme.refresh(); HX.setTitle($('h1') ? '' : '');
    }
  };
})(window.HX);
