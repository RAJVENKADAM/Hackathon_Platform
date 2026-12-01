/* ==========================================================================
   MOCK BACKEND  —  DEVELOPMENT ONLY
   --------------------------------------------------------------------------
   Stands in for the real backend while the frontend is built. It implements the
   API contract documented in README.md, persisting to localStorage so admin edits
   are visible on the public site. Nothing here ships to production:
   set CONFIG.USE_MOCK = false and the same api.js calls go to your server.

   ALL sample values live in this one file. Pages never contain mock data.
   Default state is EMPTY (no fake participants, dates or statistics).
   `?sample=1` loads clearly-labelled sample data for UI testing; `?reset=1` clears it.
   Server-side rules (OTP, payment vs approval, membership limits, timer integrity,
   submission locking, name upper-casing) are enforced here exactly as the real
   backend must enforce them. Admin credentials are NOT embedded: the mock accepts
   any non-empty login. The real backend checks ADMIN_EMAIL / ADMIN_PASSWORD env vars.
   ========================================================================== */
import { CONFIG } from './config.js';
import { ApiError } from './api.js';
import { fmtDateTime, fmtDate } from './ui.js';

const KEY = CONFIG.STORAGE.mock;
const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const now = () => Date.now();
const iso = (ms) => new Date(ms).toISOString();
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 9);
let db = null;

/* ------------------------------------------------------------------ seeds */
function baseSeed() {
  const edId = uid('ed');
  const mkDomain = (name, slug, accent, description, order, custom = false) => ({ id: uid('dom'), editionId: edId, name, slug, accent, description, order, allowsCustomProblem: custom, visible: true });
  return {
    meta: { mode: 'empty', v: 1 },
    currentEditionId: edId,
    editions: [{
      id: edId, status: 'draft', createdAt: iso(now()),
      eventName: '', eventShortName: '', tagline: '', edition: '', eventLogo: null, eventDescription: '',
      heroHeadline: '', heroDescription: '', heroCTA: '', secondaryCTA: '',
      registrationOpenDate: null, registrationDeadline: null, eventDate: null, eventEndDate: null, problemReleaseAt: null,
      registrationMode: 'auto', registrationFee: null, teamSizeMin: null, teamSizeMax: null, eventDuration: 24, venue: '',
      eligibility: [], rules: [], prizes: [], sponsors: [], social: [], footerText: '',
      openInnovationRules: '', problemSelectionLocked: false, challengeStartMode: 'auto', resultsPublished: false,
      studentIdRequiredForMembers: true, defaultTheme: 'system',
      contact: { email: '', phone: '', address: '', channels: [] },
      homepage: { highlights: [] },
      payment: { payeeName: '', upiId: '', qrImage: null, instructions: '' },
      notify: { registrationReminderHours: [72, 24, 6], challengeReminderHours: [6, 1] },
      organisers: [
        { id: 'org_kiot', name: 'Knowledge Institute of Technology', short: 'KIOT', role: 'Host institution', description: '', url: '' },
        { id: 'org_it', name: 'Department of Information Technology', short: 'IT', role: 'Organising department', description: '', url: '' },
        { id: 'org_tt', name: 'TechTastic Club', short: 'TechTastic', role: 'Technical club', description: '', url: '' },
        { id: 'org_ieee', name: 'IEEE CIS Student Chapter', short: 'IEEE CIS', role: 'Professional chapter', description: '', url: '' },
      ],
    }],
    clubs: [
      { id: 'club_tt', name: 'TechTastic Club', shortName: 'TechTastic' },
      { id: 'club_ieee', name: 'IEEE CIS Student Chapter', shortName: 'IEEE CIS' },
    ],
    designations: [],
    domains: [
      mkDomain('AI & Machine Learning', 'ai-ml', 'blue', 'Models, data and intelligent systems that learn from the world.', 1),
      mkDomain('FinTech', 'fintech', 'amber', 'Financial products, payments and inclusion, rebuilt with code.', 2),
      mkDomain('Sustainability & GreenTech', 'greentech', 'green', 'Technology that reduces waste, energy use and environmental impact.', 3),
      mkDomain('Open Innovation', 'open', 'coral', 'Bring your own problem. If it matters and you can build it, it belongs here.', 4, true),
    ],
    problems: [], timeline: [], faqs: [], faculty: [], executives: [], committees: [], committeeMembers: [], mentors: [],
    teams: [], participants: [], results: [], announcements: [], audit: [], aiReports: [],
    otps: {}, verifications: {}, sessions: {}, seq: { app: 0, team: 0 },
  };
}

function sampleSeed() {
  const s = baseSeed(); const ed = s.editions[0]; const n = now(); const E = ed.id;
  s.meta.mode = 'sample';
  Object.assign(ed, {
    status: 'published', eventName: 'Sample Challenge', eventShortName: 'SAMPLE', edition: 'Sample Edition',
    tagline: 'Sample data for interface testing — not a real event',
    eventDescription: 'This is sample content loaded by the development mock so every screen can be exercised. Replace it from Admin → Event editor.',
    heroHeadline: 'Build something that matters before the clock runs out.',
    heroDescription: 'Sample copy: teams get one uninterrupted window to design, build and ship a working product.',
    heroCTA: 'Register your team', secondaryCTA: 'Explore domains',
    registrationOpenDate: iso(n - 10 * DAY), registrationDeadline: iso(n + 20 * DAY), eventDate: iso(n + 35 * DAY), eventEndDate: iso(n + 36 * DAY),
    problemReleaseAt: iso(n - DAY), registrationFee: 300, teamSizeMin: 2, teamSizeMax: 4, venue: 'Sample Venue, Sample City',
    eligibility: ['Sample rule: current undergraduate students from any recognised college.', 'Sample rule: teams of the configured size.'],
    rules: ['Sample rule: all work must be created during the challenge window.', 'Sample rule: public GitHub repository required.', 'Sample rule: submissions lock automatically when the timer ends.'],
    prizes: [{ rank: 'Winner', amount: 'Sample prize', note: 'Sample entry' }, { rank: 'Runner-up', amount: 'Sample prize', note: 'Sample entry' }],
    contact: { email: 'contact@example.test', phone: '', address: 'Sample Venue, Sample City', channels: [{ label: 'Sample community channel', url: 'https://example.test/community' }] },
    social: [{ type: 'github', url: 'https://github.com', label: 'GitHub' }],
    footerText: 'Sample footer text.',
    homepage: { highlights: [
      { title: 'One uninterrupted window', text: 'Each team runs its own server-timed clock. Start when you are ready.' },
      { title: 'Four domains, real problems', text: 'Pick a released problem statement or bring your own in Open Innovation.' },
      { title: 'Judged by people', text: 'No auto-scoring. Organisers and judges review every submission manually.' },
    ] },
    payment: { payeeName: 'Sample Payee', upiId: 'sample@upi', qrImage: null, instructions: 'Sample instructions: pay the exact amount and keep the transaction reference.' },
    openInnovationRules: 'Sample rule: propose a problem outside the released statements and describe it clearly when selecting it in your workspace.',
  });
  s.clubs.forEach((c) => (c.id = c.id));
  s.designations = ['President', 'Vice President', 'Secretary', 'Treasurer', 'Executive Member'].map((name, i) => ({ id: uid('des'), name, priority: i + 1 }));
  const [ai, fin, green] = s.domains;
  const P = (domain, title, description, expectedOutcome, constraints, published = true) => ({ id: uid('prob'), editionId: E, domainId: domain.id, title, description, expectedOutcome, constraints, attachments: [], published, releaseAt: null });
  s.problems = [
    P(ai, 'Sample problem: classify support tickets', 'Sample description of a machine-learning problem statement.', 'A working classifier with a short evaluation write-up.', ['Public datasets only', 'Explain model limitations']),
    P(ai, 'Sample problem: summarise long documents', 'Sample description for a summarisation tool.', 'A web app that accepts a document and returns a summary.', ['Must run without paid APIs']),
    P(fin, 'Sample problem: budgeting for gig workers', 'Sample fintech statement.', 'A prototype with a clear user flow and data model.', ['No real payment integration']),
    P(green, 'Sample problem: campus energy tracker', 'Sample greentech statement.', 'A dashboard that visualises consumption and suggests savings.', []),
    P(green, 'Sample problem (unpublished draft)', 'This one is not published and must never appear publicly.', '', [], false),
  ];
  const T = (title, description, start, end, venue, notify = []) => ({ id: uid('tl'), editionId: E, title, description, startAt: iso(start), endAt: end ? iso(end) : null, venue, status: 'scheduled', published: true, notify: { enabled: notify.length > 0, leadMinutes: notify } });
  s.timeline = [
    T('Registration opens', 'Sample entry: teams can register.', n - 10 * DAY, null, 'Online'),
    T('Registration closes', 'Sample entry: last date to register.', n + 20 * DAY, null, 'Online', [1440, 360]),
    T('Problem statements released', 'Sample entry.', n - DAY, null, 'Online'),
    T('Opening ceremony', 'Sample entry: briefing and rules walkthrough.', n + 35 * DAY, n + 35 * DAY + HOUR, 'Sample Venue', [60]),
    T('Challenge window opens', 'Sample entry: leaders may press Start.', n + 35 * DAY + HOUR, n + 36 * DAY, 'Sample Venue'),
    T('Evaluation and results', 'Sample entry.', n + 37 * DAY, null, 'Sample Venue'),
  ];
  s.faqs = [
    { id: uid('faq'), editionId: E, question: 'Sample question: who can participate?', answer: 'Sample answer: students from external colleges, in teams within the configured size limits.', order: 1, published: true, showOnHome: true },
    { id: uid('faq'), editionId: E, question: 'Sample question: when does my 24-hour timer start?', answer: 'Only when your team leader presses Start Hackathon. The server records the start and end times.', order: 2, published: true, showOnHome: true },
    { id: uid('faq'), editionId: E, question: 'Sample question: is there a payment gateway?', answer: 'No. You pay by UPI, upload the proof, and an organiser verifies it manually.', order: 3, published: true, showOnHome: true },
  ];
  s.faculty = [{ id: uid('fac'), editionId: E, name: 'SAMPLE FACULTY ONE', designation: 'Faculty Coordinator', department: 'Information Technology', photo: null, visible: true, order: 1 }];
  const X = (name, club, des, year, section, status, visible = true, i = 0) => ({ id: uid('exec'), editionId: E, name, email: `exec${i}@example.test`, photo: null, clubId: club, designationId: s.designations[des].id, year, section, status, visible, order: i, appliedAt: iso(n - (6 - i) * DAY), reviewedAt: status === 'pending' ? null : iso(n - 4 * DAY) });
  s.executives = [
    X('SAMPLE PERSON A', 'club_tt', 0, 'III', 'A', 'approved', true, 1), X('SAMPLE PERSON B', 'club_tt', 1, 'III', 'B', 'approved', true, 2),
    X('SAMPLE PERSON C', 'club_ieee', 0, 'IV', 'A', 'approved', true, 3), X('SAMPLE PERSON D', 'club_ieee', 2, 'II', 'C', 'approved', true, 4),
    X('SAMPLE PERSON E', 'club_tt', 4, 'II', 'A', 'pending', true, 5),
  ];
  s.mentors = [{ id: uid('men'), editionId: E, executiveId: s.executives[0].id }];
  s.committees = [{ id: uid('com'), editionId: E, name: 'Sample Technical Committee', description: 'Sample committee.' }];
  s.committeeMembers = [{ id: uid('cm'), editionId: E, committeeId: s.committees[0].id, executiveId: s.executives[1].id, role: 'lead' }];

  const mkTeam = (name, size, domain, leaderName, leaderEmail, status, pay, extra = {}) => {
    const tid = uid('team'); s.seq.app++;
    const mk = (nm, em, role) => ({ id: uid('p'), editionId: E, teamId: tid, role, name: nm, email: em, phone: '9876543210', college: 'Sample College of Engineering', department: 'CSE', year: 'III', section: 'A', idProof: { name: 'id.pdf', size: 10240, type: 'application/pdf' }, emailVerified: true, createdAt: iso(n - 5 * DAY) });
    const leader = mk(leaderName, leaderEmail, 'leader');
    s.participants.push(leader);
    const team = {
      id: tid, editionId: E, ref: 'APP-' + String(s.seq.app).padStart(4, '0'), name, size, domainId: domain.id, leaderId: leader.id,
      status, paymentStatus: pay, feeDue: size * ed.registrationFee, teamCode: null, rejectionNote: '', mentorId: null, membershipLocked: false,
      roster: [], payment: { method: 'UPI', txnId: '412345678901', payerName: leaderName, paidAt: iso(n - 5 * DAY), amount: size * ed.registrationFee, proof: { name: 'payment.png', size: 52000, type: 'image/png' } },
      problemSelection: null, repoUrl: '', challenge: null, submission: null, gh: null, createdAt: iso(n - 5 * DAY),
      history: [{ at: iso(n - 5 * DAY), by: 'leader', action: 'Application submitted' }], ...extra,
    };
    s.teams.push(team); return { team, mk };
  };
  const a = mkTeam('Sample Team Alpha', 3, ai, 'SAMPLE LEADER ALPHA', 'leader.alpha@example.test', 'approved', 'verified');
  s.seq.team++; a.team.teamCode = 'SAMPLE-' + String(s.seq.team).padStart(3, '0'); a.team.mentorId = s.mentors[0].id;
  a.team.history.push({ at: iso(n - 4 * DAY), by: 'admin', action: 'Payment verified', notify: true, title: 'Payment verified' }, { at: iso(n - 4 * DAY), by: 'admin', action: 'Team approved', notify: true, title: 'Team approved', note: 'Team ID issued.' });
  s.participants.push(a.mk('SAMPLE MEMBER ALPHA', 'member.alpha@example.test', 'member'));
  s.participants[s.participants.length - 1].teamId = a.team.id;
  a.team.repoUrl = 'https://github.com/octocat/Hello-World';
  a.team.gh = { lastSyncedAt: iso(n - 2 * HOUR), description: 'Sample repository metadata', defaultBranch: 'master', branches: [{ name: 'master', lastCommitAt: iso(n - 3 * HOUR) }, { name: 'feature/sample', lastCommitAt: iso(n - 5 * HOUR) }],
    commits: [{ sha: 'a1b2c3d', message: 'Sample commit: initial scaffold', author: 'sample-author', at: iso(n - 5 * HOUR), branch: 'feature/sample', additions: 120, deletions: 4 }, { sha: 'e4f5a6b', message: 'Sample commit: add API client', author: 'sample-author', at: iso(n - 3 * HOUR), branch: 'master', additions: 64, deletions: 12 }],
    pushes: [{ at: iso(n - 3 * HOUR), branch: 'master', pusher: 'sample-author', commits: 1 }], files: [{ path: 'src/index.js', status: 'added', changes: 120 }, { path: 'src/api.js', status: 'modified', changes: 76 }] };
  const b = mkTeam('Sample Team Beta', 2, fin, 'SAMPLE LEADER BETA', 'leader.beta@example.test', 'pending', 'pending');
  const c = mkTeam('Sample Team Gamma', 4, green, 'SAMPLE LEADER GAMMA', 'leader.gamma@example.test', 'correction_requested', 'rejected', { rejectionNote: 'Sample note: the payment screenshot is unreadable. Please upload a clearer image.' });
  c.team.history.push({ at: iso(n - DAY), by: 'admin', action: 'Correction requested', notify: true, title: 'Correction requested', note: c.team.rejectionNote });
  s.announcements = [{ id: uid('ann'), editionId: E, title: 'Sample announcement', message: 'This is a sample organiser announcement.', level: 'info', audience: 'all', createdAt: iso(n - 3 * HOUR) }];
  s.audit = [{ id: uid('au'), editionId: E, at: iso(n - 4 * DAY), actor: 'admin', action: 'Sample data loaded', target: 'system', note: '' }];
  return s;
}

/* ---------------------------------------------------------------- storage */
function load() { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('[mock] could not persist', e); } }
function ensure() { if (!db) { db = load() || baseSeed(); } return db; }
export const mockTools = {
  mode: () => ensure().meta.mode,
  reset() { db = baseSeed(); save(); },
  loadSample() { db = sampleSeed(); save(); },
};

/* ---------------------------------------------------------------- helpers */
const need = (cond, status, msg, code) => { if (!cond) throw new ApiError(msg, status, code || (status === 404 ? 'not_found' : status === 409 ? 'conflict' : status === 403 ? 'forbidden' : 'invalid')); };
const rawCur = () => db.editions.find((e) => e.id === db.currentEditionId) || null;
/** The edition the PUBLIC site serves: current AND not a draft (drafts need an explicit Publish). */
const curEd = () => { const e = rawCur(); return e && e.status !== 'draft' ? e : null; };
const edFor = (h) => db.editions.find((e) => e.id === h['X-Edition-Id']) || rawCur();
const scoped = (arr, ed) => arr.filter((x) => x.editionId === ed.id);
const token = (h) => (h.Authorization || '').replace(/^Bearer\s+/, '');
function sessionOf(h) { const s = db.sessions[token(h)]; if (!s) return null; if (s.exp < now()) { delete db.sessions[token(h)]; return null; } return s; }
function reqAdmin(h) { const s = sessionOf(h); need(s && s.role === 'admin', 401, 'Admin sign-in required.', 'unauthorized'); return s; }
function reqParticipant(h) {
  const s = sessionOf(h); need(s && s.role === 'participant', 401, 'Please sign in to continue.', 'unauthorized');
  const p = db.participants.find((x) => x.id === s.participantId); need(p, 401, 'Session no longer valid.', 'unauthorized');
  const team = db.teams.find((t) => t.id === p.teamId); need(team, 404, 'Team not found.');
  return { s, p, team, ed: db.editions.find((e) => e.id === team.editionId) };
}
function logAudit(action, target, note = '', ed = rawCur(), actor = 'admin') { db.audit.unshift({ id: uid('au'), editionId: ed?.id, at: iso(now()), actor, action, target, note }); db.audit = db.audit.slice(0, 500); }
function regStatus(ed) {
  if (!ed) return 'not_configured';
  if (ed.status === 'completed') return 'closed';
  if (ed.registrationMode === 'open') return 'open';
  if (ed.registrationMode === 'closed') return 'closed';
  const o = ed.registrationOpenDate ? +new Date(ed.registrationOpenDate) : null, d = ed.registrationDeadline ? +new Date(ed.registrationDeadline) : null, n = now();
  if (!o && !d) return 'not_configured';
  if (o && n < o) return 'upcoming';
  if (d && n > d) return 'closed';
  return 'open';
}
const isReleased = (p, ed) => { if (!p.published) return false; const r = p.releaseAt || ed.problemReleaseAt; return !r || +new Date(r) <= now(); };
const domainName = (id) => db.domains.find((d) => d.id === id)?.name || '—';
const norm = (s) => String(s ?? '').trim();
const upperName = (s) => norm(s).replace(/\s+/g, ' ').toUpperCase();
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(norm(s));
const isPhone = (s) => /^(?:\+91[\s-]?)?[6-9]\d{9}$/.test(norm(s).replace(/[\s-]/g, ''));
const isUrl = (s) => { try { return /^https?:$/.test(new URL(s).protocol); } catch { return false; } };
const isRepo = (s) => /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?(\.git)?$/.test(norm(s));
const members = (team) => db.participants.filter((p) => p.teamId === team.id);
const pubPerson = (p) => ({ id: p.id, name: p.name, email: p.email, phone: p.phone, college: p.college, department: p.department, year: p.year, section: p.section, role: p.role });

function challengeState(team) {
  const c = team.challenge; if (!c?.startedAt) return 'not_started';
  return now() < +new Date(c.endsAt) ? 'running' : 'ended';
}
function startBlock(team, ed) {
  if (team.status !== 'approved') return 'Your team has not been approved yet.';
  if (team.paymentStatus !== 'verified') return 'Payment has not been verified yet.';
  if (challengeState(team) !== 'not_started') return 'The challenge has already started.';
  if (ed.challengeStartMode === 'closed') return 'Starting is not open yet.';
  if (ed.challengeStartMode === 'open') return '';
  const st = ed.eventDate ? +new Date(ed.eventDate) : null, en = ed.eventEndDate ? +new Date(ed.eventEndDate) : null;
  if (!st) return 'The event date has not been announced yet.';
  if (now() < st) return `The challenge window opens on ${fmtDateTime(ed.eventDate)}.`;
  if (en && now() > en) return 'The challenge window has closed.';
  return '';
}
function challengeView(team, ed) {
  const c = team.challenge || {}, st = challengeState(team), block = startBlock(team, ed);
  return { serverNow: iso(now()), status: st, startedAt: c.startedAt || null, endsAt: c.endsAt || null, durationHours: ed.eventDuration, events: c.events || [], problemSelected: !!team.problemSelection, canStart: !block, startBlockedReason: block, submissionLocked: st === 'ended' };
}
function teamAdminView(t) {
  const ed = db.editions.find((e) => e.id === t.editionId);
  const ms = members(t), leader = ms.find((m) => m.id === t.leaderId) || ms[0];
  const mentor = db.mentors.find((m) => m.id === t.mentorId); const mex = mentor && db.executives.find((e) => e.id === mentor.executiveId);
  return { ...t, domainName: domainName(t.domainId), leader: leader ? pubPerson(leader) : null, memberCount: ms.length, members: ms, mentorName: mex?.name || null, challengeStatus: challengeState(t), edition: ed?.eventName };
}
function teamSummary(t) { const v = teamAdminView(t); const { members: _m, history: _h, gh: _g, roster: _r, ...rest } = v; return { ...rest, hasSubmission: !!t.submission, repoUrl: t.repoUrl }; }

/* ----------------------------------------------------------- notifications */
function buildNotifs(sess, ed) {
  if (!ed) return [];
  const n = now(), out = [];
  const add = (id, at, title, text, level = 'info', ic = 'bell', link = null, bar = false) => out.push({ id, at: iso(at), title, text, level, icon: ic, link, bar });
  const st = regStatus(ed), dl = ed.registrationDeadline ? +new Date(ed.registrationDeadline) : null;
  if (st === 'open') add('reg-open:' + ed.id, ed.registrationOpenDate ? +new Date(ed.registrationOpenDate) : n, 'Registration is open', dl ? `Teams can register until ${fmtDateTime(ed.registrationDeadline)}.` : 'Teams can register now.', 'ok', 'rocket', 'register/index.html', true);
  if (st === 'upcoming' && ed.registrationOpenDate) add('reg-soon:' + ed.id, n, 'Registration opens soon', `Opens ${fmtDateTime(ed.registrationOpenDate)}.`, 'info', 'calendar');
  if (st === 'open' && dl && dl > n) { for (const h of (ed.notify?.registrationReminderHours || []).sort((a, b) => a - b)) { if (dl - n <= h * HOUR) { add(`reg-dl:${ed.id}:${h}`, dl - h * HOUR, `Registration closes in under ${h} hours`, `Deadline: ${fmtDateTime(ed.registrationDeadline)}.`, h <= 6 ? 'bad' : 'warn', 'clock', 'register/index.html', h <= 24); break; } } }
  scoped(db.timeline, ed).filter((t) => t.published).forEach((t) => {
    const s = +new Date(t.startAt);
    if (t.status === 'cancelled') add('tl-x:' + t.id, +new Date(t.updatedAt || t.startAt), `Cancelled: ${t.title}`, 'This event has been cancelled.', 'bad', 'circle-x', 'timeline.html');
    else if (t.status === 'rescheduled') add('tl-r:' + t.id + ':' + t.startAt, +new Date(t.updatedAt || n), `Rescheduled: ${t.title}`, `Now ${fmtDateTime(t.startAt)}.`, 'warn', 'calendar-clock', 'timeline.html');
    else if (s > n) { const leads = t.notify?.enabled ? [...(t.notify.leadMinutes || [])].sort((a, b) => a - b) : []; for (const l of leads) if (s - n <= l * MIN) { add(`tl:${t.id}:${l}`, s - l * MIN, `${t.title} starts soon`, `${fmtDateTime(t.startAt)}${t.venue ? ' · ' + t.venue : ''}`, 'info', 'calendar-clock', 'timeline.html'); break; } }
  });
  const rel = scoped(db.problems, ed).filter((p) => isReleased(p, ed));
  if (rel.length && ed.problemReleaseAt && n - +new Date(ed.problemReleaseAt) < 7 * DAY) add('prob:' + ed.id, +new Date(ed.problemReleaseAt), 'Problem statements released', `${rel.length} statements are now available.`, 'ok', 'file-text', 'problem-statements.html');
  scoped(db.announcements, ed).filter((a) => a.audience === 'all' || sess?.role === 'participant' || sess?.role === 'admin').slice(0, 10).forEach((a) => add('ann:' + a.id, +new Date(a.createdAt), a.title, a.message, a.level || 'info', 'megaphone', null, a.level === 'bad' || a.level === 'warn'));
  if (sess?.role === 'participant') {
    const p = db.participants.find((x) => x.id === sess.participantId), team = p && db.teams.find((t) => t.id === p.teamId);
    if (team) {
      (team.history || []).filter((h) => h.notify && n - +new Date(h.at) < 21 * DAY).forEach((h, i) => add(`th:${team.id}:${h.at}`, +new Date(h.at), h.title || h.action, h.note || '', /reject|correction/i.test(h.action) ? 'warn' : 'ok', /payment/i.test(h.action) ? 'wallet' : 'badge-check', 'participant/dashboard.html'));
      const c = team.challenge;
      if (c?.startedAt) {
        const end = +new Date(c.endsAt), rem = end - n;
        if (rem > 0) {
          add('ch-start:' + team.id, +new Date(c.startedAt), 'Challenge started', `Your timer ends ${fmtDateTime(c.endsAt)}.`, 'info', 'timer', 'participant/challenge.html');
          for (const h of (ed.notify?.challengeReminderHours || []).sort((a, b) => a - b)) if (rem <= h * HOUR) { add(`ch-rem:${team.id}:${h}`, end - h * HOUR, `${h === 1 ? 'Under 1 hour' : 'Under ' + h + ' hours'} left`, team.submission ? 'Your submission is saved. You can still update it until the timer ends.' : 'Submission deadline reminder: you have not submitted yet.', h <= 1 ? 'bad' : 'warn', 'clock', 'participant/submission.html', h <= 1); break; }
        } else add('ch-end:' + team.id, end, 'Challenge window ended', team.submission ? 'Your submission is locked and awaiting review.' : 'The timer ended and no submission was recorded.', team.submission ? 'ok' : 'bad', 'flag', 'participant/submission.html');
      }
    }
  }
  if (sess?.role === 'admin') {
    const ts = scoped(db.teams, ed);
    const pp = ts.filter((t) => t.paymentStatus === 'pending').length, pa = ts.filter((t) => t.status === 'pending').length, pe = scoped(db.executives, ed).filter((e) => e.status === 'pending').length;
    if (pp) add('adm-pay', n, `${pp} payment${pp > 1 ? 's' : ''} awaiting verification`, 'Open Registrations to review proofs.', 'warn', 'wallet', 'admin/registrations.html');
    if (pa) add('adm-app', n - 1, `${pa} team${pa > 1 ? 's' : ''} awaiting approval`, '', 'info', 'clipboard-list', 'admin/registrations.html');
    if (pe) add('adm-exe', n - 2, `${pe} executive application${pe > 1 ? 's' : ''} pending`, '', 'info', 'id-card', 'admin/executives.html');
  }
  return out.sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 14);
}

/* ------------------------------------------------------------------ router */
const routes = [];
function route(method, pattern, fn) {
  const keys = []; const re = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, fn });
}
export async function mockRequest(method, path, { body, query = {}, headers = {} } = {}) {
  ensure();
  await new Promise((r) => setTimeout(r, 60 + Math.random() * 90));
  const r = routes.find((x) => x.method === method && x.re.test(path));
  if (!r) throw new ApiError(`Mock: no route for ${method} ${path}`, 404, 'not_found');
  const m = path.match(r.re); const params = {}; r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
  const res = await r.fn({ params, query, body: body || {}, h: headers });
  save();
  return res === undefined ? { ok: true } : JSON.parse(JSON.stringify(res));
}

/* ------------------------------------------------------------------ public */
function pubEdition() {
  const ed = curEd(); if (!ed) return { isPlaceholder: true };
  const { payment, notify, ...rest } = ed;
  return { ...rest, registrationStatus: regStatus(ed), serverTime: iso(now()) };
}
route('GET', '/public/edition', () => pubEdition());
route('GET', '/public/timeline', () => { const ed = curEd(); return ed ? scoped(db.timeline, ed).filter((t) => t.published).sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt)) : []; });
route('GET', '/public/domains', () => {
  const ed = curEd(); if (!ed) return [];
  return scoped(db.domains, ed).filter((d) => d.visible !== false).sort((a, b) => a.order - b.order).map((d) => ({ ...d, problemCount: scoped(db.problems, ed).filter((p) => p.domainId === d.id && isReleased(p, ed)).length }));
});
route('GET', '/public/problems', () => {
  const ed = curEd(); if (!ed) return { released: false, problems: [], selectionStatus: 'not_open' };
  const list = scoped(db.problems, ed).filter((p) => isReleased(p, ed)).map(({ published, ...p }) => ({ ...p, domainName: domainName(p.domainId) }));
  const anyPublished = scoped(db.problems, ed).some((p) => p.published);
  const releaseAt = ed.problemReleaseAt;
  const releasedNow = !releaseAt || +new Date(releaseAt) <= now();
  return { released: list.length > 0, anyScheduled: anyPublished && !releasedNow, releaseAt, selectionStatus: ed.problemSelectionLocked ? 'locked' : list.length ? 'open' : 'not_open', openInnovationRules: ed.openInnovationRules, problems: list };
});
route('GET', '/public/faqs', () => { const ed = curEd(); return ed ? scoped(db.faqs, ed).filter((f) => f.published).sort((a, b) => a.order - b.order) : []; });
route('GET', '/public/people', () => {
  const ed = curEd(); if (!ed) return { executives: [], faculty: [], clubs: db.clubs, designations: [] };
  const des = Object.fromEntries(db.designations.map((d) => [d.id, d])), cl = Object.fromEntries(db.clubs.map((c) => [c.id, c]));
  return {
    clubs: db.clubs,
    executives: scoped(db.executives, ed).filter((e) => e.status === 'approved' && e.visible).sort((a, b) => (des[a.designationId]?.priority ?? 99) - (des[b.designationId]?.priority ?? 99) || a.order - b.order)
      .map((e) => ({ id: e.id, name: e.name, photo: e.photo, clubId: e.clubId, club: cl[e.clubId]?.name, designation: des[e.designationId]?.name, priority: des[e.designationId]?.priority ?? 99, year: e.year, section: e.section })),
    faculty: scoped(db.faculty, ed).filter((f) => f.visible).sort((a, b) => a.order - b.order),
  };
});
route('GET', '/public/results', () => { const ed = curEd(); if (!ed || !ed.resultsPublished) return { published: false, results: [] }; return { published: true, results: scoped(db.results, ed).sort((a, b) => a.rank - b.rank).map((r) => ({ ...r, domainName: domainName(r.domainId) })) }; });
route('GET', '/notifications', ({ h }) => buildNotifs(sessionOf(h), (sessionOf(h)?.role === 'admin' ? edFor(h) : curEd())));

/* ------------------------------------------------------- OTP + registration */
const OTP_PURPOSES = ['register-leader', 'register-member', 'register-executive', 'participant-login'];
route('POST', '/auth/otp/request', ({ body }) => {
  const email = norm(body.email).toLowerCase(), purpose = body.purpose;
  need(isEmail(email), 422, 'Enter a valid email address.'); need(OTP_PURPOSES.includes(purpose), 422, 'Unknown OTP purpose.');
  const ed = curEd(); const k = email + '|' + purpose; const prev = db.otps[k];
  need(!prev || prev.sentAt < now() - CONFIG.OTP.resendSeconds * 1000, 429, 'Please wait before requesting another code.', 'rate_limited');
  if (purpose.startsWith('register')) {
    need(ed && regStatus(ed) === 'open', 403, 'Registration is not open.');
    if (purpose !== 'register-executive') need(!db.participants.some((p) => p.editionId === ed.id && p.email.toLowerCase() === email), 409, 'This email is already registered for this edition.');
    else need(!db.executives.some((x) => x.editionId === ed.id && x.email.toLowerCase() === email && x.status !== 'rejected'), 409, 'An executive application already exists for this email.');
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const known = purpose !== 'participant-login' || db.participants.some((p) => p.email.toLowerCase() === email);
  if (known) db.otps[k] = { code, exp: now() + 5 * MIN, sentAt: now(), tries: 0 };
  return { sent: true, expiresInSec: 300, resendAfterSec: CONFIG.OTP.resendSeconds, dev: known ? { otp: code, note: 'Mock mailbox — the real backend emails this code.' } : { note: 'Mock only: no registration found for this email. The real backend replies identically either way.' } };
});
route('POST', '/auth/otp/verify', ({ body }) => {
  const email = norm(body.email).toLowerCase(), purpose = body.purpose, k = email + '|' + purpose, o = db.otps[k];
  need(o && o.exp > now(), 422, 'This code has expired or was never requested. Request a new one.');
  o.tries++; need(o.tries <= 5, 429, 'Too many attempts. Request a new code.', 'rate_limited');
  need(String(body.code).trim() === o.code, 422, 'That code is not correct.');
  delete db.otps[k];
  if (purpose === 'participant-login') {
    const p = db.participants.filter((x) => x.email.toLowerCase() === email).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0]; need(p, 404, 'No registration found.');
    const t = uid('sess'); db.sessions[t] = { role: 'participant', participantId: p.id, exp: now() + 12 * HOUR };
    return { token: t, participant: pubPerson(p) };
  }
  const vt = uid('vt'); db.verifications[vt] = { email, purpose, exp: now() + 45 * MIN };
  return { verificationToken: vt };
});
function useVerification(vt, email, purpose) {
  const v = db.verifications[vt]; need(v && v.exp > now() && v.email === norm(email).toLowerCase() && v.purpose === purpose, 403, 'Email verification is missing or has expired. Verify your email again.', 'otp_required');
  delete db.verifications[vt];
}
route('GET', '/registration/options', () => {
  const ed = curEd(); if (!ed) return { open: false, status: 'not_configured' };
  return {
    open: regStatus(ed) === 'open', status: regStatus(ed), fee: ed.registrationFee, teamSizeMin: ed.teamSizeMin, teamSizeMax: ed.teamSizeMax,
    studentIdRequiredForMembers: ed.studentIdRequiredForMembers, payment: ed.payment, registrationDeadline: ed.registrationDeadline,
    domains: scoped(db.domains, ed).filter((d) => d.visible !== false).sort((a, b) => a.order - b.order).map((d) => ({ id: d.id, name: d.name, accent: d.accent })),
    clubs: db.clubs, designations: [...db.designations].sort((a, b) => a.priority - b.priority),
  };
});
route('GET', '/registration/team-check', ({ query }) => {
  const ed = curEd(); const code = norm(query.code).toUpperCase();
  const t = ed && db.teams.find((x) => x.editionId === ed.id && x.teamCode && x.teamCode.toUpperCase() === code);
  if (!t) return { valid: false, reason: 'not_found', message: 'No team found with that Team ID. Check the ID shared by your team leader.' };
  if (regStatus(ed) !== 'open') return { valid: false, reason: 'closed', message: 'Registration is closed.' };
  if (t.status !== 'approved') return { valid: false, reason: 'not_approved', message: 'This team has not been approved yet.' };
  if (t.membershipLocked) return { valid: false, reason: 'locked', message: 'This team’s membership is locked.' };
  const left = t.size - members(t).length;
  if (left <= 0) return { valid: false, reason: 'full', message: 'This team is already full.' };
  return { valid: true, teamName: t.name, domainName: domainName(t.domainId), seatsLeft: left, size: t.size };
});
function checkPerson(b, ed, { needId }) {
  need(norm(b.name).length >= 2, 422, 'Name is required.'); need(isEmail(b.email), 422, 'A valid email is required.'); need(isPhone(b.phone), 422, 'A valid mobile number is required.');
  for (const f of ['college', 'department', 'year', 'section']) need(norm(b[f]), 422, `${f} is required.`);
  if (needId) need(b.idProof && b.idProof.name, 422, 'Student ID proof is required.');
}
route('POST', '/registration/leader', ({ body: b }) => {
  const ed = curEd(); need(ed && regStatus(ed) === 'open', 403, 'Registration is not open.');
  const L = b.leader || {}; useVerification(b.verificationToken, L.email, 'register-leader');
  need(norm(b.teamName).length >= 3 && norm(b.teamName).length <= 40, 422, 'Team name must be 3–40 characters.');
  need(!db.teams.some((t) => t.editionId === ed.id && t.name.toLowerCase() === norm(b.teamName).toLowerCase()), 409, 'That team name is already taken.');
  const size = Number(b.teamSize), min = ed.teamSizeMin || 1, max = ed.teamSizeMax || 10;
  need(Number.isInteger(size) && size >= min && size <= max, 422, `Team size must be between ${min} and ${max}.`);
  need(scoped(db.domains, ed).some((d) => d.id === b.domainId), 422, 'Choose a valid domain.');
  checkPerson(L, ed, { needId: true });
  need(!db.participants.some((p) => p.editionId === ed.id && p.email.toLowerCase() === norm(L.email).toLowerCase()), 409, 'This email is already registered.');
  const roster = (b.members || []).filter((m) => norm(m.name) || norm(m.email));
  need(roster.length <= size - 1, 422, 'More members listed than the team size allows.');
  const seen = new Set([norm(L.email).toLowerCase()]);
  for (const m of roster) { need(norm(m.name) && isEmail(m.email), 422, 'Each listed member needs a name and a valid email.'); const e = norm(m.email).toLowerCase(); need(!seen.has(e), 422, `Duplicate email in member list: ${m.email}`); seen.add(e); need(!db.participants.some((p) => p.editionId === ed.id && p.email.toLowerCase() === e), 409, `${m.email} is already registered.`); }
  const P = b.payment || {}; need(norm(P.txnId).length >= 6, 422, 'Transaction / UTR reference is required.'); need(norm(P.payerName), 422, 'Payer name is required.'); need(b.paymentProof && b.paymentProof.name, 422, 'Payment proof is required.');
  need(ed.registrationFee != null, 409, 'Registration fee has not been configured.');
  const feeDue = size * ed.registrationFee; db.seq.app++;
  const tid = uid('team');
  const leader = { id: uid('p'), editionId: ed.id, teamId: tid, role: 'leader', name: upperName(L.name), email: norm(L.email).toLowerCase(), phone: norm(L.phone), college: norm(L.college), department: norm(L.department), year: norm(L.year), section: norm(L.section), idProof: b.idProof, emailVerified: true, createdAt: iso(now()) };
  db.participants.push(leader);
  db.teams.push({ id: tid, editionId: ed.id, ref: 'APP-' + String(db.seq.app).padStart(4, '0'), name: norm(b.teamName), size, domainId: b.domainId, leaderId: leader.id, status: 'pending', paymentStatus: 'pending', feeDue, teamCode: null, rejectionNote: '', mentorId: null, membershipLocked: false,
    roster: roster.map((m) => ({ name: upperName(m.name), email: norm(m.email).toLowerCase(), phone: norm(m.phone) })), payment: { method: 'UPI', txnId: norm(P.txnId), payerName: norm(P.payerName), paidAt: P.paidAt || null, amount: Number(P.amount) || null, amountMismatch: Number(P.amount) !== feeDue, proof: b.paymentProof },
    problemSelection: null, repoUrl: '', challenge: null, submission: null, gh: null, createdAt: iso(now()), history: [{ at: iso(now()), by: 'leader', action: 'Application submitted' }] });
  return { applicationRef: 'APP-' + String(db.seq.app).padStart(4, '0'), feeDue, status: 'pending', paymentStatus: 'pending' };
});
route('POST', '/registration/member', ({ body: b }) => {
  const ed = curEd(); need(ed && regStatus(ed) === 'open', 403, 'Registration is not open.');
  useVerification(b.verificationToken, b.email, 'register-member');
  const code = norm(b.teamCode).toUpperCase(); const t = db.teams.find((x) => x.editionId === ed.id && x.teamCode && x.teamCode.toUpperCase() === code);
  need(t, 404, 'Invalid Team ID.'); need(t.status === 'approved', 409, 'This team has not been approved yet.'); need(!t.membershipLocked, 409, 'This team’s membership is locked.'); need(members(t).length < t.size, 409, 'This team is already full.');
  checkPerson(b, ed, { needId: ed.studentIdRequiredForMembers });
  need(!db.participants.some((p) => p.editionId === ed.id && p.email.toLowerCase() === norm(b.email).toLowerCase()), 409, 'This email is already registered (one team per participant).');
  const p = { id: uid('p'), editionId: ed.id, teamId: t.id, role: 'member', name: upperName(b.name), email: norm(b.email).toLowerCase(), phone: norm(b.phone), college: norm(b.college), department: norm(b.department), year: norm(b.year), section: norm(b.section), idProof: b.idProof || null, emailVerified: true, createdAt: iso(now()) };
  db.participants.push(p); t.history.push({ at: iso(now()), by: 'member', action: `${p.name} joined` });
  return { joined: true, teamName: t.name, teamCode: t.teamCode };
});
route('POST', '/registration/executive', ({ body: b }) => {
  const ed = curEd(); need(ed && regStatus(ed) === 'open', 403, 'Registration is not open.');
  useVerification(b.verificationToken, b.email, 'register-executive');
  need(norm(b.name).length >= 2, 422, 'Name is required.'); need(b.photo && b.photo.name, 422, 'A photograph is required.');
  need(db.clubs.some((c) => c.id === b.clubId), 422, 'Choose a valid club.'); need(db.designations.some((d) => d.id === b.designationId), 422, 'Choose a valid designation.');
  need(norm(b.year) && norm(b.section), 422, 'Year and section are required.');
  db.executives.push({ id: uid('exec'), editionId: ed.id, name: upperName(b.name), email: norm(b.email).toLowerCase(), photo: b.photo.dataUrl || null, clubId: b.clubId, designationId: b.designationId, year: norm(b.year), section: norm(b.section), status: 'pending', visible: true, order: 999, appliedAt: iso(now()), reviewedAt: null });
  return { submitted: true };
});

/* ------------------------------------------------------------- participant */
route('POST', '/participant/logout', ({ h }) => { delete db.sessions[token(h)]; return { ok: true }; });
route('GET', '/participant/me', ({ h }) => {
  const { p, team, ed } = reqParticipant(h);
  const mentor = db.mentors.find((m) => m.id === team.mentorId), mex = mentor && db.executives.find((e) => e.id === mentor.executiveId);
  const club = mex && db.clubs.find((c) => c.id === mex.clubId), des = mex && db.designations.find((d) => d.id === mex.designationId);
  const prob = team.problemSelection?.problemId ? db.problems.find((x) => x.id === team.problemSelection.problemId) : null;
  return {
    participant: pubPerson(p), isLeader: team.leaderId === p.id,
    team: { id: team.id, ref: team.ref, name: team.name, size: team.size, teamCode: team.teamCode, status: team.status, paymentStatus: team.paymentStatus, rejectionNote: team.rejectionNote, feeDue: team.feeDue, domainId: team.domainId, domainName: domainName(team.domainId), membershipLocked: team.membershipLocked, repoUrl: team.repoUrl, createdAt: team.createdAt,
      problem: prob ? { kind: 'statement', id: prob.id, title: prob.title, description: prob.description, expectedOutcome: prob.expectedOutcome, constraints: prob.constraints, selectedAt: team.problemSelection.selectedAt } : team.problemSelection?.custom ? { kind: 'custom', ...team.problemSelection.custom, selectedAt: team.problemSelection.selectedAt } : null,
      submission: team.submission ? { status: team.submission.status, title: team.submission.title, submittedAt: team.submission.submittedAt } : null,
      roster: team.roster },
    members: members(team).map((m) => ({ ...pubPerson(m), isLeader: m.id === team.leaderId })),
    mentor: mex ? { name: mex.name, photo: mex.photo, club: club?.name, designation: des?.name } : null,
    challenge: challengeView(team, ed),
  };
});
route('PUT', '/participant/application', ({ h, body: b }) => {
  const { p, team } = reqParticipant(h); need(team.leaderId === p.id, 403, 'Only the team leader can respond to a correction request.');
  need(team.status === 'correction_requested', 409, 'No correction has been requested.');
  if (b.txnId) team.payment.txnId = norm(b.txnId); if (b.paymentProof?.name) team.payment.proof = b.paymentProof;
  team.status = 'pending'; team.paymentStatus = 'pending'; team.history.push({ at: iso(now()), by: 'leader', action: 'Correction submitted', note: norm(b.message) });
  return { status: 'pending' };
});
route('GET', '/participant/challenge', ({ h }) => { const { team, ed } = reqParticipant(h); return challengeView(team, ed); });
route('POST', '/participant/challenge/start', ({ h }) => {
  const { p, team, ed } = reqParticipant(h); need(team.leaderId === p.id, 403, 'Only the team leader can start the challenge.');
  const block = startBlock(team, ed); need(!block, 409, block);
  const start = now(); team.challenge = { startedAt: iso(start), endsAt: iso(start + ed.eventDuration * HOUR), events: [{ type: 'start', at: iso(start), by: p.name }] };
  team.history.push({ at: iso(start), by: 'leader', action: 'Challenge started' });
  return challengeView(team, ed);
});
route('POST', '/participant/team/problem', ({ h, body: b }) => {
  const { p, team, ed } = reqParticipant(h); need(team.leaderId === p.id, 403, 'Only the team leader selects the problem.');
  need(team.status === 'approved', 409, 'Your team must be approved first.'); need(!ed.problemSelectionLocked, 409, 'Problem selection is locked.', 'locked');
  need(challengeState(team) === 'not_started', 409, 'You cannot change the problem after starting the challenge.');
  if (b.problemId) { const pr = db.problems.find((x) => x.id === b.problemId && x.editionId === ed.id); need(pr && isReleased(pr, ed), 404, 'That problem statement is not available.'); team.problemSelection = { problemId: pr.id, selectedAt: iso(now()) }; }
  else { const dom = db.domains.find((d) => d.id === team.domainId); need(dom?.allowsCustomProblem, 409, 'Custom problems are only allowed in Open Innovation.'); need(norm(b.custom?.title).length >= 5 && norm(b.custom?.description).length >= 30, 422, 'Give your problem a title and a description of at least 30 characters.'); team.problemSelection = { custom: { title: norm(b.custom.title), description: norm(b.custom.description) }, selectedAt: iso(now()) }; }
  team.history.push({ at: iso(now()), by: 'leader', action: 'Problem selected' });
  return { ok: true };
});
route('PUT', '/participant/team/repo', ({ h, body: b }) => {
  const { p, team } = reqParticipant(h); need(team.leaderId === p.id, 403, 'Only the team leader can connect the repository.');
  need(isRepo(b.url), 422, 'Enter a public GitHub repository URL like https://github.com/owner/repo. Private repositories are not supported.');
  team.repoUrl = norm(b.url).replace(/\.git$/, '').replace(/\/$/, ''); team.gh = team.gh || { lastSyncedAt: null, commits: [], pushes: [], branches: [], files: [] };
  team.history.push({ at: iso(now()), by: 'leader', action: 'Repository connected', note: team.repoUrl });
  return { repoUrl: team.repoUrl };
});
const ghView = (team) => {
  if (!team.repoUrl) return { repo: null, commits: [], pushes: [], branches: [], files: [] };
  const m = team.repoUrl.match(/github\.com\/([^/]+)\/([^/]+)/); const g = team.gh || {};
  return { repo: { url: team.repoUrl, owner: m[1], name: m[2], status: g.lastSyncedAt ? 'synced' : 'pending_sync', lastSyncedAt: g.lastSyncedAt || null, defaultBranch: g.defaultBranch || null, description: g.description || '' }, commits: g.commits || [], pushes: g.pushes || [], branches: g.branches || [], files: g.files || [], latestActivityAt: (g.commits || [])[ (g.commits || []).length - 1 ]?.at || null };
};
route('GET', '/participant/github', ({ h }) => ghView(reqParticipant(h).team));
route('GET', '/participant/submission', ({ h }) => { const { team } = reqParticipant(h); return { submission: team.submission, locked: challengeState(team) === 'ended', status: challengeState(team) }; });
route('PUT', '/participant/submission', ({ h, body: b }) => {
  const { team } = reqParticipant(h); const st = challengeState(team);
  need(st !== 'not_started', 409, 'Submissions open once your challenge has started.'); need(st === 'running', 423, 'Your challenge window has ended. Submissions are locked.', 'locked');
  need(norm(b.title).length >= 3, 422, 'Project title is required.'); need(norm(b.description).length >= 40, 422, 'Describe your project in at least 40 characters.');
  need(isUrl(b.hostedUrl), 422, 'A hosted project URL is required.'); need(isRepo(b.repoUrl), 422, 'Enter a public GitHub repository URL.');
  for (const k of ['demoUrl', 'demoVideoUrl', 'presentationUrl']) if (norm(b[k])) need(isUrl(b[k]), 422, `${k} must be a valid URL.`);
  const prev = team.submission;
  team.submission = { title: norm(b.title), description: norm(b.description), hostedUrl: norm(b.hostedUrl), repoUrl: norm(b.repoUrl), demoUrl: norm(b.demoUrl), demoVideoUrl: norm(b.demoVideoUrl), presentationUrl: norm(b.presentationUrl), presentation: b.presentation?.name ? { name: b.presentation.name, size: b.presentation.size } : prev?.presentation || null, status: 'submitted', submittedAt: prev?.submittedAt || iso(now()), updatedAt: iso(now()), version: (prev?.version || 0) + 1 };
  team.history.push({ at: iso(now()), by: 'team', action: prev ? 'Submission updated' : 'Submission created' });
  return { submission: team.submission };
});

/* ------------------------------------------------------------------- admin */
route('POST', '/admin/login', ({ body }) => {
  need(norm(body.email) && norm(body.password), 422, 'Enter your email and password.');
  const t = uid('adm'); db.sessions[t] = { role: 'admin', exp: now() + 12 * HOUR };
  return { token: t, admin: { name: 'Administrator' }, mock: true };
});
route('GET', '/admin/stats', ({ h }) => {
  reqAdmin(h); const ed = edFor(h); const ts = scoped(db.teams, ed);
  return { edition: { id: ed.id, name: ed.eventName, edition: ed.edition, status: ed.status, isCurrent: ed.id === db.currentEditionId, registrationStatus: regStatus(ed) },
    totalApplications: ts.length, pendingPayment: ts.filter((t) => t.paymentStatus === 'pending').length, pendingApproval: ts.filter((t) => t.status === 'pending').length, correctionRequested: ts.filter((t) => t.status === 'correction_requested').length,
    approvedTeams: ts.filter((t) => t.status === 'approved').length, rejectedTeams: ts.filter((t) => t.status === 'rejected').length, participants: scoped(db.participants, ed).length,
    activeChallenges: ts.filter((t) => challengeState(t) === 'running').length, completedSubmissions: ts.filter((t) => t.submission).length, pendingExecutives: scoped(db.executives, ed).filter((e) => e.status === 'pending').length, mode: db.meta.mode };
});
route('GET', '/admin/audit', ({ h, query }) => { reqAdmin(h); const ed = edFor(h); return db.audit.filter((a) => a.editionId === ed.id).slice(0, Number(query.limit) || 200); });
route('GET', '/admin/announcements', ({ h }) => { reqAdmin(h); return scoped(db.announcements, edFor(h)); });
route('POST', '/admin/announcements', ({ h, body: b }) => { reqAdmin(h); const ed = edFor(h); need(norm(b.title) && norm(b.message), 422, 'Title and message are required.'); const a = { id: uid('ann'), editionId: ed.id, title: norm(b.title), message: norm(b.message), level: b.level || 'info', audience: b.audience || 'all', createdAt: iso(now()) }; db.announcements.unshift(a); logAudit('Announcement sent', a.title, a.audience, ed); return a; });
route('DELETE', '/admin/announcements/:id', ({ h, params }) => { reqAdmin(h); db.announcements = db.announcements.filter((a) => a.id !== params.id); return {}; });

/* editions */
route('GET', '/admin/editions', ({ h }) => { reqAdmin(h); return db.editions.map((e) => ({ ...e, isCurrent: e.id === db.currentEditionId, registrationStatus: regStatus(e), teamCount: scoped(db.teams, e).length, participantCount: scoped(db.participants, e).length })).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)); });
route('GET', '/admin/editions/:id', ({ h, params }) => { reqAdmin(h); const e = db.editions.find((x) => x.id === params.id); need(e, 404, 'Edition not found.'); return { ...e, isCurrent: e.id === db.currentEditionId }; });
route('POST', '/admin/editions', ({ h, body: b }) => {
  reqAdmin(h); const src = b.copyFromId && db.editions.find((e) => e.id === b.copyFromId) || db.editions[0];
  const id = uid('ed'); const copy = JSON.parse(JSON.stringify(src));
  const ed = { ...copy, id, status: 'draft', createdAt: iso(now()), eventName: b.name ? norm(b.name) : '', edition: b.label || '', registrationOpenDate: null, registrationDeadline: null, eventDate: null, eventEndDate: null, problemReleaseAt: null, registrationMode: 'auto', problemSelectionLocked: false, resultsPublished: false, challengeStartMode: 'auto' };
  db.editions.push(ed);
  scoped(db.domains, src).forEach((d) => db.domains.push({ ...d, id: uid('dom'), editionId: id }));
  logAudit('Edition created', ed.eventName || id, b.copyFromId ? 'copied from previous edition' : '', ed);
  return ed;
});
route('PUT', '/admin/editions/:id', ({ h, params, body: b }) => {
  reqAdmin(h); const e = db.editions.find((x) => x.id === params.id); need(e, 404, 'Edition not found.');
  const locked = ['id', 'createdAt']; for (const k of Object.keys(b)) if (!locked.includes(k)) e[k] = b[k];
  if (b.eventDate && b.eventEndDate) need(+new Date(b.eventEndDate) > +new Date(b.eventDate), 422, 'Event end must be after event start.');
  if (b.registrationOpenDate && b.registrationDeadline) need(+new Date(b.registrationDeadline) > +new Date(b.registrationOpenDate), 422, 'Registration deadline must be after the opening date.');
  if (b.teamSizeMin && b.teamSizeMax) need(Number(b.teamSizeMax) >= Number(b.teamSizeMin), 422, 'Maximum team size cannot be smaller than the minimum.');
  logAudit('Edition updated', e.eventName || e.id, Object.keys(b).join(', '), e); return e;
});
route('POST', '/admin/editions/:id/publish', ({ h, params }) => { reqAdmin(h); const e = db.editions.find((x) => x.id === params.id); need(e, 404, 'Edition not found.'); need(norm(e.eventName), 422, 'Set the event name before publishing.'); e.status = 'published'; db.currentEditionId = e.id; logAudit('Edition published', e.eventName, 'now the public edition', e); return e; });
route('POST', '/admin/editions/:id/complete', ({ h, params }) => { reqAdmin(h); const e = db.editions.find((x) => x.id === params.id); need(e, 404, 'Edition not found.'); e.status = 'completed'; logAudit('Edition completed', e.eventName, '', e); return e; });

/* registrations */
route('GET', '/admin/registrations', ({ h }) => { reqAdmin(h); return scoped(db.teams, edFor(h)).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).map(teamSummary); });
route('GET', '/admin/registrations/:id', ({ h, params }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Application not found.'); return teamAdminView(t); });
route('POST', '/admin/registrations/:id/payment', ({ h, params, body: b }) => {
  reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Application not found.'); need(['verified', 'rejected', 'pending'].includes(b.status), 422, 'Invalid payment status.');
  if (b.status === 'rejected') need(norm(b.note), 422, 'A reason is required when rejecting a payment.');
  t.paymentStatus = b.status; t.history.push({ at: iso(now()), by: 'admin', action: `Payment ${b.status}`, note: norm(b.note), notify: b.status !== 'pending', title: b.status === 'verified' ? 'Payment verified' : 'Payment rejected' });
  logAudit(`Payment ${b.status}`, t.name, norm(b.note), db.editions.find((e) => e.id === t.editionId)); return teamAdminView(t);
});
route('POST', '/admin/registrations/:id/decision', ({ h, params, body: b }) => {
  reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Application not found.'); const ed = db.editions.find((e) => e.id === t.editionId);
  const d = b.decision, note = norm(b.note);
  if (d === 'approve') {
    need(t.status !== 'approved', 409, 'Already approved.'); need(t.paymentStatus === 'verified', 409, 'Verify the payment before approving the team. Payment verification and team approval are separate steps.');
    db.seq.team++; const pre = (ed.eventShortName || 'TEAM').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'TEAM';
    t.teamCode = `${pre}-${String(db.seq.team).padStart(3, '0')}`; t.status = 'approved'; t.rejectionNote = '';
    t.history.push({ at: iso(now()), by: 'admin', action: 'Team approved', note: `Team ID ${t.teamCode} issued.`, notify: true, title: 'Team approved' });
  } else if (d === 'reject') { need(note, 422, 'A rejection reason is required.'); t.status = 'rejected'; t.rejectionNote = note; t.history.push({ at: iso(now()), by: 'admin', action: 'Team rejected', note, notify: true, title: 'Application rejected' }); }
  else if (d === 'request-correction') { need(note, 422, 'Describe what needs to be corrected.'); need(t.status !== 'approved', 409, 'Approved teams cannot be sent back for correction.'); t.status = 'correction_requested'; t.rejectionNote = note; t.history.push({ at: iso(now()), by: 'admin', action: 'Correction requested', note, notify: true, title: 'Correction requested' }); }
  else if (d === 'reopen') { need(['rejected', 'correction_requested'].includes(t.status), 409, 'Only rejected or correction-requested applications can be reopened.'); t.status = 'pending'; t.history.push({ at: iso(now()), by: 'admin', action: 'Application reopened', note }); }
  else need(false, 422, 'Unknown decision.');
  logAudit(`Team ${d}`, t.name, note, ed); return teamAdminView(t);
});

/* teams */
route('GET', '/admin/teams', ({ h }) => { reqAdmin(h); return scoped(db.teams, edFor(h)).filter((t) => t.status === 'approved').map(teamSummary); });
route('GET', '/admin/teams/:id', ({ h, params }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); return teamAdminView(t); });
route('POST', '/admin/teams/:id/leader', ({ h, params, body: b }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); const p = members(t).find((m) => m.id === b.participantId); need(p, 422, 'Choose a member of this team.'); members(t).forEach((m) => (m.role = m.id === p.id ? 'leader' : 'member')); t.leaderId = p.id; t.history.push({ at: iso(now()), by: 'admin', action: 'Leadership transferred', note: p.name }); logAudit('Leadership transferred', t.name, p.name); return teamAdminView(t); });
route('POST', '/admin/teams/:id/lock', ({ h, params, body: b }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); t.membershipLocked = !!b.locked; t.history.push({ at: iso(now()), by: 'admin', action: b.locked ? 'Membership locked' : 'Membership unlocked' }); logAudit(b.locked ? 'Membership locked' : 'Membership unlocked', t.name); return teamAdminView(t); });
route('DELETE', '/admin/teams/:id/members/:pid', ({ h, params }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); need(params.pid !== t.leaderId, 409, 'Transfer leadership before removing the leader.'); const p = db.participants.find((x) => x.id === params.pid && x.teamId === t.id); need(p, 404, 'Member not found.'); db.participants = db.participants.filter((x) => x.id !== p.id); t.history.push({ at: iso(now()), by: 'admin', action: 'Member removed', note: p.name }); logAudit('Member removed', t.name, p.name); return teamAdminView(t); });
route('POST', '/admin/teams/:id/mentor', ({ h, params, body: b }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); if (b.mentorId) need(db.mentors.some((m) => m.id === b.mentorId), 422, 'Unknown mentor.'); t.mentorId = b.mentorId || null; t.history.push({ at: iso(now()), by: 'admin', action: b.mentorId ? 'Mentor assigned' : 'Mentor removed' }); logAudit(b.mentorId ? 'Mentor assigned' : 'Mentor removed', t.name); return teamAdminView(t); });
route('POST', '/admin/teams/:id/problem-lock', ({ h }) => { reqAdmin(h); return {}; });
route('POST', '/admin/teams/:id/challenge', ({ h, params, body: b }) => {
  reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); need(t.challenge?.startedAt, 409, 'This team has not started.'); need(norm(b.reason), 422, 'A reason is required and is recorded in the audit log.');
  const mins = Number(b.minutes); need(mins > 0 && mins <= 24 * 60, 422, 'Minutes must be between 1 and 1440.');
  const st = challengeState(t);
  if (b.action === 'extend') { need(st === 'running', 409, 'Only a running challenge can be extended. Use Reopen for an ended one.'); t.challenge.endsAt = iso(+new Date(t.challenge.endsAt) + mins * MIN); }
  else if (b.action === 'reopen') { need(st === 'ended', 409, 'Only ended challenges can be reopened.'); t.challenge.endsAt = iso(now() + mins * MIN); }
  else need(false, 422, 'Unknown action.');
  t.challenge.events.push({ type: b.action, at: iso(now()), minutes: mins, reason: norm(b.reason), by: 'admin' });
  t.history.push({ at: iso(now()), by: 'admin', action: `Challenge ${b.action} +${mins}m`, note: norm(b.reason), notify: true, title: b.action === 'reopen' ? 'Challenge reopened' : 'Challenge extended' });
  logAudit(`Challenge ${b.action}`, t.name, `${mins} min — ${norm(b.reason)}`); return teamAdminView(t);
});
route('GET', '/admin/teams/:id/github', ({ h, params }) => { reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); return ghView(t); });
route('GET', '/admin/teams/:id/ai-analysis', ({ h, params }) => { reqAdmin(h); return db.aiReports.filter((r) => r.teamId === params.id).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)); });
route('POST', '/admin/teams/:id/ai-analysis', ({ h, params }) => {
  reqAdmin(h); const t = db.teams.find((x) => x.id === params.id); need(t, 404, 'Team not found.'); need(t.repoUrl, 409, 'This team has not connected a repository.');
  const g = ghView(t); const authors = [...new Set(g.commits.map((c) => c.author))];
  const rep = { id: uid('rep'), teamId: t.id, createdAt: iso(now()), version: db.aiReports.filter((r) => r.teamId === t.id).length + 1, model: 'MOCK — no model was called',
    coverage: { filesListed: g.files.length, filesInspected: 0, batches: 0, batchSize: 25, skipped: g.files.map((f) => f.path), note: 'The mock layer cannot call GroqCloud, so no file contents were read.' },
    observed: [`${g.commits.length} commits are recorded from ${authors.length} author(s).`, `${g.branches.length} branch(es) are known; ${g.files.length} changed file(s) are listed.`, g.latestActivityAt ? `Latest recorded commit: ${fmtDateTime(g.latestActivityAt)}.` : 'No commit activity has been synced yet.'],
    inferred: [], limitations: ['Mock report: no source code was analysed.', 'The real backend runs this through GroqCloud with the key kept in server environment variables, reads files in batches, and reports coverage honestly.', 'This report supports manual evaluation only; it does not rank or score teams.'] };
  db.aiReports.push(rep); logAudit('AI analysis requested', t.name, 'mock'); return rep;
});

/* executives */
route('GET', '/admin/executives', ({ h }) => { reqAdmin(h); return scoped(db.executives, edFor(h)).sort((a, b) => a.order - b.order); });
route('POST', '/admin/executives', ({ h, body: b }) => { reqAdmin(h); const ed = edFor(h); need(norm(b.name) && isEmail(b.email), 422, 'Name and a valid email are required.'); need(db.clubs.some((c) => c.id === b.clubId) && db.designations.some((d) => d.id === b.designationId), 422, 'Choose a club and designation.'); const e = { id: uid('exec'), editionId: ed.id, name: upperName(b.name), email: norm(b.email).toLowerCase(), photo: b.photo?.dataUrl || b.photo || null, clubId: b.clubId, designationId: b.designationId, year: norm(b.year), section: norm(b.section), status: 'approved', visible: true, order: 999, appliedAt: iso(now()), reviewedAt: iso(now()) }; db.executives.push(e); logAudit('Executive added', e.name); return e; });
route('PUT', '/admin/executives/:id', ({ h, params, body: b }) => { reqAdmin(h); const e = db.executives.find((x) => x.id === params.id); need(e, 404, 'Executive not found.'); for (const k of ['clubId', 'designationId', 'year', 'section', 'visible', 'order']) if (k in b) e[k] = b[k]; if ('name' in b) e.name = upperName(b.name); if ('photo' in b && b.photo) e.photo = b.photo.dataUrl || b.photo; logAudit('Executive updated', e.name); return e; });
route('POST', '/admin/executives/reorder', ({ h, body: b }) => { reqAdmin(h); (b.ids || []).forEach((id, i) => { const e = db.executives.find((x) => x.id === id); if (e) e.order = i + 1; }); return {}; });
route('POST', '/admin/executives/:id/decision', ({ h, params, body: b }) => { reqAdmin(h); const e = db.executives.find((x) => x.id === params.id); need(e, 404, 'Executive not found.'); if (b.decision === 'approve') { e.status = 'approved'; e.reviewedAt = iso(now()); } else { need(norm(b.reason), 422, 'A reason is required.'); e.status = 'rejected'; e.reason = norm(b.reason); e.reviewedAt = iso(now()); } logAudit(`Executive ${b.decision}d`, e.name, norm(b.reason)); return e; });
route('DELETE', '/admin/executives/:id', ({ h, params }) => { reqAdmin(h); const e = db.executives.find((x) => x.id === params.id); need(e, 404, 'Executive not found.'); const mids = db.mentors.filter((m) => m.executiveId === e.id).map((m) => m.id); db.teams.forEach((t) => { if (mids.includes(t.mentorId)) t.mentorId = null; }); db.mentors = db.mentors.filter((m) => m.executiveId !== e.id); db.committeeMembers = db.committeeMembers.filter((m) => m.executiveId !== e.id); db.executives = db.executives.filter((x) => x.id !== e.id); logAudit('Executive deleted', e.name); return {}; });

/* generic collections */
const COLS = {
  domains: { scoped: true, req: ['name'], uses: (id) => db.problems.some((p) => p.domainId === id) || db.teams.some((t) => t.domainId === id) },
  problems: { scoped: true, req: ['title', 'domainId'], uses: (id) => db.teams.some((t) => t.problemSelection?.problemId === id) },
  timeline: { scoped: true, req: ['title', 'startAt'] }, faqs: { scoped: true, req: ['question', 'answer'] }, results: { scoped: true, req: ['title', 'rank'] },
  committees: { scoped: true, req: ['name'], cascade: (id) => { db.committeeMembers = db.committeeMembers.filter((m) => m.committeeId !== id); } },
  committeeMembers: { scoped: true, req: ['committeeId', 'executiveId'] }, mentors: { scoped: true, req: ['executiveId'], cascade: (id) => db.teams.forEach((t) => { if (t.mentorId === id) t.mentorId = null; }) },
  faculty: { scoped: true, req: ['name'] }, clubs: { scoped: false, req: ['name'], uses: (id) => db.executives.some((e) => e.clubId === id) }, designations: { scoped: false, req: ['name'], uses: (id) => db.executives.some((e) => e.designationId === id) },
};
const colOf = (n) => { const c = COLS[n]; need(c, 404, 'Unknown collection.'); return c; };
route('GET', '/admin/c/:name', ({ h, params }) => { reqAdmin(h); const c = colOf(params.name); const all = db[params.name]; return c.scoped ? scoped(all, edFor(h)) : all; });
route('POST', '/admin/c/:name', ({ h, params, body: b }) => {
  reqAdmin(h); const c = colOf(params.name); for (const k of c.req) need(b[k] !== undefined && b[k] !== null && String(b[k]).trim() !== '', 422, `${k} is required.`);
  if (params.name === 'mentors') { need(db.executives.some((e) => e.id === b.executiveId && e.status === 'approved'), 422, 'Mentors must be approved executives.'); need(!db.mentors.some((m) => m.executiveId === b.executiveId && m.editionId === edFor(h).id), 409, 'Already a mentor.'); }
  const rec = { ...b, id: uid(params.name.slice(0, 3)) }; if (c.scoped) rec.editionId = edFor(h).id;
  if (params.name === 'domains') { rec.slug = rec.slug || norm(rec.name).toLowerCase().replace(/[^a-z0-9]+/g, '-'); rec.order = rec.order ?? scoped(db.domains, edFor(h)).length + 1; rec.visible = rec.visible !== false; }
  if (params.name === 'timeline') { rec.status = rec.status || 'scheduled'; rec.updatedAt = iso(now()); }
  db[params.name].push(rec); logAudit('Created ' + params.name.replace(/s$/, ''), rec.name || rec.title || rec.question || rec.id); return rec;
});
route('PUT', '/admin/c/:name/:id', ({ h, params, body: b }) => {
  reqAdmin(h); colOf(params.name); const rec = db[params.name].find((x) => x.id === params.id); need(rec, 404, 'Record not found.');
  const before = params.name === 'timeline' ? { s: rec.startAt, st: rec.status } : null;
  for (const k of Object.keys(b)) if (!['id', 'editionId'].includes(k)) rec[k] = b[k];
  if (before) { rec.updatedAt = iso(now()); if (b.startAt && b.startAt !== before.s && rec.status !== 'cancelled') rec.status = 'rescheduled'; }
  logAudit('Updated ' + params.name.replace(/s$/, ''), rec.name || rec.title || rec.question || rec.id); return rec;
});
route('DELETE', '/admin/c/:name/:id', ({ h, params }) => {
  reqAdmin(h); const c = colOf(params.name); const rec = db[params.name].find((x) => x.id === params.id); need(rec, 404, 'Record not found.');
  need(!(c.uses && c.uses(rec.id)), 409, 'This record is in use and cannot be deleted. Hide or unpublish it instead.');
  c.cascade && c.cascade(rec.id); db[params.name] = db[params.name].filter((x) => x.id !== rec.id); logAudit('Deleted ' + params.name.replace(/s$/, ''), rec.name || rec.title || rec.question || rec.id); return {};
});
