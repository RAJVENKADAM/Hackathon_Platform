/* public.js — marketing pages. Every value comes from the API (HX.ed = current edition config). */
(function (HX) {
  "use strict";
  const { html, raw, icon, $, $$ } = HX;
  const P = HX.pages;
  const PH = (t) => html`<span class="muted">${t}</span>`;
  const reg = () => HX.url("register/index.html");
  const dur = () => 24;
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
    const [domains, timeline, faqs] = await Promise.all([
      HX.api.get("/public/domains"),
      HX.api.get("/public/timeline"),
      HX.api.get("/public/faqs"),
    ]);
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
              ${regCta("btn-lg")}<a
                class="btn btn-ghost btn-lg"
                href="${HX.url("problem-statements.html")}"
                >Explore problems</a
              >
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
                        data-c="${i % 2 ? "blue" : "coral"}"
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
            ${faqs.length
              ? html`<div class="acc">
                  ${faqs.slice(0, 5).map(
                    (q) =>
                      html`<details>
                        <summary>${q.q}${icon("chevron-down")}</summary>
                        <div class="acc-body">${q.a}</div>
                      </details>`,
                  )}
                </div>`
              : HX.empty({
                  icon: "info",
                  title: "No questions published yet",
                  text: "The organisers will publish answers here.",
                })}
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
    const c = HX.ed || {};
    const d = dur(c);
    const organisers = (HX.site.organisers || [])
      .map((o) => o.name)
      .filter(Boolean);
    const list = (a, empty) =>
      a && a.length
        ? html`<ul class="checks">
            ${a.map(
              (x) =>
                html`<li>${icon("check", { size: 15 })}<span>${x}</span></li>`,
            )}
          </ul>`
        : html`<p class="about-empty">
            ${icon("info", { size: 15 })}<span>${empty}</span>
          </p>`;
    const secs = [
      [
        "purpose",
        "Purpose",
        "Why this competition exists",
        html`<p>
          ${c.eventDescription ||
          "The organisers have not published the purpose of this edition yet."}
        </p>`,
      ],
      [
        "format",
        "Format",
        "How the challenge is run",
        html`<p>
            Registered teams explore the admin-published domains and problem
            statements, then build a working solution during KQuest
            ${HX.brand.year()}.
          </p>
          <div class="facts">
            <div><b>${d}h</b><span>global event window</span></div>
            <div><b>1</b><span>team leader account</span></div>
            <div><b>1</b><span>public repo</span></div>
          </div>`,
      ],
      [
        "eligibility",
        "Eligibility",
        "Who can take part",
        list(
          c.eligibility,
          "Eligibility criteria will be published by the organisers.",
        ),
      ],
      [
        "teams",
        "Team structure",
        "Leader, members and Team ID",
        html`<p>
          The team leader submits the complete roster and creates the team
          account. Members do not register or sign in. After the organisers
          approve the application, the leader can access the team workspace and
          a Team ID is generated.
        </p>`,
      ],
      [
        "timer",
        "Global 24-hour event window",
        "One clock for every team",
        html`<ul class="checks">
          <li>
            ${icon("check", { size: 16 })}<span
              >The challenge starts for everyone at the start time published by
              the admin.</span
            >
          </li>
          <li>
            ${icon("check", { size: 16 })}<span
              >The event ends exactly 24 hours after that global start
              time.</span
            >
          </li>
          <li>
            ${icon("check", { size: 16 })}<span
              >All teams share the same deadline; it does not depend on when a
              team opens its workspace.</span
            >
          </li>
        </ul>`,
      ],
      [
        "github",
        "GitHub requirement",
        "Show your work",
        html`<p>
          Each team connects its own <b>public</b> GitHub repository. Private
          repositories are not supported. Commit activity is visible only to
          your team and the organisers, not to the public.
        </p>`,
      ],
      [
        "review",
        "Repository review",
        "How teams are reviewed",
        html`<p>
            Teams are reviewed using their connected public GitHub repository
            and an organiser-configured rubric; no separate project submission
            form is required. Rubric scores and reviewer notes remain private.
            Review forms, scores, and reviewer notes are available only in the
            administrator console and are never published to teams.
          </p>
          <p>
            An optional Groq-powered tool gives administrators a qualitative
            summary from anonymized public-repository metadata. It does not
            inspect source files, assign scores, rank teams, or select winners.
          </p>
          ${list(
            c.evaluation,
            "Evaluation criteria will be published by the organisers.",
          )}`,
      ],
      [
        "rules",
        "Rules",
        "Play fair",
        list(c.rules, "The rulebook will be published by the organisers."),
      ],
      [
        "organisers",
        "Organisers",
        "Who runs this",
        html`<p>
            ${organisers.length
              ? organisers.join(", ")
              : "Organisers will be announced for this edition."}
          </p>
          <p class="about-organiser-link">
            <a class="link" href="${HX.url("organisers.html")}"
              >Meet the organisers →</a
            >
          </p>`,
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
                Explore the format, team structure, event schedule, repository
                review process, and rules for this edition.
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
                      html`<article
                        class="reveal ${i % 2 ? "zig-right" : "zig-left"}"
                      >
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
                        <div>
                          <span class="role-l">${x.role}</span>
                          <h3>${x.name}</h3>
                        </div>
                        <p class="muted">
                          ${x.description ||
                          "The organisers have not added a description yet."}
                          ${x.url
                            ? html`<a
                                class="link"
                                href="${x.url}"
                                target="_blank"
                                rel="noopener"
                                >Visit website ↗</a
                              >`
                            : ""}
                        </p>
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
    let club = "all";
    const card = (p, role) =>
      html`<article class="person reveal">
        <div class="person-ph">
          ${p.photo
            ? html`<img src="${p.photo}" alt="${p.name}" loading="lazy" />`
            : html`<b>${p.name.charAt(0)}</b>`}
        </div>
        <div>
          <h3>${p.name}</h3>
          <span class="role">${role}</span>${p.club
            ? html`<small>${p.club}</small>`
            : ""}${p.year
            ? html`<small
                >${p.year}${p.section ? " · Section " + p.section : ""}</small
              >`
            : ""}
        </div>
      </article>`;
    const clubs = [...new Set(t.executives.map((x) => x.club).filter(Boolean))];
    const draw = () => {
      const ex = t.executives.filter((x) => club === "all" || x.club === club);
      const groups = {};
      ex.forEach((x) => {
        (groups[x.designation || "Executive"] = groups[
          x.designation || "Executive"
        ] || { p: x.priority, items: [] }).items.push(x);
      });
      HX.mount(
        $("#tbody", el),
        html`${t.faculty.length
          ? html`<div class="grp-h">
                <h2>Faculty organisers</h2>
                <span>${t.faculty.length}</span>
              </div>
              <div class="people">
                ${t.faculty.map((f) => card(f, f.designation || "Faculty"))}
              </div>`
          : ""}
        ${Object.keys(groups)
          .sort((a, b) => groups[a].p - groups[b].p)
          .map(
            (g) =>
              html`<div class="grp-h">
                  <h2>${g}</h2>
                  <span>${groups[g].items.length}</span>
                </div>
                <div class="people">
                  ${groups[g].items
                    .sort((a, b) => a.order - b.order)
                    .map((x) => card(x, x.designation))}
                </div>`,
          )}
        ${!t.faculty.length && !ex.length
          ? HX.empty({
              icon: "users",
              title: "The team will appear here",
              text: "Only executive members approved by the organisers, and configured faculty, are shown publicly.",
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
        <section class="section" style="padding-top:40px">
          <div class="container">
            ${clubs.length > 1
              ? html`<div class="pills" style="margin-bottom:36px">
                  <button class="pill" data-club="all" aria-pressed="true">
                    All clubs</button
                  >${clubs.map(
                    (c) =>
                      html`<button
                        class="pill"
                        data-club="${c}"
                        aria-pressed="false"
                      >
                        ${c}
                      </button>`,
                  )}
                </div>`
              : ""}
            <div id="tbody"></div>
          </div>
        </section>`,
    );
    HX.on(el, "click", "[data-club]", (e, b) => {
      club = b.dataset.club;
      $$("[data-club]", el).forEach((x) =>
        x.setAttribute("aria-pressed", x === b),
      );
      draw();
    });
    draw();
  };

  /* =============================== FAQ =============================== */
  P.faq = async ({ el }) => {
    HX.setTitle("FAQ");
    const qs = await HX.api.get("/public/faqs");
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
              title: qs.length
                ? "No matching questions"
                : "No questions published yet",
              text: qs.length
                ? "Try different keywords."
                : "The organisers will publish answers here.",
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
    const ch = c.channels || [];
    const cells = [];
    (c.people || []).forEach((person) => {
      const whatsappNumber = String(person.whatsapp || "")
        .replace(/\D/g, "");
      if (person.name || person.phone || person.email || whatsappNumber)
        cells.push(
          html`<div class="contact-person">
            <span class="eyebrow">${person.designation || "Event contact"}</span
            ><b>${person.name || "Contact person"}</b>${person.phone
              ? html`<a href="tel:${person.phone}"
                  >${icon("phone", { size: 16 })}<span>Mobile ·
                    ${person.phone}</span></a
                >`
              : ""}${person.email
              ? html`<a href="mailto:${person.email}"
                  >${icon("mail", { size: 16 })}<span>${person.email}</span></a
                >`
              : ""}${whatsappNumber
              ? html`<a
                  href="https://wa.me/${whatsappNumber}"
                  target="_blank"
                  rel="noopener"
                  >${icon("external-link", { size: 16 })}<span>WhatsApp ·
                    ${person.whatsapp}</span></a
                >`
              : ""}
          </div>`,
        );
    });
    if (c.email)
      cells.push(
        html`<a href="mailto:${c.email}"
          >${icon("mail", { size: 24 })}<small>Official email</small
          ><b>${c.email}</b></a
        >`,
      );
    if (c.phone)
      cells.push(
        html`<a href="tel:${c.phone}"
          >${icon("phone", { size: 24 })}<small>Phone</small
          ><b>${c.phone}</b></a
        >`,
      );
    if (c.address)
      cells.push(
        html`<div>
          ${icon("map-pin", { size: 24 })}<small>Address</small
          ><b>${c.address}</b>
        </div>`,
      );
    ch.forEach((x) =>
      cells.push(
        html`<a href="${x.url}" target="_blank" rel="noopener"
          >${icon("external-link", { size: 24 })}<small
            >${x.type || "Channel"}</small
          ><b>${x.label}</b></a
        >`,
      ),
    );
    HX.mount(
      el,
      html`${pageHead(
          "Contact",
          "Talk to the organisers",
          "For registration, payment or technical queries, reach out through any channel below.",
        )}
        <section class="section" style="padding-top:40px">
          <div class="container">
            ${cells.length
              ? html`<div class="contact-grid">${cells}</div>`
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
