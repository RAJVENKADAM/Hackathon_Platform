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
    { q: "How do I register my team?", a: "The team leader must complete the online registration form, provide the required team details, upload payment proof, and submit the application for verification." },
    { q: "Is there a registration fee?", a: "The registration fee is calculated per participant. The applicable fee and payment instructions are available on the registration page." },
    { q: "How is the registration fee paid?", a: "Payment is made through the official UPI or bank details provided during registration. No online payment gateway is used." },
    { q: "When will our team receive its Team ID?", a: "The Team ID will be generated and shared with the team leader after the team's registration is approved." },
    { q: "How can team members join their team?", a: "Team members can join using the valid Team ID provided by their team leader. Each member must complete the required details and email verification." },
    { q: "Can I change my team after registration?", a: "Team changes are subject to approval by the organising committee. Please contact the organisers if a correction or change is required." },
    { q: "When will the problem statements be released?", a: "Problem statements will be published at the officially announced release time. The release schedule will be available on the event timeline." },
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
          href="${HX.url("timeline.html")}"
          >${st.label} — view timeline</a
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
    const [domains, timeline] = await Promise.all([
      HX.api.get("/public/domains"),
      HX.api.get("/public/timeline"),
    ]);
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
    const challengeStart = c.challengeOpensAt || c.eventDate;
    const challengeStartAt = challengeStart ? Date.parse(challengeStart) : NaN;
    const milestones = [
      { label: "Registration ends", value: c.registrationDeadline },
      { label: "Event begins", value: c.eventDate },
      { label: "Hackathon starts", value: challengeStart },
      {
        label: "Hackathon ends",
        at: Number.isFinite(challengeStartAt)
          ? challengeStartAt + 24 * 60 * 60 * 1000
          : NaN,
      },
    ]
      .map((item) => ({
        label: item.label,
        at: Number.isFinite(item.at)
          ? item.at
          : item.value
            ? Date.parse(item.value)
            : NaN,
      }))
      .filter((item) => Number.isFinite(item.at))
      .sort((a, b) => a.at - b.at);
    const nextMilestone = milestones.find((item) => item.at > HX.now());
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
            <aside
              class="hero-countdown"
              data-hero-countdown
              aria-label="Event countdown"
            >
              <div class="hero-countdown-head">
                <span class="eyebrow">Next milestone</span
                ><strong data-countdown-label
                  >${nextMilestone
                    ? nextMilestone.label
                    : milestones.length
                      ? "Schedule complete"
                      : "Coming soon"}</strong
                >
              </div>
              ${nextMilestone
                ? HX.countdownHtml(
                    new Date(nextMilestone.at).toISOString(),
                    "Countdown to " + nextMilestone.label,
                    "hero-countdown-timer",
                  )
                : ""}
              <p
                class="hero-countdown-message"
                data-countdown-message
                ${nextMilestone ? raw("hidden") : ""}
              >
                ${milestones.length
                  ? "The hackathon window has ended."
                  : "Event dates will be announced."}
              </p>
            </aside>
          </div>
        </section>

        <section class="section section-alt">
          <div class="container">
            <div class="section-head reveal">
              <span class="eyebrow">Challenge areas</span>
              <h2>Choose your arena</h2>
              <p class="lede">
                Explore problem statements and the admin-configured domains for
                this edition.
              </p>
            </div>
            ${domains.length
              ? html`<div class="arena-tiles">
                  ${domains.map(
                    (d, i) =>
                      html`<a
                        class="tile reveal"
                        data-c="coral"
                        href="${HX.url(
                          "problem-statements.html",
                        )}?domain=${d.id}"
                        ${delay(i)}
                      >
                        <span class="tile-num">0${i + 1}</span>
                        <span class="tile-icon" aria-hidden="true"
                          >${icon(d.icon || "target", { size: 26 })}</span
                        >
                        <span class="tile-body"
                          ><h3>${d.name}</h3>
                          <p>${d.description}</p></span
                        >
                        <span class="tile-foot"
                          >${d.openInnovation
                            ? "Open innovation"
                            : d.problemCount
                              ? d.problemCount +
                                " problem statement" +
                                (d.problemCount > 1 ? "s" : "")
                              : "Statements not released yet"}
                          ${icon("arrow-right", { size: 14 })}</span
                        >
                        <span class="tile-wave" aria-hidden="true"></span
                      ></a>`,
                  )}
                </div>`
              : HX.empty({
                  icon: "target",
                  title: "Domains not published",
                  text: "Competition domains will appear here once the organisers publish them.",
                })}
          </div>
        </section>

        <section class="section">
          <div class="container">
            <div class="section-head reveal">
              <span class="eyebrow">How the challenge works</span>
              <h2>From brief to build in ${dur(c)} hours</h2>
            </div>
            <div class="track reveal">
              ${[
                [
                  "Register",
                  "The team leader submits the full roster and creates a password for the team account.",
                ],
                [
                  "Get approved",
                  "Organisers review the application. Only the approved leader can sign in.",
                ],
                [
                  "Receive the brief",
                  "Explore admin-published problem statements and open innovation challenges.",
                ],
                [
                  "Build together",
                  "The event clock starts globally at the admin-published time and ends 24 hours later.",
                ],
                [
                  "Ship it",
                  "The leader connects a public GitHub repository at any time and submits the completed project.",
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

        <section class="section">
          <div class="container">
            <div
              class="row"
              style="justify-content:space-between;align-items:end;margin-bottom:40px"
            >
              <div class="section-head reveal" style="margin:0">
                <span class="eyebrow">Timeline</span>
                <h2>Mark the dates</h2>
              </div>
              <a class="btn btn-ghost" href="${HX.url("timeline.html")}"
                >Full timeline ${icon("arrow-right", { size: 16 })}</a
              >
            </div>
            ${timeline.length
              ? html`<ul class="ledger">
                  ${timeline.slice(0, 5).map(
                    (e) =>
                      html`<li class="reveal">
                        <div class="ld">
                          <b>${HX.fmt.day(HX.fmt.wall(e.date, e.startTime))}</b
                          ><span
                            >${HX.fmt.mon(
                              HX.fmt.wall(e.date, e.startTime),
                            )}</span
                          >
                        </div>
                        <div>
                          <h3>${e.activity}</h3>
                          ${e.description ? html`<p>${e.description}</p>` : ""}
                        </div>
                        <div class="lt">
                          ${e.startTime
                            ? HX.fmt.clock12(e.startTime)
                            : ""}${e.endTime
                            ? " – " + HX.fmt.clock12(e.endTime)
                            : ""}<br />${e.venue || ""}
                        </div>
                      </li>`,
                  )}
                </ul>`
              : HX.empty({
                  icon: "calendar",
                  title: "Schedule to be announced",
                  text: "Key dates will be published here by the organisers.",
                })}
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
    const countdown = $("[data-hero-countdown]", el);
    const timer = $(".cd[data-target]", countdown);
    const label = $("[data-countdown-label]", countdown);
    const message = $("[data-countdown-message]", countdown);
    const updateCountdown = () => {
      const next = milestones.find((item) => item.at > HX.now());
      if (!next) {
        if (timer) timer.hidden = true;
        label.textContent = milestones.length
          ? "Schedule complete"
          : "Coming soon";
        message.textContent = milestones.length
          ? "The hackathon window has ended."
          : "Event dates will be announced.";
        message.hidden = false;
        return;
      }
      if (timer) {
        timer.hidden = false;
        const target = new Date(next.at).toISOString();
        if (timer.dataset.target !== target) timer.dataset.target = target;
        timer.setAttribute("aria-label", "Countdown to " + next.label);
      }
      label.textContent = next.label;
      message.hidden = true;
    };
    updateCountdown();
    if (nextMilestone) {
      const interval = window.setInterval(() => {
        updateCountdown();
        if (!milestones.some((item) => item.at > HX.now()))
          window.clearInterval(interval);
      }, 1000);
    }
  };

  /* =============================== TIMELINE =============================== */
  P.timeline = async ({ el }) => {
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
          KQuest brings curious students together to turn bold ideas into useful
          things. Explore real-world challenges, experiment with technology, and
          build working solutions through collaboration, creativity, and hands-on
          learning.
        </p>`,
      ],
      [
        "format",
        "Format",
        "One shared 24-hour challenge",
        html`<p>
            Teams have 24 hours from the event start to develop and submit a
            solution. Every team follows the same global clock and deadline;
            there are no separate team timers.
          </p>
          <div class="facts">
            <div><b>24h</b><span>challenge duration</span></div>
            <div><b>1</b><span>shared event clock</span></div>
            <div><b>1</b><span>public project repo</span></div>
          </div>`,
      ],
      [
        "eligibility",
        "Eligibility",
        "Who can take part",
        list([
          "The hackathon is open to students from recognised colleges and institutions.",
          "Participants must register through the official hackathon website.",
          "Each team must consist of the number of members specified in the event guidelines.",
          "All team members must provide accurate academic and personal details during registration.",
          "Participants must be currently enrolled students of their respective institutions.",
          "Each participant may register as a member of only one team.",
          "Team registration is subject to verification and approval by the organising committee.",
        ]),
      ],
      [
        "teams",
        "Team structure",
        "A clear path from registration to Team ID",
        html`<ol class="team-steps">
          <li><div><b>Team leader applies</b><p>The leader submits the team application and complete roster.</p></div></li>
          <li><div><b>One account per team</b><p>The team leader is the only person who registers and signs in. Teammates are listed on the roster and do not create or join separate accounts.</p></div></li>
          <li><div><b>Organisers verify</b><p>After approval, the committee issues the Team ID to the leader, who manages the team through that account.</p></div></li>
        </ol>`,
      ],
      [
        "github",
        "GitHub requirement",
        "Show your work",
        html`<p>
          GitHub connection will be enabled after the event begins. Each team
          must connect a <b>public</b> repository for its project; private
          repositories are not supported.
        </p>`,
      ],
      [
        "review",
        "Project review",
        "What the evaluation panel looks for",
        list([
          "Innovation and originality of the proposed solution.",
          "Relevance to the selected problem statement.",
          "Technical implementation and quality of execution.",
          "Functionality, usability, and completeness of the solution.",
          "Feasibility and potential for real-world application.",
          "Creativity in problem-solving and approach.",
          "Quality of project demonstration and presentation.",
        ]),
      ],
      [
        "rules",
        "Rules",
        "Build responsibly and submit on time",
        list([
          "The 24-hour challenge period begins when the team leader starts the hackathon through the official platform.",
          "Each team must complete and submit its project within its assigned challenge duration.",
          "Teams must maintain a public GitHub repository for their project throughout the hackathon.",
          "All project work must comply with applicable academic integrity and ethical standards.",
          "Teams must ensure that their submissions are original and appropriately acknowledge any external resources used.",
          "Participants must not engage in plagiarism, unauthorised collaboration, or any activity that compromises the fairness of the competition.",
          "The final submission must include the project title, description, hosted project link, and GitHub repository link.",
          "Teams are responsible for ensuring that their submitted links are accessible to the evaluation panel.",
          "Organisers reserve the right to verify submissions and disqualify teams found violating the event rules.",
          "Decisions made by the organising committee regarding the conduct of the hackathon shall be final.",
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
          "The institutions behind the arena",
          HX.brand.name() +
            " is an independent competition platform. These organisers provide the venue, mentorship and credibility.",
        )}
        <section class="section" style="padding-top:28px">
          <div class="container">
            ${o.length
              ? html`<div class="org-big">
                  ${o.map(
                  (x, i) =>
                    html`<article class="reveal ${i % 2 ? "zig-right" : ""}">
                      <div class="org-mark">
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
                      <div class="org-info">
                        <span class="role-l">${x.role}</span>
                        <h3>${x.name}</h3>
                        <p class="org-description">
                          ${x.description ||
                          "The organisers have not added a description yet."}
                        </p>
                        ${x.url
                          ? html`<a
                              class="org-visit"
                              href="${x.url}"
                              target="_blank"
                              rel="noopener noreferrer"
                              >${icon("external-link", { size: 15 })} View
                              website</a
                            >`
                          : ""}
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
