/* =========================================================================
   mock-backend.js — DEVELOPMENT-ONLY MOCK API  (the ONLY place sample values live)

   • Replaces the real backend while HX.cfg.useMock === true.
   • Data persists in localStorage under "hx.mock.v1" (use the dev banner "Reset" button).
   • Starts with NEUTRAL configuration only: no fake teams, participants, winners,
     statistics, FAQs, timeline items or problem statements. The four official domains
     and the four fixed organiser identities are the only seeded records.
   • Security rules enforced here (OTP, payment/approval states, timer, locking) are
     mirrored from the contract in README.md so the real backend can copy them.
   ========================================================================= */
(function (HX) {
  'use strict';
  const KEY = 'hx.mock.v1', DAY = 864e5, HOUR = 36e5, IST = 5.5 * HOUR;
  const uid = (p) => (p || 'id') + '_' + Math.random().toString(36).slice(2, 10);
  const LINKEDIN_PROFILE_RE = /^https:\/\/(?:www\.)?linkedin\.com\/in\/[A-Za-z0-9_%.-]+\/?$/i;
  const executiveAssignments = (executive) => Array.isArray(executive.clubAssignments) && executive.clubAssignments.length
    ? executive.clubAssignments
    : (executive.clubIds || [executive.clubId]).filter(Boolean).map((clubId) => ({ clubId, designationId: executive.designationId }));
  const pad = (n) => String(n).padStart(2, '0');
  function istIso(offsetDays, hour) {
    const d = new Date(Date.now() + offsetDays * DAY + IST);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + 'T' + pad(hour) + ':00:00+05:30';
  }
  const E = (status, message, fields) => Object.assign(new Error(message), { status, fields });

  /* ------------------------------ seed ------------------------------ */
  function seed() {
    return {
      v: 1,
      currentEditionId: 'ed_1',
      editions: [{
        id: 'ed_1', status: 'published', createdAt: Date.now(),
        cfg: {
          eventName: 'Knowledge Quest', eventShortName: 'KQuest', tagline: '', edition: '', eventLogo: null,
          eventDescription: '',
          eventDate: istIso(45, 9), registrationStatus: 'open', registrationDeadline: istIso(30, 23),
          venue: '', registrationFee: 349, registrationWithFoodFee: 499, registrationWithoutFoodFee: 349, teamSizeMin: 2, teamSizeMax: 4, eventDuration: 24,
          heroHeadline: '', heroDescription: '', heroCTA: 'Register your team', secondaryCTA: 'Explore domains',
          prize: { headline: 'Rewards for the winning teams', items: [{ label: 'First prize', value: '₹20,000 prize pool' }, { label: 'Second prize', value: 'Free registration for our college symposium 2027' }] }, eligibility: [], rules: [], evaluation: [],
          payment: { payee: '', upiId: '', bankDetails: '', instructions: '' },
          contact: { people: [] },
          problemSelectionLocked: false, membershipLocked: false, challengeOpensAt: null,
          results: { published: false, items: [] }
        }
      }],
      domains: [
        { id: 'dm_ai', editionId: 'ed_1', name: 'AI & Machine Learning', slug: 'ai-ml', color: 'blue', icon: 'cpu', order: 1, openInnovation: false, description: 'Build intelligent systems that learn, predict and assist: models, data pipelines and applied machine learning.' },
        { id: 'dm_fin', editionId: 'ed_1', name: 'FinTech', slug: 'fintech', color: 'amber', icon: 'landmark', order: 2, openInnovation: false, description: 'Rethink how money moves, is protected and is understood: payments, lending, risk and financial inclusion.' },
        { id: 'dm_green', editionId: 'ed_1', name: 'Sustainability & GreenTech', slug: 'greentech', color: 'green', icon: 'leaf', order: 3, openInnovation: false, description: 'Technology for a lower-impact future: energy, waste, climate, agriculture and resource efficiency.' },
        { id: 'dm_open', editionId: 'ed_1', name: 'Open Innovation', slug: 'open', color: 'coral', icon: 'lightbulb', order: 4, openInnovation: true, description: 'Bring your own problem. Teams may define and solve a challenge outside the predefined statements.' }
      ],
      problems: [], timeline: [], faqs: [], sponsors: [],
      clubs: [{ id: 'cl_tt', name: 'TechTastic Club' }, { id: 'cl_ieee', name: 'IEEE CIS Student Chapter' }],
      designations: [{ id: 'ds_exec', name: 'Executive Member', priority: 1 }],
      executives: [], committees: [], faculty: [],
      'executive-rows': [
        { id: 'row_hod_faculty', name: 'HOD & Faculty', order: 1 },
        { id: 'row_techtastic', name: 'TechTastic', order: 2 },
        { id: 'row_ieee', name: 'IEEE', order: 3 }
      ],
      organisers: [
        { id: 'og_1', name: 'Knowledge Institute of Technology', short: 'KIOT', role: 'Host institution', description: '', url: '', order: 1 },
        { id: 'og_2', name: 'Department of Information Technology', short: 'IT', role: 'Organising department', description: '', url: '', order: 2 },
        { id: 'og_3', name: 'TechTastic Club', short: 'TT', role: 'Student club', description: '', url: '', order: 3 },
        { id: 'og_4', name: 'IEEE CIS Student Chapter', short: 'CIS', role: 'Student chapter', description: '', url: '', order: 4 }
      ],
      content: {
        footer: { blurb: '' },
        social: { website: '', github: '', linkedin: '', instagram: '', twitter: '', youtube: '' },
        theme: { default: 'system' },
        registration: { requirePaymentBeforeApproval: true, memberIdProofRequired: false },
        home: { prizeNote: '' }
      },
      teams: [], announcements: [], audit: [],
      visitors: [],
      otps: {}, verified: {}, sessions: {}, seq: 0
    };
  }

  let db = load();
  function load() {
    try { const r = localStorage.getItem(KEY); if (r) return JSON.parse(r); } catch (e) { /* ignore */ }
    const s = seed(); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } return s;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('[mock] storage full'); } }
  function reset() { try { localStorage.removeItem(KEY); localStorage.removeItem('hx.session.admin'); localStorage.removeItem('hx.session.participant'); } catch (e) { /* ignore */ } db = load(); }

  /* ------------------------------ helpers ------------------------------ */
  const cur = () => db.editions.find((e) => e.id === db.currentEditionId) || db.editions[0];
  const publicEd = () => { const c = cur(); if (c && c.status !== 'draft') return c; return db.editions.find((e) => e.status !== 'draft') || null; };
  const scoped = (arr, ed) => arr.filter((x) => x.editionId === ed.id);
  const now = () => Date.now();
  const isOpen = (cfg) => cfg.registrationStatus === 'open' && (!cfg.registrationDeadline || now() < Date.parse(cfg.registrationDeadline));
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const teamsOf = (ed) => db.teams.filter((t) => t.editionId === ed.id);
  const domainCapacity = (domain, ed) => {
    const rawLimit = domain.maxTeams;
    const maxTeams =
      rawLimit == null || rawLimit === "" ? null : Number(rawLimit);
    const reservedTeams = teamsOf(ed).filter(
      (team) =>
        team.domainId === domain.id && team.approvalStatus !== "rejected",
    ).length;
    return {
      maxTeams:
        Number.isSafeInteger(maxTeams) && maxTeams > 0 ? maxTeams : null,
      reservedTeams,
      availableTeams:
        Number.isSafeInteger(maxTeams) && maxTeams > 0
          ? Math.max(0, maxTeams - reservedTeams)
          : null,
      isFull:
        Number.isSafeInteger(maxTeams) &&
        maxTeams > 0 &&
        reservedTeams >= maxTeams,
    };
  };
  const checkedMaxTeams = (value) => {
    if (value == null || value === "") return null;
    const maxTeams = Number(value);
    if (!Number.isSafeInteger(maxTeams) || maxTeams < 1)
      throw E(422, "Maximum teams must be a positive whole number.", {
        maxTeams: "Enter a positive whole number or leave the limit blank."
      });
    return maxTeams;
  };
  const allMembers = (ed) => teamsOf(ed).flatMap((t) => t.members.map((m) => Object.assign({ team: t }, m)));
  const fee = (t, ed) => (Number(t.size) || 0) * (t.registrationOption === 'without_food'
    ? (Number(ed.cfg.registrationWithoutFoodFee) || Number(ed.cfg.registrationFee) || 349)
    : (Number(ed.cfg.registrationWithFoodFee) || 499));
  function audit(ctx, action, target, detail) {
    db.audit.unshift({ id: uid('au'), at: now(), actor: ctx && ctx.auth ? ctx.auth.role : 'system', action, target: target || '', detail: detail || '' });
    db.audit = db.audit.slice(0, 500);
  }
  function req(o, keys) {
    const f = {}; keys.forEach((k) => { if (o[k] == null || String(o[k]).trim() === '') f[k] = 'Required'; });
    if (Object.keys(f).length) throw E(422, 'Please complete the required fields.', f);
  }
  function chkFile(file, name, f, required) {
    if (!file) { if (required) f[name] = 'Upload required'; return; }
    if (file.size > HX.cfg.uploads.maxBytes) f[name] = 'File exceeds 5 MB';
    else if (!HX.cfg.uploads.accept.includes(file.type)) f[name] = 'Only PDF, JPG, PNG or WebP files';
  }
  function chkEmail(b, f) { if (!emailRe.test(String(b.email || ''))) f.email = 'Enter a valid email'; }
  function chkPhone(b, f) { if (!/^\+?[0-9]{10,13}$/.test(String(b.phone || '').replace(/[\s-]/g, ''))) f.phone = 'Enter a valid phone number'; }
  function fail(f) { if (Object.keys(f).length) throw E(422, 'Please correct the highlighted fields.', f); }
  function useToken(token, email, purpose) {
    const v = db.verified[token];
    if (!v || v.exp < now() || v.email !== String(email).toLowerCase() || v.purpose !== purpose) throw E(403, 'Email verification expired or missing. Verify your email again.');
    delete db.verified[token];
  }
  function newToken(role, id) { const t = role + '.' + uid('s'); db.sessions[t] = { role, id, exp: now() + 12 * HOUR }; return t; }
  function authOf(token) { const s = token && db.sessions[token]; return s && s.exp > now() ? s : null; }
  function needAdmin(ctx) { if (!ctx.auth || ctx.auth.role !== 'a') throw E(401, 'Admin sign-in required.'); }
  function needPart(ctx) {
    if (!ctx.auth || ctx.auth.role !== 'p') throw E(401, 'Sign in to continue.');
    const ed = cur(); const m = allMembers(ed).find((x) => x.id === ctx.auth.id) || db.teams.flatMap((t) => t.members.map((m2) => Object.assign({ team: t }, m2))).find((x) => x.id === ctx.auth.id);
    if (!m) throw E(401, 'Session expired.');
    return m;
  }
  const chState = (t) => {
    const c = t.challenge; if (!c || !c.startedAt) return 'not_started';
    return now() < c.endsAt ? 'running' : 'ended';
  };
  const publicTeam = (t, ed) => Object.assign({}, t, { fee: fee(t, ed), challengeState: chState(t) });

  /* ------------------------------ notifications ------------------------------ */
  const f = (ms) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(ms);
  function genNotifs(ctx, team) {
    const ed = publicEd(); const out = []; if (!ed) return out; const cfg = ed.cfg; const t = now();
    const add = (id, type, title, body, at, level) => out.push({ id, type, title, body, at, level: level || 'info' });
    if (cfg.registrationStatus === 'open' && cfg.registrationDeadline) {
      const d = Date.parse(cfg.registrationDeadline);
      if (d > t && d - t < 7 * DAY) add('reg-dl', 'deadline', 'Registration closes soon', 'Registration closes ' + f(d) + ' IST.', d - 7 * DAY, 'warn');
      else if (d > t) add('reg-open', 'registration', 'Registration is open', 'Teams can register until ' + f(d) + ' IST.', ed.createdAt);
    }
    scoped(db.problems, ed).filter((p) => p.status === 'published' && p.releaseAt).forEach((p) => {
      const r = Date.parse(p.releaseAt); if (r <= t && t - r < 3 * DAY) add('pr-' + p.id, 'problem', 'Problem statement released', p.title, r);
    });
    scoped(db.timeline, ed).filter((e) => e.published && e.status !== 'cancelled' && e.notify).forEach((e) => {
      const s = Date.parse(e.date + 'T' + (e.startTime || '00:00') + ':00+05:30');
      if (s > t && s - t < 2 * DAY) add('tl-' + e.id, 'timeline', e.activity + ' starts soon', f(s) + ' IST' + (e.venue ? ' · ' + e.venue : ''), s - 2 * DAY);
      if (e.status === 'rescheduled') add('tl-r-' + e.id, 'timeline', e.activity + ' rescheduled', 'New time: ' + f(s) + ' IST', s - 3 * DAY, 'warn');
    });
    scoped(db.announcements, ed).forEach((a) => add(a.id, 'announcement', a.title, a.body, a.at));
    if (team) {
      (team.events || []).forEach((e) => add(e.id, e.type, e.title, e.body, e.at, e.level));
      const c = team.challenge;
      if (c && c.startedAt) {
        const left = c.endsAt - t;
        if (left > 0 && left < 1 * HOUR) add('ch-1h', 'challenge', 'Under one hour remaining', 'The challenge ends at ' + f(c.endsAt) + ' IST.', c.endsAt - HOUR, 'err');
        else if (left > 0 && left < 6 * HOUR) add('ch-6h', 'challenge', 'Six hours remaining', 'The challenge ends at ' + f(c.endsAt) + ' IST.', c.endsAt - 6 * HOUR, 'warn');
        if (left <= 0) add('ch-end', 'challenge', 'Challenge window closed', 'The event window has ended.', c.endsAt, 'info');
      }
    }
    return out.sort((a, b) => b.at - a.at).slice(0, 40);
  }

  /* ------------------------------ GitHub (dev: direct public API) ------------------------------ */
  const ghParse = (u) => { const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(String(u || '').trim()); return m ? { owner: m[1], repo: m[2] } : null; };
  async function ghActivity(url) {
    const p = ghParse(url); if (!p) return { error: 'Not a valid public GitHub repository URL.' };
    const base = 'https://api.github.com/repos/' + p.owner + '/' + p.repo;
    try {
      const meta = await fetch(base);
      if (!meta.ok) return { error: meta.status === 404 ? 'Repository not found or private. Only public repositories are supported.' : 'GitHub API unavailable (' + meta.status + ').' };
      const m = await meta.json();
      const [cr, br, ev] = await Promise.all([fetch(base + '/commits?per_page=30'), fetch(base + '/branches?per_page=30'), fetch(base + '/events?per_page=30')]);
      const commits = cr.ok ? (await cr.json()).map((c) => ({ sha: c.sha, message: (c.commit.message || '').split('\n')[0], author: (c.author && c.author.login) || c.commit.author.name, date: c.commit.author.date, url: c.html_url })) : [];
      const branches = br.ok ? (await br.json()).map((b) => b.name) : [];
      const pushes = ev.ok ? (await ev.json()).filter((e) => e.type === 'PushEvent').map((e) => ({ id: e.id, actor: e.actor.login, branch: (e.payload.ref || '').replace('refs/heads/', ''), commits: (e.payload.commits || []).length, at: e.created_at })) : [];
      let files = [];
      if (commits[0]) { const d = await fetch(base + '/commits/' + commits[0].sha); if (d.ok) { const j = await d.json(); files = (j.files || []).slice(0, 20).map((x) => ({ name: x.filename, status: x.status, additions: x.additions, deletions: x.deletions })); } }
      return { repo: { fullName: m.full_name, url: m.html_url, description: m.description, defaultBranch: m.default_branch, language: m.language, size: m.size, createdAt: m.created_at, pushedAt: m.pushed_at, private: m.private }, commits, branches, pushes, latestFiles: files, fetchedAt: now() };
    } catch (e) { return { error: 'Could not reach GitHub from the browser (development mode). The real backend fetches this server-side.' }; }
  }

  /* ------------------------------ router ------------------------------ */
  const routes = [];
  const R = (m, p, fn) => routes.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

  /* ---- public ---- */
  R('GET', '/public/site', () => {
    const ed = publicEd();
    return {
      serverTime: now(), edition: ed ? { id: ed.id, status: ed.status, cfg: ed.cfg } : null,
      organisers: db.organisers.slice().sort((a, b) => a.order - b.order), sponsors: ed ? scoped(db.sponsors, ed) : [],
      content: db.content,
      counts: ed ? { domains: scoped(db.domains, ed).length, problems: scoped(db.problems, ed).filter((p) => p.status === 'published').length } : {},
      mock: true
    };
  });
  R('POST', '/public/visit', (c) => {
    const visitorId = c.body && c.body.visitorId;
    if (typeof visitorId !== 'string' || !/^[a-f0-9]{64}$/.test(visitorId))
      throw E(422, 'A valid visitor ID is required.');
    if (!Array.isArray(db.visitors)) db.visitors = [];
    const recorded = !db.visitors.includes(visitorId);
    if (recorded) {
      db.visitors.push(visitorId);
      save();
    }
    return { recorded };
  });
  R('GET', '/public/domains', () => {
    const ed = publicEd(); if (!ed) return [];
    const released = (p) => p.status === 'published' && (!p.releaseAt || Date.parse(p.releaseAt) <= now());
    return scoped(db.domains, ed).sort((a, b) => a.order - b.order).map((d) => Object.assign({}, d, domainCapacity(d, ed), { problemCount: scoped(db.problems, ed).filter((p) => p.domainId === d.id && released(p)).length }));
  });
  R('GET', '/public/problems', () => {
    const ed = publicEd(); if (!ed) return [];
    return scoped(db.problems, ed).filter((p) => p.status === 'published' && (!p.releaseAt || Date.parse(p.releaseAt) <= now()))
      .map((p) => Object.assign({}, p, { selectedBy: db.teams.filter((t) => t.problemId === p.id).length > 0 ? 'selected' : 'available', locked: !!ed.cfg.problemSelectionLocked }));
  });
  R('GET', '/public/timeline', () => { const ed = publicEd(); if (!ed) return []; return scoped(db.timeline, ed).filter((e) => e.published).sort((a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || ''))); });
  R('GET', '/public/faqs', () => db.faqs.filter((q) => q.published !== false).sort((a, b) => (a.order || 0) - (b.order || 0)));
  R('GET', '/public/team', () => {
    const executives = db.executives.filter((x) => x.status === 'approved' && x.visible !== false).map((x) => {
      const clubAssignments = executiveAssignments(x).map((assignment) => ({
        clubId: assignment.clubId,
        club: (db.clubs.find((club) => club.id === assignment.clubId) || {}).name || '',
        designationId: assignment.designationId,
        designation: (db.designations.find((designation) => designation.id === assignment.designationId) || {}).name || 'Executive'
      }));
      return Object.assign({}, x, {
        email: undefined,
        clubs: clubAssignments.map((assignment) => assignment.club).filter(Boolean),
        club: clubAssignments.map((assignment) => assignment.club).filter(Boolean).join(', '),
        clubAssignments,
        designation: (clubAssignments[0] || {}).designation || 'Executive',
        priority: (db.designations.find((d) => d.id === ((clubAssignments[0] || {}).designationId)) || {}).priority || 99
      });
    });
    const faculty = db.faculty.filter((x) => x.visible !== false).sort((a, b) => (a.order || 0) - (b.order || 0)).map((x) => Object.assign({}, x, { club: x.club || '', designation: x.designation || 'Faculty' }));
    const rows = db['executive-rows'].slice().sort((a, b) => a.order - b.order).map((row) => {
      const members = executives.filter((x) => x.rowId === row.id).sort((a, b) => a.order - b.order);
      if (row.id === 'row_hod_faculty') members.unshift(...faculty);
      return Object.assign({}, row, { members });
    }).filter((row) => row.members.length);
    return { executives, faculty, rows };
  });
  R('GET', '/public/options', () => {
    const ed = publicEd();
    return {
      clubs: db.clubs,
      designations: db.designations.slice().sort((a, b) => (a.priority || 99) - (b.priority || 99)),
      domains: ed ? scoped(db.domains, ed).map((domain) => Object.assign({}, domain, domainCapacity(domain, ed))) : []
    };
  });
  R('GET', '/public/teams/lookup', (c) => {
    const ed = publicEd(); const id = String(c.q.teamId || '').trim().toUpperCase();
    const t = id && teamsOf(ed).find((x) => x.teamId && x.teamId.toUpperCase() === id);
    if (!t) return { valid: false, reason: 'No team found with this Team ID.' };
    if (t.approvalStatus !== 'approved') return { valid: false, reason: 'This team has not been approved yet.' };
    const left = t.size - t.members.length;
    if (left <= 0) return { valid: false, reason: 'This team is already full.' };
    if (t.membershipLocked || ed.cfg.membershipLocked) return { valid: false, reason: 'Team membership is locked.' };
    return { valid: true, teamName: t.name, slotsLeft: left };
  });
  R('GET', '/notifications', (c) => {
    let team = null; if (c.auth && c.auth.role === 'p') { try { team = needPart(c).team; } catch (e) { /* ignore */ } }
    return genNotifs(c, team);
  });

  /* ---- OTP ---- */
  R('POST', '/otp/send', (c) => {
    const f2 = {}; chkEmail(c.body, f2); fail(f2);
    const email = c.body.email.toLowerCase(); const code = String(Math.floor(100000 + Math.random() * 900000));
    db.otps[email + '|' + c.body.purpose] = { code, exp: now() + 10 * 60 * 1000, tries: 0 }; save();
    return { sent: true, resendAfter: HX.cfg.otp.resendSeconds, devOtp: code /* NEVER returned by the real backend */ };
  });
  R('POST', '/otp/verify', (c) => {
    const email = String(c.body.email || '').toLowerCase(); const k = email + '|' + c.body.purpose; const o = db.otps[k];
    if (!o || o.exp < now()) throw E(400, 'Code expired. Request a new one.');
    if (++o.tries > 5) { delete db.otps[k]; save(); throw E(429, 'Too many attempts. Request a new code.'); }
    if (String(c.body.code).trim() !== o.code) { save(); throw E(400, 'Incorrect code.'); }
    delete db.otps[k]; const token = uid('vt'); db.verified[token] = { email, purpose: c.body.purpose, exp: now() + 30 * 60 * 1000 }; save();
    return { verified: true, verificationToken: token };
  });

  /* ---- registration ---- */
  const person = (b, extra) => Object.assign({ id: uid('pt'), name: b.name.trim(), email: b.email.toLowerCase(), phone: b.phone, college: b.college, department: b.department, year: b.year, section: b.section, idProof: b.idProof || null, joinedAt: now() }, extra);
  const emailUsed = (email) => {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    return db.teams.some((team) =>
      (team.members || []).some((member) => String(member.email || '').toLowerCase() === normalizedEmail) ||
      (team.roster || []).some((member) => String(member.email || '').toLowerCase() === normalizedEmail)
    ) || db.executives.some((executive) => String(executive.email || '').toLowerCase() === normalizedEmail);
  };
  /* ONE EMAIL = ONE REGISTRATION across the platform */
  R('POST', '/register/leader', (c) => {
    const ed = publicEd(); const b = c.body; if (!ed || !isOpen(ed.cfg)) throw E(403, 'Registration is closed.');
    req(b, ['teamName', 'teamSize', 'domainId', 'name', 'email', 'phone', 'college', 'department', 'year', 'section']);
    const fl = {}; chkEmail(b, fl); chkPhone(b, fl);
    const size = Number(b.teamSize); if (size < ed.cfg.teamSizeMin || size > ed.cfg.teamSizeMax) fl.teamSize = 'Team size must be ' + ed.cfg.teamSizeMin + '–' + ed.cfg.teamSizeMax;
    const domain = scoped(db.domains, ed).find((d) => d.id === b.domainId);
    if (!domain) fl.domainId = 'Select a valid domain';
    const roster = (b.members || []);
    if (roster.length !== size - 1) fl.members = 'Provide details for ' + (size - 1) + ' member(s)';
    const registrationOption = b.registrationOption === 'without_food'
      ? 'without_food'
      : b.registrationOption === 'with_food'
        ? 'with_food'
        : null;
    const total = size * (registrationOption === 'without_food'
      ? (Number(ed.cfg.registrationWithoutFoodFee) || Number(ed.cfg.registrationFee) || 349)
      : registrationOption === 'with_food'
        ? (Number(ed.cfg.registrationWithFoodFee) || 499)
        : (Number(ed.cfg.registrationFee) || 0));
    if (total > 0) { req(b.payment || {}, ['payerName', 'reference', 'amount', 'date']); if (Number((b.payment || {}).amount) !== total) fl.amount = 'Amount must equal the calculated fee'; }
    fail(fl);
    if (domainCapacity(domain, ed).isFull)
      throw E(409, 'This domain has reached its team capacity. Choose another domain.', {
        domainId: 'This domain is full. Choose another domain.'
      });
    useToken(b.verificationToken, b.email, 'register');
    const emails = [b.email.toLowerCase()].concat(roster.map((m) => String(m.email || '').toLowerCase()));
    if (new Set(emails).size !== emails.length) throw E(409, 'Each team member needs a unique email — one email can belong to one team only.');
    roster.forEach((m, k) => { if (!emailRe.test(String(m.email || ''))) fl['m' + k + '_email'] = 'Enter a valid email'; if (!String(m.name || '').trim()) fl['m' + k + '_name'] = 'Required'; });
    if (Object.keys(fl).length) throw E(422, 'Please correct the highlighted member fields.', fl);
    const taken = emails.find(emailUsed);
    if (taken) throw E(409, 'One or more emails in this application are already in use.');
    const statusToken = uid('st');
    const t = { id: uid('tm'), editionId: ed.id, ref: 'APP-' + Math.random().toString(36).slice(2, 8).toUpperCase(), teamId: null, name: b.teamName.trim(), size, registrationOption: registrationOption || 'with_food', domainId: b.domainId, createdAt: now(),
      statusToken, paymentStatus: total > 0 ? 'pending' : 'not_required', approvalStatus: 'pending', payment: total > 0 ? b.payment : null, correction: null, rejectionReason: null,
      members: [], roster: roster.map((m) => ({ name: m.name, email: m.email.toLowerCase(), phone: m.phone })), events: [], history: [], mentorExecId: null, problemId: null, customProblem: null, repoUrl: null, challenge: null, submission: null, membershipLocked: false };
    t.members.push(person(b, { role: 'leader' })); t.history.push({ at: now(), text: 'Application submitted with full roster' });
    db.teams.push(t); save(); return { ref: t.ref, teamName: t.name, fee: total, paymentStatus: t.paymentStatus, approvalStatus: t.approvalStatus, statusToken };
  });
  R('POST', '/register/executive', (c) => {
    const b = c.body; req(b, ['name', 'email', 'year', 'section']);
    const fl = {}; chkEmail(b, fl);
    const clubAssignments = Array.isArray(b.clubAssignments)
      ? b.clubAssignments
      : (b.clubIds || [b.clubId]).map((clubId) => ({ clubId, designationId: b.designationId }));
    if (!clubAssignments.length) fl.clubAssignments = 'Choose one or more clubs.';
    const clubIds = clubAssignments.map((assignment) => assignment.clubId);
    if (new Set(clubIds).size !== clubIds.length) fl.clubAssignments = 'Assign each club only once.';
    clubAssignments.forEach((assignment) => {
      if (!db.clubs.some((club) => club.id === assignment.clubId))
        fl.clubAssignments = 'Select a valid club.';
      if (!db.designations.some((designation) => designation.id === assignment.designationId))
        fl.clubAssignments = 'Choose a designation for each club.';
    });
    if (b.linkedinUrl && !LINKEDIN_PROFILE_RE.test(String(b.linkedinUrl).trim())) fl.linkedinUrl = 'Enter a valid LinkedIn profile URL.';
    fail(fl); useToken(b.verificationToken, b.email, 'register');
    if (emailUsed(b.email)) throw E(409, 'This email is already registered or has an application on this platform.');
    const statusToken = uid('st');
    const x = { id: uid('ex'), name: b.name.trim().toUpperCase(), email: b.email.toLowerCase(), statusToken, linkedinUrl: String(b.linkedinUrl || '').trim().replace(/\/$/, ''), clubId: clubAssignments[0].clubId, clubIds, clubAssignments, designationId: clubAssignments[0].designationId, year: b.year, section: b.section, status: 'pending', visible: true, order: db.executives.length + 1, isMentor: false, createdAt: now() };
    db.executives.push(x); save(); return { status: 'pending', name: x.name, statusToken };
  });
  R('POST', '/auth/registration-status', (c) => {
    const token = String(c.body.statusToken || '');
    const team = db.teams.find((item) => item.statusToken === token);
    if (team)
      return {
        registered: true,
        role: 'participant',
        status: team.approvalStatus,
        paymentStatus: team.paymentStatus
      };
    const executive = db.executives.find((item) => item.statusToken === token);
    if (executive)
      return { registered: true, role: 'executive', status: executive.status };
    return { registered: false, checkable: false };
  });

  /* ---- auth ---- */
  R('POST', '/auth/participant/otp', (c) => {
    const email = String(c.body.email || '').toLowerCase();
    const known = db.teams.some((t) => t.members.some((m) => m.email === email) || (t.roster || []).some((r) => String(r.email).toLowerCase() === email));
    if (!known) throw E(404, 'No registration found for this email.');
    const code = String(Math.floor(100000 + Math.random() * 900000)); db.otps[email + '|login'] = { code, exp: now() + 600000, tries: 0 }; save();
    return { sent: true, devOtp: code };
  });
  R('POST', '/auth/participant/login', (c) => {
    const email = String(c.body.email || '').toLowerCase(); const o = db.otps[email + '|login'];
    if (!o || o.exp < now() || String(c.body.code).trim() !== o.code) throw E(400, 'Incorrect or expired code.');
    delete db.otps[email + '|login'];
    /* roster members join automatically once their team is approved */
    let t = db.teams.find((x) => x.members.some((m) => m.email === email));
    let m;
    if (t) m = t.members.find((x) => x.email === email);
    else {
      t = db.teams.find((x) => (x.roster || []).some((r) => String(r.email).toLowerCase() === email));
      if (!t) throw E(404, 'No registration found for this email.');
      if (t.approvalStatus !== 'approved') throw E(403, 'Your team has not been approved yet. Sign in once the organisers approve your team.');
      const r = t.roster.find((x) => x.email.toLowerCase() === email);
      m = { id: uid('pt'), name: r.name, email: r.email, phone: r.phone, college: '', department: '', year: '', section: '', idProof: null, joinedAt: now(), role: 'member' };
      t.members.push(m); t.history.push({ at: now(), text: r.name + ' activated from the roster' });
    }
    const token = newToken('p', m.id); save(); return { token, name: m.name, teamApproved: t.approvalStatus === 'approved' };
  });
  R('POST', '/auth/admin/login', (c) => {
    throw E(503, 'Admin sign-in requires the configured server backend.');
  });
  R('POST', '/auth/logout', (c) => { if (c.token) delete db.sessions[c.token]; save(); return {}; });

  /* ---- participant ---- */
  const mentorOf = (t) => {
    const executive = t.mentorExecId && db.executives.find((item) => item.id === t.mentorExecId);
    if (!executive) return null;
    const clubAssignments = executiveAssignments(executive).map((assignment) => ({
      ...assignment,
      club: (db.clubs.find((club) => club.id === assignment.clubId) || {}).name || '',
      designation: (db.designations.find((designation) => designation.id === assignment.designationId) || {}).name || ''
    }));
    return {
      name: executive.name,
      email: executive.email,
      club: clubAssignments.map((assignment) => assignment.club).filter(Boolean).join(', '),
      designation: (clubAssignments[0] || {}).designation || '',
      clubAssignments
    };
  };
  R('GET', '/participant/me', (c) => {
    const m = needPart(c); const t = m.team; const ed = db.editions.find((e) => e.id === t.editionId);
    return { serverTime: now(), participant: { id: m.id, name: m.name, email: m.email, role: m.role }, team: publicTeam(t, ed), mentor: mentorOf(t), domain: db.domains.find((d) => d.id === t.domainId) || null,
      problem: db.problems.find((p) => p.id === t.problemId) || null, edition: { id: ed.id, cfg: ed.cfg },
      problems: scoped(db.problems, ed).filter((p) => p.status === 'published' && (!p.releaseAt || Date.parse(p.releaseAt) <= now())),
      announcements: scoped(db.announcements, ed).sort((a, b) => b.at - a.at).slice(0, 5), deadlines: scoped(db.timeline, ed).filter((e) => e.published && e.status !== 'cancelled').slice(0, 6) };
  });
  R('PUT', '/participant/problem', (c) => {
    const m = needPart(c), t = m.team, ed = cur(); if (m.role !== 'leader') throw E(403, 'Only the team leader can select the problem.');
    if (t.approvalStatus !== 'approved') throw E(403, 'Team is not approved.'); if (ed.cfg.problemSelectionLocked) throw E(403, 'Problem selection is locked.');
    if (t.challenge && t.challenge.startedAt) throw E(403, 'Problem cannot change after the challenge has started.');
    if (c.body.problemId) { const p = db.problems.find((x) => x.id === c.body.problemId && x.status === 'published'); if (!p) throw E(404, 'Problem not available.'); t.problemId = p.id; t.customProblem = null; }
    else { const dm = db.domains.find((d) => d.id === t.domainId); if (!dm || !dm.openInnovation) throw E(403, 'Custom problems are only allowed in Open Innovation.'); req(c.body, ['customTitle', 'customDescription']); t.problemId = null; t.customProblem = { title: c.body.customTitle, description: c.body.customDescription }; }
    t.history.push({ at: now(), text: 'Problem selected' }); save(); return { ok: true };
  });
  R('POST', '/participant/challenge/start', (c) => {
    const m = needPart(c), t = m.team, ed = cur();
    if (m.role !== 'leader') throw E(403, 'Only the team leader can start the hackathon.');
    if (t.approvalStatus !== 'approved') throw E(403, 'Team is not approved.');
    if (t.challenge && t.challenge.startedAt) throw E(409, 'Challenge already started.');
    if (ed.cfg.challengeOpensAt && now() < Date.parse(ed.cfg.challengeOpensAt)) throw E(403, 'The challenge window has not opened yet.');
    const s = now(); t.challenge = { startedAt: s, endsAt: s + (Number(ed.cfg.eventDuration) || 24) * HOUR, startedBy: m.id, extensions: [] };
    t.history.push({ at: s, text: 'Challenge started by ' + m.name }); save(); return { startedAt: s, endsAt: t.challenge.endsAt, serverTime: s };
  });
  R('PUT', '/participant/repo', (c) => {
    const m = needPart(c); if (m.role !== 'leader') throw E(403, 'Only the team leader can connect the repository.');
    if (!ghParse(c.body.url)) throw E(422, 'Enter a public GitHub repository URL like https://github.com/owner/repo', { url: 'Invalid repository URL' });
    m.team.repoUrl = c.body.url.trim().replace(/\/$/, ''); m.team.history.push({ at: now(), text: 'Repository connected' }); save(); return { repoUrl: m.team.repoUrl };
  });
  R('GET', '/participant/github', async (c) => { const m = needPart(c); if (!m.team.repoUrl) return { connected: false }; return Object.assign({ connected: true, url: m.team.repoUrl }, await ghActivity(m.team.repoUrl)); });
  /* ---- admin ---- */
  R('GET', '/admin/stats', (c) => {
    needAdmin(c); const ed = cur(); const T = teamsOf(ed);
    return { edition: { id: ed.id, name: ed.cfg.eventName, status: ed.status, edition: ed.cfg.edition }, applications: T.length, pendingPayment: T.filter((t) => t.paymentStatus === 'pending').length, pendingApproval: T.filter((t) => t.approvalStatus === 'pending').length, approved: T.filter((t) => t.approvalStatus === 'approved').length,
      participants: T.reduce((n, t) => n + t.members.length, 0), activeChallenges: T.filter((t) => chState(t) === 'running').length, pendingExecutives: db.executives.filter((x) => x.status === 'pending').length, visitors: (db.visitors || []).length };
  });
  R('GET', '/admin/audit', (c) => { needAdmin(c); return db.audit.slice(0, 200); });

  R('GET', '/admin/editions', (c) => { needAdmin(c); return { current: db.currentEditionId, items: db.editions }; });
  R('POST', '/admin/editions', (c) => {
    needAdmin(c); const base = c.body.copyFrom && db.editions.find((e) => e.id === c.body.copyFrom); const src = base ? JSON.parse(JSON.stringify(base.cfg)) : JSON.parse(JSON.stringify(seed().editions[0].cfg));
    src.eventName = c.body.eventName || ''; src.edition = c.body.edition || ''; src.results = { published: false, items: [] }; src.registrationStatus = 'upcoming';
    const ed = { id: uid('ed'), status: 'draft', createdAt: now(), cfg: src }; db.editions.push(ed);
    if (base) { ['domains'].forEach((k) => db[k].filter((x) => x.editionId === base.id).forEach((x) => db[k].push(Object.assign({}, x, { id: uid('dm'), editionId: ed.id })))); }
    audit(c, 'edition.create', ed.id, src.eventName); save(); return ed;
  });
  R('PUT', '/admin/editions/:id', (c) => { needAdmin(c); const ed = db.editions.find((e) => e.id === c.params.id); if (!ed) throw E(404, 'Not found'); ed.cfg = Object.assign(ed.cfg, c.body.cfg || {}); audit(c, 'edition.update', ed.id, ''); save(); return ed; });
  R('POST', '/admin/editions/:id/:action', (c) => {
    needAdmin(c); const ed = db.editions.find((e) => e.id === c.params.id); if (!ed) throw E(404, 'Not found'); const a = c.params.action;
    if (a === 'publish') ed.status = 'published'; else if (a === 'complete') { ed.status = 'completed'; ed.cfg.registrationStatus = 'closed'; } else if (a === 'unpublish') ed.status = 'draft'; else if (a === 'activate') db.currentEditionId = ed.id; else throw E(400, 'Unknown action');
    audit(c, 'edition.' + a, ed.id, ''); save(); return ed;
  });

  /* registrations & teams */
  R('GET', '/admin/teams', (c) => { needAdmin(c); const ed = cur(); return teamsOf(ed).map((t) => Object.assign(publicTeam(t, ed), { domainName: (db.domains.find((d) => d.id === t.domainId) || {}).name, mentor: mentorOf(t) })).sort((a, b) => b.createdAt - a.createdAt); });
  const teamBy = (c) => { needAdmin(c); const t = db.teams.find((x) => x.id === c.params.id); if (!t) throw E(404, 'Team not found'); return t; };
  R('DELETE', '/admin/teams/:id', (c) => {
    needAdmin(c);
    const t = db.teams.find((x) => x.id === c.params.id); if (!t) throw E(404, 'Team not found');
    const emails = new Set((t.members || []).map((m) => String(m.email || '').toLowerCase()));
    const memberIds = new Set((t.members || []).map((m) => m.id));
    db.teams = db.teams.filter((x) => x.id !== t.id);
    Object.keys(db.sessions).forEach((token) => { if (memberIds.has(db.sessions[token].id)) delete db.sessions[token]; });
    Object.keys(db.otps).forEach((key) => { if (Array.from(emails).some((email) => key.startsWith(email + '|'))) delete db.otps[key]; });
    Object.keys(db.verified).forEach((token) => { if (emails.has(db.verified[token].email)) delete db.verified[token]; });
    db.audit = db.audit.filter((entry) => entry.target !== t.ref && entry.target !== t.id);
    audit(c, 'team.delete', t.id, ''); save(); return { deleted: true };
  });
  const push = (t, type, title, body, level) => t.events.push({ id: uid('ev'), type, title, body, at: now(), level: level || 'info' });
  R('POST', '/admin/teams/:id/payment', (c) => {
    const t = teamBy(c); const s = c.body.status; if (!['verified', 'rejected', 'pending'].includes(s)) throw E(400, 'Invalid status');
    if (s === 'rejected' && !c.body.note) throw E(422, 'A reason is required when rejecting a payment.');
    t.paymentStatus = s; t.paymentNote = c.body.note || ''; t.history.push({ at: now(), text: 'Payment ' + s + (c.body.note ? ': ' + c.body.note : '') });
    push(t, 'payment', 'Payment ' + s, c.body.note || (s === 'verified' ? 'Your payment has been verified.' : ''), s === 'rejected' ? 'err' : 'info'); audit(c, 'payment.' + s, t.ref, t.name); save(); return t;
  });
  R('POST', '/admin/teams/:id/approval', (c) => {
    const t = teamBy(c); const ed = cur(); const s = c.body.status;
    if (!['approved', 'rejected', 'correction', 'pending'].includes(s)) throw E(400, 'Invalid status');
    if ((s === 'rejected' || s === 'correction') && !c.body.reason) throw E(422, 'A reason is required.');
    if (t.approvalStatus === 'rejected' && s !== 'rejected') {
      const domain = db.domains.find((item) => item.id === t.domainId && item.editionId === ed.id);
      if (!domain || domainCapacity(domain, ed).isFull)
        throw E(409, 'This domain has reached its team capacity. The application cannot be reopened.');
    }
    if (s === 'approved') {
      if (db.content.registration.requirePaymentBeforeApproval && !['verified', 'not_required'].includes(t.paymentStatus)) throw E(409, 'Verify the payment before approving this team (policy: requirePaymentBeforeApproval).');
      push(t, 'approval', 'Team approved', 'Your team is approved. Sign in to open the workspace.');
    } else if (s === 'rejected') { t.rejectionReason = c.body.reason; push(t, 'approval', 'Application rejected', c.body.reason, 'err'); }
    else if (s === 'correction') { t.correction = c.body.reason; push(t, 'correction', 'Correction requested', c.body.reason, 'warn'); }
    t.approvalStatus = s; t.history.push({ at: now(), text: 'Approval: ' + s + (c.body.reason ? ' — ' + c.body.reason : '') }); audit(c, 'approval.' + s, t.ref, t.name + (c.body.reason ? ': ' + c.body.reason : '')); save(); return publicTeam(t, ed);
  });
  R('POST', '/admin/teams/:id/lock', (c) => { const t = teamBy(c); t.membershipLocked = !!c.body.locked; t.history.push({ at: now(), text: 'Membership ' + (t.membershipLocked ? 'locked' : 'unlocked') }); audit(c, 'team.lock', t.ref, String(t.membershipLocked)); save(); return t; });
  R('POST', '/admin/teams/:id/leader', (c) => {
    const t = teamBy(c); const m = t.members.find((x) => x.id === c.body.memberId); if (!m) throw E(404, 'Member not found');
    t.members.forEach((x) => { x.role = x.id === m.id ? 'leader' : 'member'; }); t.history.push({ at: now(), text: 'Leadership transferred to ' + m.name }); audit(c, 'team.leader', t.ref, m.name); save(); return t;
  });
  R('POST', '/admin/teams/:id/remove-member', (c) => {
    const t = teamBy(c); const m = t.members.find((x) => x.id === c.body.memberId); if (!m || m.role === 'leader') throw E(400, 'Cannot remove this member.');
    t.members = t.members.filter((x) => x.id !== m.id); t.history.push({ at: now(), text: m.name + ' removed' }); audit(c, 'team.remove', t.ref, m.name); save(); return t;
  });
  R('POST', '/admin/teams/:id/mentor', (c) => {
    const t = teamBy(c); if (c.body.execId) { const x = db.executives.find((e) => e.id === c.body.execId && e.status === 'approved' && e.isMentor); if (!x) throw E(404, 'Mentor must be an approved executive marked as mentor.'); }
    t.mentorExecId = c.body.execId || null; t.history.push({ at: now(), text: t.mentorExecId ? 'Mentor assigned' : 'Mentor removed' }); audit(c, 'team.mentor', t.ref, t.mentorExecId || 'removed'); save(); return t;
  });
  R('POST', '/admin/teams/:id/challenge', (c) => {
    const t = teamBy(c); const { action, minutes, reason } = c.body; if (!reason) throw E(422, 'A reason is required and is recorded in the audit log.');
    if (!t.challenge || !t.challenge.startedAt) throw E(409, 'Challenge has not started.'); const mins = Number(minutes); if (!(mins > 0)) throw E(422, 'Enter minutes greater than zero.');
    if (action === 'extend') t.challenge.endsAt += mins * 60000; else if (action === 'reopen') t.challenge.endsAt = now() + mins * 60000; else throw E(400, 'Invalid action');
    t.challenge.extensions.push({ at: now(), action, minutes: mins, reason }); t.history.push({ at: now(), text: 'Challenge ' + action + ' ' + mins + ' min — ' + reason });
    push(t, 'challenge', 'Challenge time ' + (action === 'extend' ? 'extended' : 'reopened'), reason, 'warn'); audit(c, 'challenge.' + action, t.ref, mins + ' min: ' + reason); save(); return publicTeam(t, cur());
  });
  R('POST', '/admin/announcements', (c) => { needAdmin(c); req(c.body, ['title', 'body']); const a = { id: uid('an'), editionId: cur().id, title: c.body.title, body: c.body.body, at: now() }; db.announcements.push(a); audit(c, 'announcement', a.id, a.title); save(); return a; });

  /* executives */
  R('GET', '/admin/executives', (c) => { needAdmin(c); return db.executives.slice().sort((a, b) => a.order - b.order); });
  R('PUT', '/admin/executives/:id/placement', (c) => {
    needAdmin(c);
    const executive = db.executives.find((x) => x.id === c.params.id); if (!executive) throw E(404, 'Executive application not found.');
    const rowId = String(c.body.rowId || ''), place = Number(c.body.place);
    if (!db['executive-rows'].some((row) => row.id === rowId)) throw E(404, 'Display row not found.');
    if (!Number.isInteger(place) || place < 1) throw E(422, 'Choose a positive whole-number place.');
    const sourceRowId = executive.rowId;
    const source = db.executives.filter((x) => x.rowId === sourceRowId && x.id !== executive.id);
    const destination = sourceRowId === rowId ? source : db.executives.filter((x) => x.rowId === rowId);
    if (place > destination.length + 1) throw E(422, 'Choose a place from 1 to ' + (destination.length + 1) + '.');
    destination.splice(place - 1, 0, executive);
    if (sourceRowId && sourceRowId !== rowId) source.forEach((x, i) => { x.order = i + 1; });
    destination.forEach((x, i) => { x.rowId = rowId; x.order = i + 1; });
    audit(c, 'executive.placement', executive.id, rowId + ':' + place); save(); return executive;
  });
  R('PUT', '/admin/executives/:id', (c) => {
    needAdmin(c); const x = db.executives.find((e) => e.id === c.params.id); if (!x) throw E(404, 'Not found');
    const b = c.body; if (b.name) b.name = b.name.toUpperCase();
    if (b.status === 'approved' && !x.rowId) throw E(409, 'Assign this executive a public display row and place before approving.');
    if ('linkedinUrl' in b) {
      const linkedinUrl = String(b.linkedinUrl || '').trim();
      if (linkedinUrl && !LINKEDIN_PROFILE_RE.test(linkedinUrl)) throw E(422, 'Enter a valid LinkedIn profile URL.');
      b.linkedinUrl = linkedinUrl.replace(/\/$/, '');
    }
    Object.assign(x, b); if (b.status) audit(c, 'executive.' + b.status, x.id, x.name); save(); return x;
  });
  R('DELETE', '/admin/executives/:id', (c) => {
    needAdmin(c);
    const executive = db.executives.find((e) => e.id === c.params.id); if (!executive) throw E(404, 'Executive application not found.');
    const email = String(executive.email || '').toLowerCase();
    db.executives = db.executives.filter((e) => e.id !== executive.id);
    db.committees.forEach((m) => { m.members = (m.members || []).filter((y) => y.execId !== executive.id); });
    db.teams.forEach((t) => { if (t.mentorExecId === executive.id) delete t.mentorExecId; });
    Object.keys(db.sessions).forEach((token) => { if (db.sessions[token].id === executive.id) delete db.sessions[token]; });
    Object.keys(db.otps).forEach((key) => { if (key.startsWith(email + '|')) delete db.otps[key]; });
    Object.keys(db.verified).forEach((token) => { if (db.verified[token].email === email) delete db.verified[token]; });
    db.audit = db.audit.filter((entry) => entry.target !== executive.id);
    audit(c, 'executive.delete', executive.id, ''); save(); return { deleted: true };
  });

  /* github review */
  R('GET', '/admin/github/:id', async (c) => { const t = teamBy(c); if (!t.repoUrl) return { connected: false, reports: t.reports || [] }; return Object.assign({ connected: true, url: t.repoUrl, reports: t.reports || [] }, await ghActivity(t.repoUrl)); });
  R('POST', '/admin/github/:id/analysis', async (c) => {
    const t = teamBy(c); const a = await ghActivity(t.repoUrl || '');
    const facts = a.error ? [] : ['Public repository ' + a.repo.fullName + ' (default branch ' + a.repo.defaultBranch + ').', a.commits.length + ' recent commit(s) fetched (latest 30 max).', 'Authors seen: ' + ([...new Set(a.commits.map((x) => x.author))].join(', ') || 'none') + '.', 'Branches: ' + (a.branches.join(', ') || 'none') + '.'];
    const r = { id: uid('rp'), at: now(), status: 'mock-no-ai', coverage: { filesInspected: 0, filesTotal: a.repo ? null : null, batches: 0 }, observed: facts, inferred: [],
      limitations: ['GroqCloud analysis is performed by the backend using GROQ_API_KEY from its environment. This development mock only lists observable repository facts.', 'No file contents were analysed.', 'Analysis supports manual evaluation; it does not rank or select winners.'] };
    t.reports = [r].concat(t.reports || []); audit(c, 'github.analysis', t.ref, 'mock'); save(); return r;
  });

  /* content / settings */
  R('GET', '/admin/content', (c) => { needAdmin(c); return db.content; });
  R('PUT', '/admin/content', (c) => { needAdmin(c); db.content = Object.assign(db.content, c.body); audit(c, 'content.update', '', Object.keys(c.body).join(',')); save(); return db.content; });

  /* generic CRUD collections */
  const GEN = { domains: 1, problems: 1, timeline: 1, sponsors: 1, faqs: 0, clubs: 0, designations: 0, committees: 1, organisers: 0, faculty: 0, 'executive-rows': 0 };
  R('GET', '/admin/:res', (c) => {
    needAdmin(c); const r = c.params.res; if (!(r in GEN)) throw E(404, 'Unknown resource');
    let items = GEN[r] ? scoped(db[r], cur()) : db[r].slice();
    if (r === 'problems') items = items.map((p) => Object.assign({}, p, { domainName: (db.domains.find((d) => d.id === p.domainId) || {}).name }));
    if (r === 'domains') items = items.map((d) => Object.assign({}, d, domainCapacity(d, cur()), { problemCount: scoped(db.problems, cur()).filter((p) => p.domainId === d.id).length }));
    return items.sort((a, b) => (a.order || 0) - (b.order || 0));
  });
  R('POST', '/admin/:res', (c) => {
    needAdmin(c); const r = c.params.res; if (!(r in GEN)) throw E(404, 'Unknown resource');
    const o = Object.assign({ id: uid(r.slice(0, 2)) }, c.body); if (GEN[r]) o.editionId = cur().id; if (o.order == null) o.order = db[r].length + 1;
    if (r === 'domains') {
      o.maxTeams = checkedMaxTeams(c.body.maxTeams);
      delete o.reservedTeams;
      delete o.reservationsInitialized;
      delete o.isFull;
      delete o.availableTeams;
    }
    if (r === 'executive-rows' && (!String(o.name || '').trim() || !Number.isInteger(Number(o.order)) || Number(o.order) < 1)) throw E(422, 'Enter a display row name and a positive row order.');
    if (r === 'problems' && !o.status) o.status = 'draft'; if (r === 'committees' && !o.members) o.members = [];
    db[r].push(o); audit(c, r + '.create', o.id, o.name || o.title || o.activity || o.q || ''); save(); return o;
  });
  R('PUT', '/admin/executive-rows/:id/position', (c) => {
    needAdmin(c);
    const rows = db['executive-rows'].slice().sort((a, b) => a.order - b.order);
    const index = rows.findIndex((row) => row.id === c.params.id), position = Number(c.body.position);
    if (index < 0) throw E(404, 'Display row not found.');
    if (!Number.isInteger(position) || position < 1 || position > rows.length) throw E(422, 'Choose a valid display row position.');
    const [row] = rows.splice(index, 1); rows.splice(position - 1, 0, row);
    rows.forEach((item, i) => { item.order = i + 1; });
    audit(c, 'executive-row.position', row.id, String(position)); save(); return { id: row.id, order: position };
  });
  R('PUT', '/admin/:res/:id', (c) => {
    needAdmin(c); const r = c.params.res; if (!(r in GEN)) throw E(404, 'Unknown resource'); const o = db[r].find((x) => x.id === c.params.id); if (!o) throw E(404, 'Not found');
    if (r === 'domains' && Object.prototype.hasOwnProperty.call(c.body, 'maxTeams')) {
      const maxTeams = checkedMaxTeams(c.body.maxTeams);
      if (maxTeams !== null && domainCapacity(o, cur()).reservedTeams > maxTeams)
        throw E(409, 'The maximum cannot be lower than the number of registered teams.', {
          maxTeams: 'Increase the limit or wait until more teams are rejected.'
        });
      c.body.maxTeams = maxTeams;
      delete c.body.reservedTeams;
      delete c.body.reservationsInitialized;
      delete c.body.isFull;
      delete c.body.availableTeams;
    }
    if (r === 'executive-rows' && (!String(c.body.name || '').trim() || !Number.isInteger(Number(c.body.order)) || Number(c.body.order) < 1)) throw E(422, 'Enter a display row name and a positive row order.');
    Object.assign(o, c.body); audit(c, r + '.update', o.id, o.name || o.title || o.activity || o.q || ''); save(); return o;
  });
  R('DELETE', '/admin/:res/:id', (c) => {
    needAdmin(c); const r = c.params.res; if (!(r in GEN)) throw E(404, 'Unknown resource');
    if (r === 'domains' && db.teams.some((t) => t.domainId === c.params.id && t.approvalStatus !== 'rejected')) throw E(409, 'Teams are registered in this domain; it cannot be deleted.');
    if ((r === 'clubs' && db.executives.some((x) => executiveAssignments(x).some((assignment) => assignment.clubId === c.params.id))) || (r === 'designations' && db.executives.some((x) => executiveAssignments(x).some((assignment) => assignment.designationId === c.params.id)))) throw E(409, 'In use by executive records; it cannot be deleted.');
    if (r === 'executive-rows' && c.params.id === 'row_hod_faculty') throw E(409, 'The HOD & Faculty row is required.');
    if (r === 'executive-rows' && db.executives.some((x) => x.rowId === c.params.id)) throw E(409, 'Move all executives to another row before deleting this row.');
    db[r] = db[r].filter((x) => x.id !== c.params.id); audit(c, r + '.delete', c.params.id, ''); save(); return {};
  });

  /* ------------------------------ entry ------------------------------ */
  HX.mock = {
    reset,
    async handle(method, path, opts) {
      await new Promise((r) => setTimeout(r, 120 + Math.random() * 120));
      const [p, qs] = path.split('?'); const q = Object.fromEntries(new URLSearchParams(qs || ''));
      const auth = authOf(opts.token);
      for (const r of routes) {
        if (r.m !== method) continue; const m = r.re.exec(p); if (!m) continue;
        const ctx = { q: Object.assign(q, opts.query || {}), body: opts.body || {}, params: m.groups || {}, auth, token: opts.token };
        const data = await r.fn(ctx); return JSON.parse(JSON.stringify(data === undefined ? {} : data));
      }
      throw E(404, 'No mock route for ' + method + ' ' + p);
    }
  };
})(window.HX);
