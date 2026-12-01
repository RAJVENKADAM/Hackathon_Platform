/* Generates the thin HTML shells. All content is rendered from the API by assets/js/*.js.
   Run: node tools/build-pages.js   (outputs are committed; re-run only when adding pages) */
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, '..');
const CORE = ['config', 'app', 'icons', 'mock-backend', 'api', 'theme', 'navigation'];
const pub = [['index', 'home', 'Home'], ['timeline', 'timeline', 'Timeline'], ['problem-statements', 'problems', 'Problem statements'], ['about', 'about', 'About'], ['organisers', 'organisers', 'Organisers'], ['our-team', 'our-team', 'Our team'], ['faq', 'faq', 'FAQ'], ['contact', 'contact', 'Contact']];
const reg = [['index', 'reg-index', 'Register'], ['leader', 'reg-leader', 'Team leader registration'], ['member', 'reg-member', 'Join a team'], ['executive', 'reg-executive', 'Executive registration']];
const par = [['login', 'p-login', 'Sign in', 'auth'], ['dashboard', 'dashboard', 'Dashboard'], ['team', 'team', 'Team workspace'], ['github-activity', 'github-activity', 'GitHub activity'], ['challenge', 'challenge', 'Challenge']];
const adm = [['login', 'a-login', 'Admin sign in', 'auth'], ...['dashboard', 'editions', 'event-editor', 'registrations', 'teams', 'domains', 'problems', 'timeline', 'executives', 'committees', 'mentors', 'github-review', 'reviews', 'content', 'settings', 'audit'].map((p) => [p, p, p.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())])];
const css = { public: ['global', 'components', 'public'], register: ['global', 'components', 'public', 'registration'], participant: ['global', 'components', 'participant'], admin: ['global', 'components', 'participant', 'admin'], 'auth-participant': ['global', 'components', 'public', 'participant'], 'auth-admin': ['global', 'components', 'public', 'participant', 'admin'] };
const js = { public: 'public', register: 'registration', participant: 'participant', admin: 'admin', 'auth-participant': 'participant', 'auth-admin': 'admin' };
function page(dir, file, key, title, kind, area) {
  const root = dir ? '../' : '', cssKey = kind === 'auth' ? 'auth-' + area : area, scope = kind === 'auth' ? 'auth' : area;
  const shell = scope === 'participant' || scope === 'admin'
    ? `<div class="app-shell"><aside id="hx-side" class="app-side"></aside><div class="app-main"><header id="hx-header" class="app-top"></header><main id="main" tabindex="-1"></main></div></div>`
    : scope === 'auth' ? `<header id="hx-header" class="site-header"></header>\n<main id="main" tabindex="-1"></main>`
    : `<div id="hx-announce" class="announce" hidden></div>\n<header id="hx-header" class="site-header"></header>\n<main id="main" tabindex="-1"></main>\n<footer id="hx-footer" class="site-footer"></footer>`;
  const authAttr = (area === 'participant' || area === 'admin') && kind !== 'auth' ? ` data-auth="${area}"` : '';
  const robots = area === 'admin' || area === 'participant' ? '<meta name="robots" content="noindex,nofollow">\n' : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="theme-color" content="#ffffff">
${robots}<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M0 0h25l7 7v25H0z' fill='%231b46f5'/%3E%3C/svg%3E">
<script>try{var t=localStorage.getItem('hx.theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Hanken+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap">
${css[cssKey].map((c) => `<link rel="stylesheet" href="${root}assets/css/${c}.css">`).join('\n')}
</head>
<body data-scope="${scope}" data-page="${key}" data-root="${root}"${authAttr}>
<a class="skip" href="#main">Skip to content</a>
${shell}
<div id="hx-layer"></div>
<noscript><p style="padding:2rem">This site requires JavaScript.</p></noscript>
${[...CORE, js[cssKey]].map((s) => `<script src="${root}assets/js/${s}.js"></script>`).join('\n')}
<script>HX.boot()</script>
</body>
</html>
`;
}
const write = (dir, file, html) => { fs.mkdirSync(path.join(out, dir), { recursive: true }); fs.writeFileSync(path.join(out, dir, file + '.html'), html); };
pub.forEach(([f, k, t]) => write('', f, page('', f, k, t, '', 'public')));
reg.forEach(([f, k, t]) => write('register', f, page('register', f, k, t, '', 'register')));
par.forEach(([f, k, t, kind]) => write('participant', f, page('participant', f, k, t, kind, 'participant')));
adm.forEach(([f, k, t, kind]) => write('admin', f, page('admin', f, k, t, kind, 'admin')));
console.log('pages:', pub.length + reg.length + par.length + adm.length);
