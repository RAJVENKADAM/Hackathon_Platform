/* Generates the thin HTML shells. All content is rendered from the API by assets/js/*.js.
   Run: node tools/build-pages.js   (outputs are committed; re-run only when adding pages) */
const fs = require("fs"), path = require("path");
const out = path.join(__dirname, "..");
const CORE = ["config", "app", "icons", "mock-backend", "api", "theme", "navigation"];
const pub = [
  ["index", "home", "Home"],
  ["timeline", "timeline", "Timeline"],
  ["problem-statements", "problems", "Problem statements"],
  ["about", "about", "About"],
  ["organisers", "organisers", "Organisers"],
  ["our-team", "our-team", "Our team"],
  ["faq", "faq", "FAQ"],
  ["contact", "contact", "Contact"],
];
const reg = [
  ["index", "reg-index", "Register"],
  ["leader", "reg-leader", "Team leader registration"],
  ["member", "reg-member", "Join a team"],
  ["executive", "reg-executive", "Executive registration"],
];
const par = [
  ["login", "p-login", "Sign in", "auth"],
  ["dashboard", "dashboard", "Dashboard"],
  ["team", "team", "Team workspace"],
  ["problems", "problems", "Problem statements"],
  ["timeline", "timeline", "Timeline"],
  ["github-activity", "github-activity", "GitHub activity"],
  ["challenge", "challenge", "Challenge"],
  ["members-dashboard", "members-dashboard", "Members Dashboard", "", "executive"],
];
const adm = [
  "dashboard",
  "editions",
  "event-editor",
  "registrations",
  "teams",
  "domains",
  "problems",
  "timeline",
  "executives",
  "committees",
  "mentors",
  "github-review",
  "reviews",
  "content",
  "settings",
  "audit",
].map((p) => [
  p,
  p,
  p.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()),
]);
const SEO = {
  home: {
    title: "KQuest KIOT Hackathon | 24-Hour Student Innovation Challenge",
    description:
      "Join KQuest, the 24-hour student hackathon hosted by Knowledge Institute of Technology (KIOT). Explore challenge domains and register your team; approved teams receive workspace access.",
    canonical: "/",
    heading: "KQuest: KIOT Student Hackathon",
    intro:
      "KQuest is a 24-hour student hackathon hosted by Knowledge Institute of Technology (KIOT). Explore challenge areas and team registration; approved teams receive workspace access.",
  },
  timeline: {
    title: "KQuest Team Workspace Schedule | KIOT Hackathon",
    description:
      "Approved KQuest teams can view the event schedule and published milestones in their private workspace.",
    canonical: "/participant/timeline.html",
    heading: "KQuest Hackathon Schedule",
    intro:
      "Check the latest published dates and milestones for KQuest, the Knowledge Institute of Technology student hackathon.",
  },
  problems: {
    title: "KQuest Team Workspace Problem Statements | KIOT Hackathon",
    description:
      "Approved KQuest teams can explore released problem statements in their private workspace.",
    canonical: "/participant/problems.html",
    heading: "KQuest Hackathon Problem Statements",
    intro:
      "Browse the challenge areas and problem statements published for KQuest. New statements appear here when organisers release them.",
  },
  about: {
    title: "About KQuest | KIOT Student Hackathon",
    description:
      "Learn how the KQuest KIOT hackathon works, including the 24-hour challenge, student eligibility, team registration, project submissions and judging.",
    canonical: "/about.html",
    heading: "About the KQuest KIOT Hackathon",
    intro:
      "KQuest brings students together to explore real-world challenges and build working solutions through collaboration, creativity and hands-on learning.",
  },
  organisers: {
    title: "KQuest Organisers | Knowledge Institute of Technology Hackathon",
    description:
      "Meet the faculty and committees organising KQuest, the student hackathon hosted by Knowledge Institute of Technology (KIOT).",
    canonical: "/organisers.html",
    heading: "KQuest Hackathon Organisers",
    intro:
      "Meet the organisers and committees supporting the KQuest student hackathon at Knowledge Institute of Technology.",
  },
  "our-team": {
    title: "Meet the KQuest Team | KIOT Hackathon",
    description:
      "Meet the student and faculty team behind KQuest at Knowledge Institute of Technology, and learn who supports the hackathon.",
    canonical: "/our-team.html",
    heading: "Meet the KQuest Organising Team",
    intro:
      "Get to know the people working behind the scenes to organise KQuest and support participating teams.",
  },
  faq: {
    title: "KQuest Hackathon FAQs | KIOT Registration and Rules",
    description:
      "Find answers about KQuest hackathon eligibility, team registration, fees, problem statements, the 24-hour challenge, submissions and judging.",
    canonical: "/faq.html",
    heading: "KQuest Hackathon FAQs",
    intro:
      "Answers to common questions about joining KQuest, registering a team, the challenge format and event requirements.",
  },
  contact: {
    title: "Contact KQuest Organisers | KIOT Hackathon",
    description:
      "Contact the KQuest organisers at Knowledge Institute of Technology for help with hackathon registration and event information.",
    canonical: "/contact.html",
    heading: "Contact the KQuest Organisers",
    intro:
      "Use the official contact details published on this page for questions about KQuest registration and event information.",
  },
  "reg-index": {
    title: "Register your team for KQuest | KIOT Hackathon",
    description:
      "Register your KQuest KIOT hackathon team. Team leaders complete the application and add their full team roster.",
    canonical: "/register/",
    heading: "Register for KQuest",
    intro: "Team leaders complete the application and add the full team roster.",
  },
};
const css = {
  public: ["global", "components", "public"],
  register: ["global", "components", "public", "registration"],
  participant: ["global", "components", "participant"],
  admin: ["global", "components", "participant", "admin"],
  "auth-participant": ["global", "components", "public", "participant"],
};
const js = {
  public: "public",
  register: "registration",
  participant: "participant",
  admin: "admin",
  "auth-participant": "participant",
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function fallbackMarkup(seo, root) {
  if (!seo) return "";
  const links =
    seo.canonical === "/"
      ? `<nav class="row" aria-label="Explore KQuest">
  <a class="btn btn-primary" href="${root}about.html">About the event</a>
  <a class="btn btn-ghost" href="${root}register/leader.html">Register</a>
</nav>`
      : "";
  return `<section class="page-intro">
  <div class="container">
    <span class="eyebrow">KQuest · KIOT Hackathon</span>
    <h1>${escapeHtml(seo.heading)}</h1>
    <p class="lede">${escapeHtml(seo.intro)}</p>
${links ? `<div class="section">${links}</div>` : ""}
  </div>
</section>`;
}

function page(dir, key, title, kind, area, authRole) {
  const root = dir ? "../" : "";
  const seo = area === "admin" ? null : SEO[key];
  const pageTitle = seo ? seo.title : title;
  const cssKey = kind === "auth" ? "auth-" + area : area;
  const scope = kind === "auth" ? "auth" : area;
  const protectedContentPage =
    scope === "participant" && (key === "timeline" || key === "problems");
  const pageCss = css[cssKey].concat(protectedContentPage ? ["public"] : []);
  const pageJs = [...CORE, js[cssKey], ...(protectedContentPage ? ["public"] : [])];
  const fallback = fallbackMarkup(seo, root);
  const shell =
    scope === "participant" || scope === "admin"
      ? `<div class="app-shell"><aside id="hx-side" class="app-side"></aside><div class="app-main"><header id="hx-header" class="app-top"></header><main id="main" tabindex="-1"></main></div></div>`
      : scope === "auth"
        ? `<header id="hx-header" class="site-header"></header>\n<main id="main" tabindex="-1"></main>`
        : `<div id="hx-announce" class="announce" hidden></div>\n<header id="hx-header" class="site-header"></header>\n<main id="main" tabindex="-1">${fallback}</main>\n<footer id="hx-footer" class="site-footer"></footer>`;
  const authAttr =
    (area === "participant" || area === "admin") && kind !== "auth"
      ? ` data-auth="${authRole || area}"`
      : "";
  const noindex =
    area === "admin" || area === "participant" || key === "timeline" || key === "problems"
      ? "noindex,nofollow"
      : area === "register" && key !== "reg-index"
        ? "noindex,follow"
        : "";
  const robots = noindex
    ? `<meta name="robots" content="${noindex}">\n`
    : "";
  const seoMetadata = seo
    ? `<meta name="description" content="${escapeHtml(seo.description)}">
<link rel="canonical" href="${seo.canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="KQuest">
<meta property="og:title" content="${escapeHtml(seo.title)}">
<meta property="og:description" content="${escapeHtml(seo.description)}">
<meta property="og:url" content="${seo.canonical}">
<meta property="og:locale" content="en_IN">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${escapeHtml(seo.title)}">
<meta name="twitter:description" content="${escapeHtml(seo.description)}">
`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
${seoMetadata}<meta name="theme-color" content="#ffffff">
${robots}<link rel="icon" type="image/svg+xml" href="${root}assets/favicon.svg">
<script>try{var t=localStorage.getItem('hx.theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Hanken+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap">
${pageCss.map((c) => `<link rel="stylesheet" href="${root}assets/css/${c}.css">`).join("\n")}
</head>
<body data-scope="${scope}" data-page="${key}" data-root="${root}"${authAttr}>
<a class="skip" href="#main">Skip to content</a>
${shell}
<div id="hx-layer"></div>
<noscript><p style="padding:2rem">This site requires JavaScript.</p></noscript>
${pageJs.map((s) => `<script src="${root}assets/js/${s}.js"></script>`).join("\n")}
<script>HX.boot()</script>
</body>
</html>
`;
}

const write = (dir, file, html) => {
  fs.mkdirSync(path.join(out, dir), { recursive: true });
  fs.writeFileSync(path.join(out, dir, file + ".html"), html);
};
pub.forEach(([file, key, title]) =>
  write("", file, page("", key, title, "", "public")),
);
reg.forEach(([file, key, title]) =>
  write("register", file, page("register", key, title, "", "register")),
);
par.forEach(([file, key, title, kind, authRole]) =>
  write(
    "participant",
    file,
    page("participant", key, title, kind, "participant", authRole),
  ),
);
adm.forEach(([file, key, title, kind]) =>
  write("admin", file, page("admin", key, title, kind, "admin")),
);
write("admin", "login", page("admin", "p-admin-login", "Admin sign in", "auth", "participant"));
write("executive", "login", page("executive", "p-executive-login", "Executive sign in", "auth", "participant"));
write("executive", "register", page("executive", "reg-executive", "Executive registration", "", "register"));
console.log("pages:", pub.length + reg.length + par.length + adm.length + 3);
