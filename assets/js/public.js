/* public.js — public marketing pages. */
(function (HX) {
  "use strict";
  const { html, raw, icon, $, $$ } = HX;
  const P = HX.pages;
  if (document.body.dataset.scope === "public") {
    let visitorId;
    try {
      visitorId = localStorage.getItem("hx.visitor.id");
      if (!/^[a-f0-9]{64}$/.test(visitorId || "")) {
        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        visitorId = Array.from(bytes, (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        localStorage.setItem("hx.visitor.id", visitorId);
      }
    } catch (error) {
      console.warn("[visitors] Could not persist a unique visitor ID.", error);
    }
    if (visitorId)
      HX.api
        .post("/public/visit", { visitorId })
        .catch((error) =>
          console.warn("[visitors] Could not record this visit.", error),
        );
  }
  const reg = () => HX.url("register/leader.html");
  const dur = () => 24;
  const FAQS = [
    { q: "Who can participate in the hackathon?", a: "The hackathon is open to eligible students from recognised colleges and institutions. Please refer to the eligibility guidelines for complete details." },
    { q: "Can students from different colleges form a team?", a: "Yes. Students from different colleges may form a team, subject to the team size and eligibility requirements." },
    { q: "What is the permitted team size?", a: "Teams must contain the minimum and maximum number of members specified in the event guidelines." },
    { q: "Is individual participation allowed?", a: "Participation is team-based. Students must register as part of an eligible team." },
    { q: "How do I register my team?", a: "The team leader completes the online registration form, adds the full roster, provides the required payment details, and submits the application for verification." },
    { q: "Is there a registration fee?", a: "The registration fee is calculated per participant. The applicable fee and payment instructions are available on the registration page." },
    { q: "How is the registration fee paid?", a: "Payment is made through the official UPI or bank details provided during registration. No online payment gateway is used." },
    { q: "How does our team get workspace access?", a: "The organisers review the application and notify the team leader when it is approved. The leader can then sign in with the account created during registration." },
    { q: "Do team members need separate accounts?", a: "No. The team leader submits the complete roster. Only the leader signs in to the team workspace." },
    { q: "Can I change my team after registration?", a: "Team changes are subject to approval by the organising committee. Please contact the organisers if a correction or change is required." },
    { q: "Where can approved teams view the schedule and problem statements?", a: "Sign in to the team workspace after your application is approved. The workspace shows the published schedule and available problem statements." },
    { q: "Can we choose our own problem statement?", a: "Teams in the Open Innovation track may propose their own problem, subject to the Open Innovation guidelines and event requirements." },
    { q: "When does our 24-hour hackathon begin?", a: "Your team's 24-hour challenge begins when the team leader clicks Start Hackathon on the official platform." },
    { q: "Will our timer continue if we close the website?", a: "Yes. The challenge timer is maintained by the server and continues even if you close your browser or lose your internet connection." },
    { q: "Do we need to create a GitHub repository?", a: "Yes. Each team must create and connect its own public GitHub repository for the project. Private repositories are not supported." },
    { q: "What should we submit at the end of the hackathon?", a: "Teams must submit their project title, description, hosted project link, and GitHub repository link. Additional demo materials may be requested through the submission page." },
    { q: "How will projects be evaluated?", a: "Projects will be evaluated manually by the evaluation panel based on innovation, technical implementation, functionality, relevance, feasibility, and presentation." },
    { q: "Will participation certificates be provided?", a: "Certificate details will be announced by the organisers through the official website." },
    { q: "How can I contact the organisers?", a: "For registration or event-related queries, please use the official contact details published on the website." },
  ];
  const pageHead = (eyebrow, title, text) =>
    html`<header class="page-intro">
      <div class="container">
        <span class="eyebrow">${eyebrow}</span>
        <h1>${title}</h1>
        ${text ? html`<p class="lede">${text}</p>` : ""}
      </div>
    </header>`;
  const comingSoon = () =>
    html`<section class="section">
      <div class="container-sm">
        ${HX.empty({
          icon: "flag",
          title: "The next edition has not been announced",
          text: "No published edition is available yet. Check back soon.",
        })}
      </div>
    </section>`;
  const regCta = (cls, label) => {
    const st = HX.eventState();
    return st.key === "open"
      ? html`<a class="btn btn-primary ${cls || ""}" href="${reg()}"
          >${label || "Register your team"}
          ${icon("arrow-right", { size: 18 })}</a
        >`
      : html`<a
          class="btn btn-ghost ${cls || ""}"
          href="${HX.url("contact.html")}"
          >${st.label} — contact organisers</a
        >`;
  };
  /* =============================== HOME =============================== */
  P.home = async ({ el }) => {
    HX.setTitle("");
    const c = HX.ed;
    if (!c) {
      HX.mount(el, comingSoon());
      return;
    }
    const domains = await HX.api.get("/public/domains");
    const faqs = FAQS;
    const st = HX.eventState(),
      name = HX.brand.name(),
      year = HX.brand.year();
    /* Put the two dates beside the title so they remain visible on small screens. */
    const dates = [
      [
        icon("calendar", { size: 16 }),
        "Hackathon date",
        c.eventDate ? HX.fmt.date(c.eventDate) : "To be announced",
      ],
      [
        icon("clock", { size: 16 }),
        "Registration deadline",
        c.registrationDeadline
          ? HX.fmt.dateTime(c.registrationDeadline)
          : "To be announced",
      ],
    ];
    const delay = (i) => raw('style="--i:' + i + '"');
    HX.mount(
      el,
      html`
        <section class="hero">
          <div class="hero-grid grid-bg" aria-hidden="true"></div>
          <div class="hero-orbit" aria-hidden="true">
            <span class="hero-orbit-track">
              <span class="hero-orbit-dot"></span>
            </span>
          </div>
          <div class="container hero-in">
            <div class="hero-meta">
              <span class="status status-${st.tone}">${st.label}</span>
            </div>
            <h1 class="hero-name">
              <span class="brand-k">K</span>Quest ${year}
            </h1>
            <p class="lede">
              A 24-hour student hackathon hosted by Knowledge Institute of
              Technology (KIOT), where teams turn ideas into working solutions.
            </p>
            <dl class="hero-dates" aria-label="Hackathon dates">
              ${dates.map(
                (d) =>
                  html`<div class="hero-date">
                    ${d[0]}
                    <dt>${d[1]}</dt>
                    <dd>${d[2]}</dd>
                  </div>`,
              )}
            </dl>
            <div class="row hero-cta">
              ${regCta("btn-lg", "Register")}
            </div>
          </div>
        </section>

        <section class="section section-alt">
          <div class="container">
            <div class="section-head reveal">
              <span class="eyebrow">Challenge domains</span>
              <h2>Explore the domains</h2>
              <p class="lede">
                Find the space where your team's skills can make a practical
                difference. Official briefs are available in the approved team
                workspace.
              </p>
            </div>
            ${domains.length
              ? html`<div class="domain-grid">
                  ${domains.map(
                    (d, i) =>
                      html`<a
                        class="domain-card reveal"
                        data-c="${d.color || "blue"}"
                        href="${HX.url(
                            "participant/problems.html",
                          )}?domain=${d.id}"
                        ${delay(i)}
                      >
                        <div class="domain-card-top">
                          <span class="domain-index">DOMAIN / ${String(i + 1).padStart(2, "0")}</span>
                          <span class="domain-icon" aria-hidden="true"
                            >${icon(d.icon || "target", { size: 22 })}</span
                          >
                        </div>
                        <div class="domain-card-body">
                          <h3>${d.name}</h3>
                          <p>${d.description || "Explore the published challenges and build a solution with your team."}</p>
                        </div>
                        <span class="domain-card-foot"
                          >${d.openInnovation
                            ? "Open innovation"
                            : d.problemCount
                              ? d.problemCount +
                                " published brief" +
                                (d.problemCount > 1 ? "s" : "")
                              : "Briefs released in workspace"}
                          ${icon("arrow-right", { size: 14 })}</span
                        >
                      </a>`,
                  )}
                </div>`
              : HX.empty({
                  icon: "target",
                  title: "Domains will appear here",
                  text: "The organisers will publish this edition's challenge domains soon.",
                })}
          </div>
        </section>

        <section class="section">
          <div class="container">
            <div class="section-head reveal">
              <span class="eyebrow">How the challenge works</span>
              <h2>Your four steps from idea to impact</h2>
            </div>
            <div class="track track-four reveal">
              ${[
                [
                  "Take your place",
                  "Register your team through the team leader. Once approved, you'll get workspace access.",
                ],
                [
                  "Claim your challenge",
                  "Choose a released problem statement in your approved workspace and make it your team's focus.",
                ],
                [
                  "Build the solution",
                  "Collaborate during the 24-hour challenge and document your progress in your public repository.",
                ],
                [
                  "Showcase & win",
                  "Present your working build, explain your decisions, and compete for the published prizes.",
                ],
              ].map(
                (s, i) =>
                  html`<div class="step">
                    <div class="step-n">0${i + 1}</div>
                    <h3>${s[0]}</h3>
                    <p>${s[1]}</p>
                  </div>`,
              )}
            </div>
          </div>
        </section>

        ${c.prize && c.prize.items && c.prize.items.length
          ? html`<section class="section band">
              <div class="container">
                <span class="eyebrow">Rewards</span>
                <h2 style="margin-top:18px;max-width:18ch">
                  ${c.prize.headline || "What the best teams take home"}
                </h2>
                <div class="prizes">
                  ${c.prize.items.map(
                    (p) =>
                      html`<div class="prize">
                        <span>${p.label}</span><b>${p.value}</b>
                      </div>`,
                  )}
                </div>
              </div>
            </section>`
          : ""}

        <section class="section">
          <div class="container orgs">
            <div class="reveal">
              <span class="eyebrow">Organised by</span>
              <h3 style="margin-top:16px">The people behind ${name}</h3>
              <p class="muted" style="margin-top:10px;font-size:.92rem">
                Institutions and student bodies that run and stand behind the
                competition.
              </p>
              <a
                class="link"
                style="display:inline-block;margin-top:14px"
                href="${HX.url("organisers.html")}"
                >About the organisers →</a
              >
            </div>
            <ul class="org-list reveal">
              ${HX.site.organisers.map(
                (o, i) =>
                  html`<li class="zig-${i % 2 ? "right" : "left"}">
                    ${o.logo
                      ? html`<img
                          class="org-logo"
                          src="${o.logo}"
                          alt="${o.name} logo"
                        />`
                      : html`<span class="org-mono"
                          >${o.short || o.name.slice(0, 3).toUpperCase()}</span
                        >`}
                    <div><b>${o.name}</b><small>${o.role}</small></div>
                  </li>`,
              )}
            </ul>
          </div>
        </section>

        <section class="section section-alt">
          <div class="container">
            <div
              class="row"
              style="justify-content:space-between;align-items:end;margin-bottom:32px"
            >
              <div class="section-head reveal" style="margin:0">
                <span class="eyebrow">FAQ</span>
                <h2>Quick answers</h2>
              </div>
              <a class="btn btn-ghost" href="${HX.url("faq.html")}"
                >All questions ${icon("arrow-right", { size: 16 })}</a
              >
            </div>
            <div class="acc">
            ${faqs.slice(0, 5).map(
              (q) =>
                html`<details>
                  <summary>${q.q}${icon("chevron-down")}</summary>
                  <div class="acc-body">${q.a}</div>
                </details>`,
            )}
            </div>
          </div>
        </section>
      `,
    );
  };

  /* =============================== TIMELINE =============================== */
  P.timeline = async ({ el }) => {
    if (HX.scope !== "participant") {
      location.replace(HX.url("participant/timeline.html"));
      return;
    }
    HX.setTitle("Timeline");
    const items = await HX.api.get("/public/timeline");
    const now = HX.now();
    const next = items.find(
      (e) =>
        e.status !== "cancelled" &&
        HX.fmt.wall(e.date, e.startTime || "00:00") > now,
    );
    HX.mount(
      el,
      html`${pageHead(
          "Timeline",
          "Every date that matters",
          "All times are shown in Indian Standard Time (Asia/Kolkata).",
        )}
        <section class="section">
          <div class="container-sm">
            ${items.length
              ? html`<div class="tl">
                  ${items.map((e) => {
                    const s = HX.fmt.wall(e.date, e.startTime || "00:00");
                    const cls =
                      e.status === "cancelled"
                        ? "is-cancelled"
                        : s < now
                          ? "is-past"
                          : e === next
                            ? "is-next"
                            : "";
                    return html`<article class="tl-item reveal ${cls}">
                      <div class="tl-date">
                        <b>${HX.fmt.day(s)}</b
                        ><span
                          >${HX.fmt.mon(s)}
                          ${new Date(s).toLocaleDateString("en-IN", {
                            timeZone: HX.cfg.timezone,
                            year: "numeric",
                          })}</span
                        ><small
                          >${new Intl.DateTimeFormat("en-IN", {
                            timeZone: HX.cfg.timezone,
                            weekday: "short",
                          }).format(s)}</small
                        >
                      </div>
                      <div class="tl-body">
                        <h3>
                          ${e.activity}
                          ${e === next
                            ? HX.badge("Up next", "info")
                            : ""}${e.status === "cancelled"
                            ? HX.badge("Cancelled", "err")
                            : e.status === "rescheduled"
                              ? HX.badge("Rescheduled", "warn")
                              : ""}
                        </h3>
                        ${e.description ? html`<p>${e.description}</p>` : ""}
                        <div class="tl-meta">
                          ${e.startTime
                            ? html`<span
                                >${icon("clock", { size: 14 })}${HX.fmt.clock12(
                                  e.startTime,
                                )}${e.endTime
                                  ? " – " + HX.fmt.clock12(e.endTime)
                                  : ""}
                                IST</span
                              >`
                            : ""}${e.venue
                            ? html`<span
                                >${icon("map-pin", {
                                  size: 14,
                                })}${e.venue}</span
                              >`
                            : ""}${e.notify
                            ? html`<span
                                >${icon("bell", { size: 14 })}Notification
                                scheduled</span
                              >`
                            : ""}
                        </div>
                      </div>
                    </article>`;
                  })}
                </div>`
              : HX.empty({
                  icon: "calendar",
                  title: "The schedule has not been published",
                  text: "The organisers will add key dates and times here. Registered participants are notified when anything changes.",
                })}
          </div>
        </section>`,
    );
  };

  /* =============================== PROBLEMS =============================== */
  P.problems = async ({ el }) => {
    if (HX.scope !== "participant") {
      location.replace(
        HX.url("participant/problems.html") + location.search,
      );
      return;
    }
    HX.setTitle("Problem statements");
    const [ds, ps] = await Promise.all([
      HX.api.get("/public/domains"),
      HX.api.get("/public/problems"),
    ]);
    let sel = HX.params().get("domain") || "all";
    const q = (v) => $(v, el);
    const draw = () => {
      const open = ds.find((d) => d.openInnovation),
        list = ps.filter((p) => sel === "all" || p.domainId === sel),
        dm = (id) => ds.find((d) => d.id === id) || {};
      HX.mount(
        $("#plist", el),
        html`${(sel === "all" || (open && sel === open.id)) && open
          ? html`<div class="callout" style="margin-bottom:32px">
              <span>${icon("lightbulb", { size: 24 })}</span>
              <div>
                <h3>${open.name}: open innovation</h3>
                <p>
                  ${open.description ||
                  (HX.ed && HX.ed.openInnovationRules) ||
                  "Teams in this domain may propose an original problem to solve."}
                </p>
              </div>
            </div>`
          : ""}
        ${list.length
          ? html`<div class="prob">
              ${list.map(
                (p, i) =>
                  html`<details
                    data-c="${dm(p.domainId).color}"
                    ${p.id === HX.params().get("open") ? raw("open") : ""}
                  >
                    <summary>
                      <span class="pn">${String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <span class="dm">${dm(p.domainId).name}</span>
                        <h3>${p.title}</h3>
                      </div>
                      ${p.locked
                        ? HX.badge("Selection locked", "warn")
                        : HX.badge(
                            p.selectedBy === "selected"
                              ? "Selected by teams"
                              : "Available",
                            p.selectedBy === "selected" ? "info" : "ok",
                          )}${icon("chevron-down")}
                    </summary>
                    <div class="prob-body">
                      <div>
                        <h4>Description</h4>
                        <p>${p.description}</p>
                      </div>
                      ${p.outcome
                        ? html`<div>
                            <h4>Expected outcome</h4>
                            <p>${p.outcome}</p>
                          </div>`
                        : ""}${p.constraints
                        ? html`<div>
                            <h4>Constraints</h4>
                            <p>${p.constraints}</p>
                          </div>`
                        : ""}${(p.attachments || []).length
                        ? html`<div style="grid-column:1/-1">
                            <h4>Attachments</h4>
                            ${p.attachments.map(
                              (a) =>
                                html`<a
                                  class="attach"
                                  href="${a.url}"
                                  target="_blank"
                                  rel="noopener"
                                  >${icon("file-text", {
                                    size: 15,
                                  })}${a.label || a.url}</a
                                >`,
                            )}
                          </div>`
                        : ""}
                    </div>
                  </details>`,
              )}
            </div>`
          : HX.empty({
              icon: "file-text",
              title: "No problem statements released",
              text:
                open && sel === open.id
                  ? "There are no predefined statements in this domain. Propose your own after your team is approved."
                  : "Official problem statements appear here at their announced release time. Unreleased statements are never shown.",
            })}`,
      );
      $$("[data-d]", el).forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.d === sel),
      );
    };
    HX.mount(
      el,
      html`${pageHead(
          "Problem statements",
          "The official briefs",
          "Only statements the organisers have formally released are listed here.",
        )}
        <section class="section" style="padding-top:40px">
          <div class="container">
            <div
              class="pills"
              role="group"
              aria-label="Filter by domain"
              style="margin-bottom:32px"
            >
              <button class="pill" data-d="all" aria-pressed="true">
                All domains</button
              >${ds.map(
                (d) =>
                  html`<button class="pill" data-d="${d.id}">
                    ${d.name}
                  </button>`,
              )}
            </div>
            <div id="plist"></div>
          </div>
        </section>`,
    );
    HX.on(el, "click", "[data-d]", (e, b) => {
      sel = b.dataset.d;
      draw();
    });
    draw();
  };

  /* =============================== ABOUT =============================== */
  P.about = async ({ el }) => {
    HX.setTitle("About");
    const organisers = (
      Array.isArray(HX.site.organisers) ? HX.site.organisers : []
    ).filter((organiser) => organiser && organiser.name);
    const list = (items) =>
      html`<ul class="checks">
        ${items.map(
          (item) =>
            html`<li>${icon("check", { size: 15 })}<span>${item}</span></li>`,
        )}
      </ul>`;
    const secs = [
      [
        "purpose",
        "Purpose",
        "Ideas made real",
        html`<p>
            KQuest is a 24-hour student hackathon hosted by Knowledge Institute
            of Technology (KIOT). It gives student teams a focused setting to
            work on practical challenges, test ideas, and build a solution they
            can demonstrate.
          </p>
          <p>
            The event is designed around learning by doing. Teams move beyond
            discussion to make technical decisions, divide responsibilities,
            manage time, and turn a problem brief into a working prototype.
          </p>
          <p>
            Collaboration is central to the experience: participants combine
            different skills, receive guidance from the organising community,
            and explain the choices behind their final build to a review panel.
          </p>
          <div class="purpose-pillars" aria-label="KQuest principles">
            <div><span>01</span><b>Think critically</b><small>Understand the need before choosing a solution.</small></div>
            <div><span>02</span><b>Build together</b><small>Use each teammate's strengths and keep work visible.</small></div>
            <div><span>03</span><b>Make it useful</b><small>Show how your idea can help people in practice.</small></div>
          </div>`,
      ],
      [
        "format",
        "Format",
        "One shared 24-hour challenge",
        html`<p>
            Teams work within one event window of 24 hours. The challenge opens
            at the published start time and closes at the published deadline;
            every approved team follows the same clock.
          </p>
          <p>
            Use the workspace schedule to plan around check-in, brief release,
            build time, final submission, and the project review. Teams should
            leave time to test their work and confirm that their repository and
            demo links can be opened by the panel.
          </p>
          <div class="facts">
            <div><b>24h</b><span>challenge duration</span></div>
            <div><b>1</b><span>shared event clock</span></div>
            <div><b>4</b><span>clear steps to showcase</span></div>
          </div>
          <div class="format-flow" aria-label="Challenge format">
            <span>Register</span><i aria-hidden="true"></i><span>Choose</span><i aria-hidden="true"></i><span>Build</span><i aria-hidden="true"></i><span>Present</span>
          </div>`,
      ],
      [
        "eligibility",
        "Eligibility",
        "Who can take part",
        list([
          "Participants must be currently enrolled students of a recognised college or university.",
          "Students from different colleges may form a team, provided the team meets this edition's published requirements.",
          "Every team must meet the minimum and maximum size shown on the registration form.",
          "The team leader must submit the complete roster and accurate academic and contact details for every member.",
          "Each participant may appear on one team roster only; duplicate or misleading registrations may be rejected.",
          "The team leader is responsible for confirming that every listed teammate agrees to participate.",
          "All applications are subject to verification and approval by the organisers.",
          "Only approved teams can sign in to the team workspace and access participant materials.",
        ]),
      ],
      [
        "teams",
        "Team structure",
        "Approval opens your team workspace",
        html`<ol class="team-steps">
          <li><div><b>Team leader applies</b><p>The leader submits the team application and complete roster.</p></div></li>
          <li><div><b>One account per team</b><p>The team leader is the only person who registers and signs in. Teammates are listed on the roster and do not create or join separate accounts.</p></div></li>
          <li><div><b>Organisers review</b><p>The committee checks the application and notifies the team leader when the team is approved.</p></div></li>
          <li><div><b>Workspace access opens</b><p>The approved leader signs in with the email and password created during registration to manage the team's activity.</p></div></li>
        </ol>`,
      ],
      [
        "github",
        "GitHub requirement",
        "Your repository, made visible",
        html`<div class="github-showcase">
          <span class="github-watermark" aria-hidden="true">${icon("github", { size: 132 })}</span>
          <div class="github-copy">
            <span class="github-label">PUBLIC REPOSITORY</span>
            <p>
              The team leader connects a <b>public GitHub repository</b> from
              the team workspace. Organisers monitor repository activity to
              follow project progress and analyse the team's work during review.
            </p>
            <ul>
              <li>Commit work regularly so progress is clear.</li>
              <li>Keep the project build and demo links accessible.</li>
              <li>Never commit passwords, API keys, or private personal data.</li>
            </ul>
          </div>
        </div>`,
      ],
      [
        "review",
        "Project review",
        "What the evaluation panel looks for",
        list([
          "Problem understanding: does the team identify the real need and its constraints?",
          "Relevance: does the solution address the published brief?",
          "Originality: is the approach thoughtful and meaningfully differentiated?",
          "Technical design: are the architecture and technology choices suitable?",
          "Implementation quality: is the code organised, maintainable, and documented?",
          "Functionality: does the working build demonstrate its core use cases?",
          "User experience: is the solution clear, usable, and accessible?",
          "Feasibility and impact: could the idea work in a real setting and help its intended users?",
          "Validation: has the team tested the solution and considered edge cases?",
          "Presentation: can the team clearly demonstrate the result and explain its decisions?",
        ]),
      ],
      [
        "rules",
        "Rules",
        "Build responsibly and submit on time",
        list([
          "Only registered and approved team members may take part in the competition or enter designated event areas.",
          "Follow KIOT campus check-in, attendance, access, safety, and venue instructions from faculty, security, and event organisers.",
          "Do not enter restricted rooms or laboratories or use college equipment without explicit permission.",
          "Treat students, staff, judges, and fellow teams respectfully. Harassment, threats, discrimination, or disruptive conduct are not acceptable.",
          "Protect campus facilities and equipment, keep the work area clean, and report damage or safety concerns immediately.",
          "Follow campus policies on prohibited items and conduct. Unsafe actions, tampering with electrical equipment, or creating a fire hazard are not allowed.",
          "Submit original work. Credit open-source libraries, datasets, and other external material, and do not copy another team's work.",
          "Do not share accounts, misrepresent contributors, or receive unauthorised assistance during the challenge.",
          "Do not scan, access, or interfere with KIOT or third-party networks and systems without written authorisation.",
          "Keep the team's GitHub repository public and never publish passwords, API keys, or sensitive personal information.",
          "Submit the required project details, working demo, and repository link before the published deadline; verify that the panel can access them.",
          "The organisers may review reported violations, restrict participation, or disqualify a team for serious or repeated breaches. Organiser decisions on event conduct are final.",
        ]),
      ],
      [
        "organisers",
        "Organisers",
        "Who runs this",
        organisers.length
          ? html`<div class="about-organiser-grid">
              ${organisers.map(
                (organiser) =>
                  html`<article class="about-organiser-card">
                    ${organiser.logo
                      ? html`<img
                          class="about-organiser-logo"
                          src="${organiser.logo}"
                          alt="${organiser.name} logo"
                          loading="lazy"
                        />`
                      : html`<span
                          class="about-organiser-logo about-organiser-logo-fallback"
                          aria-hidden="true"
                          >${organiser.short ||
                          organiser.name.slice(0, 3).toUpperCase()}</span
                        >`}
                    <span class="about-organiser-tag"
                      >${organiser.role || "Organiser"}</span
                    >
                    <h3 class="about-organiser-name">${organiser.name}</h3>
                  </article>`,
              )}
            </div>`
          : html`<p>Organisers will be announced for this edition.</p>`,
      ],
    ];
    HX.mount(
      el,
      html` <section class="section about-page">
        <div class="container about">
          <aside class="about-aside">
            <div class="about-intro">
              <span class="eyebrow">KQuest ${HX.brand.year()}</span>
              <h1>About this event</h1>
              <p>
                Discover the purpose, format, eligibility, team structure,
                evaluation criteria, and rules.
              </p>
            </div>
            <nav class="toc" aria-label="On this page">
              ${secs.map((s) => html`<a href="#${s[0]}">${s[1]}</a>`)}
            </nav>
          </aside>
          <div
            class="about-content"
            tabindex="0"
            aria-label="About section content"
          >
            ${secs.map(
              (s, i) =>
                html`<section class="doc-sec" id="${s[0]}">
                  <span class="eyebrow">0${i + 1} · ${s[1]}</span>
                  <h2>${s[2]}</h2>
                  ${s[3]}
                </section>`,
            )}
          </div>
        </div>
      </section>`,
    );
    const links = $$(".toc a", el),
      content = $(".about-content", el),
      sections = $$(".doc-sec[id]", el);
    let activeIndex = 0,
      lastAdvance = 0;
    const activate = (index) => {
      activeIndex = Math.max(0, Math.min(index, sections.length - 1));
      sections.forEach((section, i) => {
        section.classList.toggle("on", i === activeIndex);
        if (i === activeIndex) section.scrollTop = 0;
      });
      links.forEach((link, i) =>
        link.classList.toggle("on", i === activeIndex),
      );
    };
    activate(0);

    links.forEach((link, i) =>
      link.addEventListener("click", (event) => {
        if (window.matchMedia("(max-width: 900px)").matches) return;
        event.preventDefault();
        activate(i);
      }),
    );

    content.addEventListener(
      "wheel",
      (event) => {
        if (window.matchMedia("(max-width: 900px)").matches) return;
        const section = sections[activeIndex];
        const canScroll = section.scrollHeight > section.clientHeight + 1;
        const atTop = section.scrollTop <= 0;
        const atBottom =
          section.scrollTop + section.clientHeight >= section.scrollHeight - 1;

        if (
          (event.deltaY < 0 && canScroll && !atTop) ||
          (event.deltaY > 0 && canScroll && !atBottom)
        )
          return;
        event.preventDefault();
        if (Math.abs(event.deltaY) < 20 || Date.now() - lastAdvance < 500)
          return;
        const nextIndex = activeIndex + (event.deltaY > 0 ? 1 : -1);
        if (nextIndex < 0 || nextIndex >= sections.length) return;
        lastAdvance = Date.now();
        activate(nextIndex);
      },
      { passive: false },
    );

    content.addEventListener("keydown", (event) => {
      if (window.matchMedia("(max-width: 900px)").matches) return;
      if (!["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(event.key))
        return;
      const direction =
        event.key === "ArrowDown" || event.key === "PageDown" ? 1 : -1;
      const section = sections[activeIndex];
      const canScroll = section.scrollHeight > section.clientHeight + 1;
      const atTop = section.scrollTop <= 0;
      const atBottom =
        section.scrollTop + section.clientHeight >= section.scrollHeight - 1;
      if (
        (direction < 0 && canScroll && !atTop) ||
        (direction > 0 && canScroll && !atBottom)
      )
        return;
      if (
        activeIndex + direction < 0 ||
        activeIndex + direction >= sections.length
      )
        return;
      event.preventDefault();
      activate(activeIndex + direction);
    });

    if (window.matchMedia("(max-width: 900px)").matches) {
      const io = new IntersectionObserver(
        (entries) =>
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const index = sections.indexOf(entry.target);
            if (index >= 0) activate(index);
          }),
        { rootMargin: "-30% 0px -60% 0px" },
      );
      sections.forEach((section) => io.observe(section));
    }
  };

  /* =============================== ORGANISERS =============================== */
  P.organisers = async ({ el }) => {
    HX.setTitle("Organisers");
    const o = HX.site.organisers;
    HX.mount(
      el,
      html`${pageHead(
          "Organisers",
          "The people behind KQuest",
          "Meet the faculty, departments, and student organisations helping deliver KQuest at Knowledge Institute of Technology.",
        )}
        <section class="section" style="padding-top:28px">
          <div class="container">
            ${o.length
              ? html`<div class="org-big">
                  ${o.map(
                  (x, i) =>
                    html`<article class="org-card reveal">
                      <div class="org-card-panel">
                        <span class="org-card-index">KQUEST / ${String(i + 1).padStart(2, "0")}</span>
                        <div class="org-mark">
                          <span class="org-mark-watermark" aria-hidden="true">${icon("building", { size: 112 })}</span>
                          ${x.logo
                            ? html`<img
                                class="org-logo"
                                src="${x.logo}"
                                alt="${x.name} logo"
                                loading="lazy"
                              />`
                            : html`<span class="org-mono"
                                >${x.short ||
                                x.name.slice(0, 3).toUpperCase()}</span
                              >`}
                        </div>
                        <span class="org-panel-label">Knowledge Institute of Technology</span>
                      </div>
                      <div class="org-info">
                        <span class="role-l">${x.role || "KQuest Organiser"}</span>
                        <h3>${x.name}</h3>
                        <p class="org-description">
                          ${x.description ||
                          "Supporting the planning and delivery of KQuest and its student innovation challenge."}
                        </p>
                        <div class="org-card-footer">
                          <span>${icon("check-circle", { size: 15 })} Event organising team</span>
                          ${x.url
                            ? html`<a
                                class="org-visit"
                                href="${x.url}"
                                target="_blank"
                                rel="noopener noreferrer"
                                >${icon("external-link", { size: 15 })} Visit
                                website</a
                              >`
                            : ""}
                        </div>
                      </div>
                    </article>`,
                  )}
                </div>`
              : HX.empty({
                  icon: "building",
                  title: "Organisers to be announced",
                })}
          </div>
        </section>`,
    );
  };

  /* =============================== OUR TEAM =============================== */
  P["our-team"] = async ({ el }) => {
    HX.setTitle("Our team");
    const t = await HX.api.get("/public/team");
    const rows = (t.rows || []).filter(
      (row) => Array.isArray(row.members) && row.members.length,
    );
    const portrait = (p) =>
      html`<div class="person-ph">
          ${p.photo
            ? html`<img
                src="${p.photo}"
                alt="${p.name}"
                loading="lazy"
                draggable="false"
              />`
            : html`<b>${p.name.charAt(0)}</b>`}
        </div>`;
    const card = (p) => {
      const designations = Array.isArray(p.clubAssignments)
        ? [
            ...new Set(
              p.clubAssignments
                .map((assignment) => String(assignment.designation || "").trim())
                .filter(Boolean),
            ),
          ].join(" · ")
        : "";
      const designation = designations || p.designation || "Executive";
      return html`<article class="person reveal">
        ${p.linkedinUrl
          ? html`<a
              class="person-photo-link"
              href="${p.linkedinUrl}"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open ${p.name}'s LinkedIn profile in a new tab"
              >${portrait(p)}</a
            >`
          : portrait(p)}
        <div class="person-info">
          <h3>${p.name}</h3>
          <span class="role">${designation}</span>
        </div>
      </article>`;
    };
    const draw = () => {
      HX.mount(
        $("#tbody", el),
        html`${rows.length
          ? rows.map(
              (row, index) =>
                html`<div class="grp-h ${index % 2 === 0 ? "line-left" : "line-right"}">
                    <h2>${row.name}</h2>
                  </div>
                  <div class="people">
                    ${row.members
                      .slice()
                      .sort((a, b) => (a.order || 0) - (b.order || 0))
                      .map(card)}
                  </div>`,
            )
          : ""}
        ${!rows.length
          ? HX.empty({
              icon: "users",
              title: "The team will appear here",
              text: "Approved faculty and executives will appear here.",
            })
          : ""}`,
      );
      HX.reveal(el);
    };
    HX.mount(
      el,
      html`${pageHead(
          "Our team",
          "The people running it",
          "Faculty organisers and approved executive members.",
        )}
        <section class="section team-section" style="padding-top:40px">
          <div class="container">
            <div id="tbody"></div>
          </div>
        </section>`,
    );
    const teamSection = $(".team-section", el);
    teamSection.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      const bounds = teamSection.getBoundingClientRect();
      const x = Math.max(
        0,
        Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100),
      );
      const y = Math.max(
        0,
        Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100),
      );
      teamSection.style.setProperty("--glow-x", x + "%");
      teamSection.style.setProperty("--glow-y", y + "%");
      teamSection.style.setProperty("--team-glow-opacity", "1");
    });
    el.addEventListener("contextmenu", (event) => {
      if (event.target.closest(".person-ph")) event.preventDefault();
    });
    el.addEventListener("dragstart", (event) => {
      if (event.target.closest(".person-ph")) event.preventDefault();
    });
    draw();
  };

  /* =============================== FAQ =============================== */
  P.faq = async ({ el }) => {
    HX.setTitle("FAQ");
    const qs = FAQS;
    const draw = (t) => {
      const f = qs.filter(
        (x) => !t || (x.q + x.a).toLowerCase().includes(t.toLowerCase()),
      );
      HX.mount(
        $("#faqs", el),
        f.length
          ? html`<div class="acc">
              ${f.map(
                (q) =>
                  html`<details>
                    <summary>${q.q}${icon("chevron-down")}</summary>
                    <div class="acc-body">${q.a}</div>
                  </details>`,
              )}
            </div>`
          : HX.empty({
              icon: "info",
              title: "No matching questions",
              text: "Try different keywords.",
            }),
      );
    };
    HX.mount(
      el,
      html`${pageHead("FAQ", "Questions, answered")}
        <section class="section" style="padding-top:40px">
          <div class="container-sm">
            ${qs.length > 4
              ? html`<div class="field" style="margin-bottom:28px">
                  <label for="fq" class="sr">Search questions</label
                  ><input
                    class="input"
                    id="fq"
                    type="search"
                    placeholder="Search questions…"
                  />
                </div>`
              : ""}
            <div id="faqs"></div>
          </div>
        </section>`,
    );
    const fq = $("#fq", el);
    if (fq)
      fq.addEventListener(
        "input",
        HX.debounce((e) => draw(e.target.value), 150),
      );
    draw("");
  };

  /* =============================== CONTACT =============================== */
  P.contact = async ({ el }) => {
    HX.setTitle("Contact");
    const c = (HX.ed && HX.ed.contact) || {};
    const person = (c.people || [])[0] || {};
    const name = c.name || person.name;
    const email = c.email || person.email;
    const mobile = c.mobile || c.phone || person.phone;
    HX.mount(
      el,
      html`${pageHead(
          "Contact",
          "Talk to the organisers",
          "For registration, payment, or event-related queries, get in touch with the organising team.",
        )}
        <section class="section" style="padding-top:40px">
          <div class="container contact-wrap">
            ${name || email || mobile
              ? html`<article class="contact-card">
                  <div class="contact-card-mark">${icon("mail", { size: 24 })}</div>
                  <div class="contact-card-main">
                    <span class="eyebrow">Event contact</span>
                    <h2>${name || "Organising team"}</h2>
                    <p>We’re here to help with your hackathon questions.</p>
                    <div class="contact-details">
                      ${email
                        ? html`<a href="mailto:${email}">
                            ${icon("mail", { size: 17 })}<span><small>Email</small><b>${email}</b></span>
                          </a>`
                        : ""}
                      ${mobile
                        ? html`<a href="tel:${mobile}">
                            ${icon("phone", { size: 17 })}<span><small>Mobile</small><b>${mobile}</b></span>
                          </a>`
                        : ""}
                    </div>
                  </div>
                </article>`
              : HX.empty({
                  icon: "mail",
                  title: "Contact details to be announced",
                  text: "The organisers have not published contact information yet.",
                })}
          </div>
        </section>`,
    );
  };
})(window.HX);
