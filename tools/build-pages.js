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
  ["faq", "faq", "FAQ"],
  ["contact", "contact", "Contact"],
];
const reg = [
  ["index", "reg-index", "Register"],
  ["leader", "reg-leader", "Team leader registration"],
  ["member", "reg-member", "Join a team"],
];
const par = [
  ["login", "p-login", "Sign in", "auth"],
  ["dashboard", "dashboard", "Dashboard"],
  ["team", "team", "Team workspace"],
  ["bidding", "bidding", "Bidding / Problem Statements"],
  ["problems", "problems", "Problem statements"],
  ["timeline", "timeline", "Timeline"],
  ["github-activity", "github-activity", "GitHub activity"],
  ["challenge", "challenge", "Challenge"],
];
const adm = [
  "dashboard",
  "event-editor",
  "registrations",
  "teams",
  "domains",
  "problems",
  "timeline",
  "content",
  "settings",
  "github-monitor",
  "bidding",
].map((p) => [
  p,
  p,
  p === "github-monitor"
    ? "GitHub monitor"
    : p.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()),
]);
const SEO = {
  home: {
    title: "KQuest 2027 Hackathon | KIOT, Salem, Tamil Nadu",
    description:
      "Join KQuest 2027, a 24-hour student hackathon at Knowledge Institute of Technology (KIOT) in Salem, Tamil Nadu, featuring innovation challenges, prizes and team-based project development.",
    canonical: "/",
    heading: "KQuest 2027 — KIOT Hackathon, Salem, Tamil Nadu",
    intro:
      "Initiated by KIOT's Department of Information Technology with Techtastic and the IEEE CIS Student Chapter, KQuest is a 24-hour hackathon in Salem where student teams turn ideas into working solutions.",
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
    title: "About KQuest 2027 | KIOT Hackathon in Salem",
    description:
      "Learn about KQuest 2027 at Knowledge Institute of Technology in Salem, including eligibility, team registration, 24-hour development, project judging and participation guidelines.",
    canonical: "/about.html",
    heading: "About KQuest 2027 — KIOT Hackathon, Salem, Tamil Nadu",
    intro:
      "KQuest brings students together to explore real-world challenges and build working solutions through collaboration, creativity and hands-on learning.",
  },
  faq: {
    title: "KQuest 2027 FAQs | KIOT Hackathon, Salem",
    description:
      "Read KQuest 2027 answers about eligibility, team registration, the ₹350 fee, accommodation support, refreshments, problem statements, submissions, judging and the 24-hour challenge.",
    canonical: "/faq.html",
    heading: "KQuest 2027 — KIOT Hackathon FAQs, Salem, Tamil Nadu",
    intro:
      "Answers to common questions about joining KQuest, registering a team, the challenge format and event requirements.",
  },
  contact: {
    title: "Contact KQuest 2027 | KIOT, Salem, Tamil Nadu",
    description:
      "Contact the KQuest 2027 organising team at Knowledge Institute of Technology in Salem for reliable help with team registration, accommodation and event information.",
    canonical: "/contact.html",
    heading: "Contact KQuest 2027 — KIOT Organisers, Salem, Tamil Nadu",
    intro:
      "Use the official contact details published on this page for questions about KQuest registration and event information.",
  },
  "reg-index": {
    title: "Register for KQuest 2027 | KIOT Hackathon Salem",
    description:
      "Register a team for KQuest 2027 at Knowledge Institute of Technology, Salem. Complete the leader application, add your roster and submit the ₹350 per-person fee details.",
    canonical: "/register/",
    heading: "KQuest 2027 — KIOT Team Registration, Salem, Tamil Nadu",
    intro: "Team leaders complete the application and add the full team roster.",
  },
  "reg-leader": {
    title: "KQuest 2027 Team Registration | KIOT, Salem",
    description:
      "Create a KQuest 2027 team at Knowledge Institute of Technology in Salem. Submit leader details, the full roster and the ₹350 per-person registration payment reference.",
    canonical: "/register/leader.html",
    heading: "KQuest 2027 — KIOT Team Leader Registration, Salem",
    intro: "Create your team profile and submit registration details for organiser review.",
  },
  "reg-member": {
    title: "Join a KQuest 2027 Team | KIOT, Salem",
    description:
      "Join an existing KQuest 2027 team at Knowledge Institute of Technology in Salem using the team invitation details shared by your team leader.",
    canonical: "/register/member.html",
    heading: "KQuest 2027 — Join a KIOT Team in Salem, Tamil Nadu",
    intro: "Use the team invitation details shared by your team leader.",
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
  const extra =
    seo.canonical === "/"
      ? `<section class="section" aria-labelledby="event-overview">
  <div class="container">
    <h2 id="event-overview">24-hour college hackathon in Salem</h2>
    <p>KQuest 2027 is a team-based student innovation challenge hosted at Knowledge Institute of Technology (KIOT), with a ₹16,000 prize pool, ₹350 registration fee per participant and refreshments for all participants.</p>
  </div>
</section>`
      : seo.canonical === "/faq.html"
        ? `<section class="section" aria-labelledby="faq-overview">
  <div class="container-sm">
    <h2 id="faq-overview">KQuest 2027 participation questions</h2>
    <article><h3>Is there a registration fee?</h3><p>The registration fee is ₹350 per participant. Food expenses are not included. Preferred food ordering support and separate accommodation coordination for boys and girls are available through the support team, subject to availability.</p></article>
    <article><h3>Are refreshments included?</h3><p>Refreshments will be provided for all participants with no separate registration charge.</p></article>
    <article><h3>How do teams register?</h3><p>The team leader completes the online form, adds the full roster, submits the payment reference and waits for organiser verification.</p></article>
  </div>
</section>`
        : "";
  return `<section class="page-intro">
  <div class="container">
    <span class="eyebrow">KQuest · KIOT Hackathon</span>
    <h1>${escapeHtml(seo.heading)}</h1>
    <p class="lede">${escapeHtml(seo.intro)}</p>
${links ? `<div class="section">${links}</div>` : ""}
  </div>
</section>${extra}`;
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
    : `<meta name="robots" content="index, follow">\n`;
  const seoMetadata = seo
    ? `<meta name="description" content="${escapeHtml(seo.description)}">
<link rel="canonical" href="${seo.canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="KQuest">
<meta property="og:title" content="${escapeHtml(seo.title)}">
<meta property="og:description" content="${escapeHtml(seo.description)}">
<meta property="og:url" content="${seo.canonical}">
<meta property="og:image" content="/assets/images/branding/logo.png">
<meta property="og:locale" content="en_IN">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(seo.title)}">
<meta name="twitter:description" content="${escapeHtml(seo.description)}">
<meta name="twitter:image" content="/assets/images/branding/logo.png">
`
    : "";
  const eventSchema =
    key === "home"
      ? `<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Event",
  name: "KQuest 2027 — KIOT Hackathon",
  description:
    "A 24-hour student hackathon hosted at Knowledge Institute of Technology (KIOT) in Salem, Tamil Nadu.",
  startDate: "2027-02-04T09:00:00+05:30",
  endDate: "2027-02-05T09:00:00+05:30",
  eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
  eventStatus: "https://schema.org/EventScheduled",
  location: {
    "@type": "Place",
    name: "Knowledge Institute of Technology (KIOT)",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Kakapalayam",
      addressLocality: "Salem",
      addressRegion: "Tamil Nadu",
      postalCode: "637504",
      addressCountry: "IN",
    },
  },
  organizer: {
    "@type": "Organization",
    name: "KIOT Department of Information Technology",
    url: "https://www.kiot.ac.in/",
  },
  offers: {
    "@type": "Offer",
    name: "KQuest 2027 team registration",
    price: "350",
    priceCurrency: "INR",
    availability: "https://schema.org/InStock",
    url: "/register/leader.html",
  },
}, null, 2)}
</script>
`
      : "";
  const faqSchema =
    key === "faq"
      ? `<script type="application/ld+json">
${JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "Is there a registration fee?",
      acceptedAnswer: {
        "@type": "Answer",
        text:
          "The registration fee is ₹350 per participant. Food expenses are not included. Preferred food ordering support and separate accommodation coordination for boys and girls are available through the support team, subject to availability.",
      },
    },
    {
      "@type": "Question",
      name: "Are refreshments included?",
      acceptedAnswer: {
        "@type": "Answer",
        text:
          "Refreshments are provided for all participants with no separate registration charge.",
      },
    },
    {
      "@type": "Question",
      name: "How do teams register?",
      acceptedAnswer: {
        "@type": "Answer",
        text:
          "The team leader completes the online form, adds the full roster, submits the payment reference and waits for organiser verification.",
      },
    },
  ],
}, null, 2)}
</script>
`
      : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
${seoMetadata}${eventSchema}${faqSchema}<meta name="theme-color" content="#ffffff">
${robots}<link rel="icon" type="image/png" href="${root}assets/images/branding/logo.png">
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
  write("manage_portal_kquest", file, page("admin", key, title, kind, "admin")),
);
write("manage_portal_kquest", "login", page("admin", "p-admin-login", "Admin sign in", "auth", "participant"));
console.log("pages:", pub.length + reg.length + par.length + adm.length + 1);
