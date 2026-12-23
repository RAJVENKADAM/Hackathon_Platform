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
  P.homeSkeleton = () => html`
    <section
      class="hero home-loading"
      aria-label="Loading homepage"
      aria-busy="true"
    >
      <div class="hero-grid grid-bg" aria-hidden="true"></div>
      <div class="container hero-in">
        <div class="hero-meta">
          <span class="home-skel-shape home-skel-pill"></span>
        </div>
        <h1 class="hero-name home-skel-title">
          <span class="home-skel-shape home-skel-title-line"></span>
        </h1>
        <p class="lede home-skel-copy">
          <span class="home-skel-shape"></span>
          <span class="home-skel-shape"></span>
          <span class="home-skel-shape"></span>
        </p>
        <dl class="hero-dates" aria-hidden="true">
          ${[0, 1].map(
            () =>
              html`<div class="hero-date home-skel-date">
                <span class="home-skel-shape home-skel-date-label"></span>
                <span class="home-skel-shape home-skel-date-value"></span>
              </div>`,
          )}
        </dl>
        <aside class="hero-countdown" aria-hidden="true">
          <div class="hero-countdown-head">
            <span class="home-skel-shape home-skel-countdown-label"></span>
            <span class="home-skel-shape home-skel-countdown-date"></span>
          </div>
          <div class="home-skel-countdown">
            ${[0, 1, 2, 3].map(
              () => html`<span class="home-skel-shape"></span>`,
            )}
          </div>
        </aside>
        <div class="row hero-cta">
          <span class="home-skel-shape home-skel-button"></span>
        </div>
      </div>
    </section>
    <section class="section section-alt home-loading" aria-hidden="true">
      <div class="container">
        <div class="section-head">
          <span class="home-skel-shape home-skel-section-label"></span>
          <span class="home-skel-shape home-skel-section-title"></span>
          <span class="home-skel-shape home-skel-section-copy"></span>
        </div>
        <div class="home-skel-domain-list">
          ${[0, 1, 2, 3].map(
            () => html`<span class="home-skel-shape home-skel-domain"></span>`,
          )}
        </div>
      </div>
    </section>
  `;
  const FAQS = [
    {
      q: "Who can participate in the hackathon?",
      a: "Participation is open only to students from external colleges. Students from all departments are eligible.",
    },
    {
      q: "Can students from different colleges form a team?",
      a: "Yes. Teams may include students from different external colleges, subject to the team size requirements.",
    },
    {
      q: "What is the permitted team size?",
      a: "Teams must contain the minimum and maximum number of members specified in the event guidelines.",
    },
    {
      q: "Is individual participation allowed?",
      a: "Participation is team-based. Students must register as part of an eligible team.",
    },
    {
      q: "How do I register my team?",
      a: "The team leader completes the online registration form, adds the full roster, provides the required payment details, and submits the application for verification.",
    },
    {
      q: "Is there a registration fee?",
      a: "The registration fee is ₹350 per participant. Food expenses are not included. Preferred food ordering support is available, and refreshments will be provided to all participants. Separate accommodations will be provided for boys and girls.",
    },
    {
      q: "How is the registration fee paid?",
      a: "Payment is made through the official UPI or bank details provided during registration. No online payment gateway is used.",
    },
    {
      q: "How does our team get workspace access?",
      a: "The organisers review the application and notify the team leader when it is approved. The leader can then sign in with the account created during registration.",
    },
    {
      q: "Do team members need separate accounts?",
      a: "No. The team leader submits the complete roster. Only the leader signs in to the team workspace.",
    },
    {
      q: "Can I change my team after registration?",
      a: "Team changes are subject to approval by the organising committee. Please contact the organisers if a correction or change is required.",
    },
    {
      q: "Where can approved teams view the schedule and problem statements?",
      a: "Sign in to the team workspace after your application is approved. The workspace shows the published schedule and available problem statements.",
    },
    {
      q: "Can we choose our own problem statement?",
      a: "Teams in the Open Innovation track may propose their own problem, subject to the Open Innovation guidelines and event requirements.",
    },
    {
      q: "When does our 24-hour hackathon begin?",
      a: "Your team's 24-hour challenge begins when the team leader clicks Start Hackathon on the official platform.",
    },
    {
      q: "Will our timer continue if we close the website?",
      a: "Yes. The challenge timer is maintained by the server and continues even if you close your browser or lose your internet connection.",
    },
    {
      q: "Do we need to create a GitHub repository?",
      a: "Yes. Each team must create and connect its own public GitHub repository for the project. Private repositories are not supported.",
    },
    {
      q: "What should we submit at the end of the hackathon?",
      a: "Teams must submit their project title, description, hosted project link, and GitHub repository link. Additional demo materials may be requested through the submission page.",
    },
    {
      q: "How will projects be evaluated?",
      a: "Projects will be evaluated manually by the evaluation panel based on innovation, technical implementation, functionality, relevance, feasibility, and presentation.",
    },
    {
      q: "Will participation certificates be provided?",
      a: "Certificate details will be announced by the organisers through the official website.",
    },
    {
      q: "How can I contact the organisers?",
      a: "For registration or event-related queries, please use the official contact details published on the website.",
    },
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
      year = HX.brand.year();
    const organiserCards = [
      {
        id: "og_1",
        name: "Knowledge Institute of Technology",
        description: "Autonomous · Salem, Tamil Nadu",
        placeholder: "KI",
        staticFiles: ["kiot.jpg", "kiot.jpeg", "kiot.png", "kiot.webp"],
      },
      {
        id: "og_2",
        name: "Department of Information Technology",
        description: "Knowledge Institute of Technology",
        placeholder: "IT",
        staticFiles: ["it.jpg", "it.jpeg", "it.png", "it.webp"],
      },
      {
        id: "og_3",
        name: "TechTastic",
        description: "Students Club of Department of Information Technology",
        placeholder: "TT",
        staticFiles: ["techtastic.jpg", "techtastic.jpeg", "techtastic.png", "techtastic.webp"],
      },
      {
        id: "og_4",
        name: "Institute of Electrical and Electronics Engineers Computational Intelligence Society Student Chapter",
        description: "Students Club of Department of Information Technology",
        placeholder: "IE",
        staticFiles: ["ieee.jpg", "ieee.jpeg", "ieee.png", "ieee.webp"],
      },
    ];
    const publicOrganisers = (HX.site && HX.site.organisers) || [];
    const organiserLogo = (card) =>
      publicOrganisers.find(
        (organiser) =>
          organiser.id === card.id ||
          organiser.name === card.name ||
          organiser.short === card.placeholder,
      )?.logo;
    const organiserImageSources = (card) =>
      [
        organiserLogo(card),
        ...card.staticFiles.map(
          (file) => `${HX.url("assets/images/branding")}/${file}`,
        ),
      ].filter(Boolean);
    const formatEventDateRange = (value) => {
      if (!value) return "To be announced";
      const start = Date.parse(value);
      if (!Number.isFinite(start)) return HX.fmt.date(value);
      const end = start + (Number(c.eventDuration) || 24) * 36e5;
      const parts = (timestamp) =>
        Object.fromEntries(
          new Intl.DateTimeFormat("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: HX.cfg.timezone,
          })
            .formatToParts(timestamp)
            .filter((part) => part.type !== "literal")
            .map((part) => [part.type, part.value]),
        );
      const first = parts(start);
      const last = parts(end);
      if (first.month === last.month && first.year === last.year)
        return `${first.day}–${last.day} ${first.month} ${first.year}`;
      if (first.year === last.year)
        return `${first.day} ${first.month} – ${last.day} ${last.month} ${last.year}`;
      return `${first.day} ${first.month} ${first.year} – ${last.day} ${last.month} ${last.year}`;
    };
    /* Keep the key dates alongside the hero copy on small screens. */
    const dates = [
      ["Hackathon date", formatEventDateRange(c.eventDate)],
      [
        "Registration deadline",
        c.registrationDeadline
          ? HX.fmt.dateTime(c.registrationDeadline, false)
          : "To be announced",
      ],
    ];
    const asTimestamp = (value) => {
      const timestamp = value ? Date.parse(value) : NaN;
      return Number.isFinite(timestamp) ? timestamp : null;
    };
    const challengeStart = asTimestamp(c.challengeOpensAt || c.eventDate);
    const challengeEnd =
      challengeStart === null
        ? null
        : challengeStart + (Number(c.eventDuration) || 24) * 36e5;
    const milestones = [
      {
        key: "registration",
        label: "Registration closes",
        at: asTimestamp(c.registrationDeadline),
      },
      {
        key: "start",
        label: "Hackathon begins",
        at: challengeStart,
      },
      {
        key: "end",
        label: "Hackathon ends",
        at: challengeEnd,
      },
    ].filter((milestone) => milestone.at !== null);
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
              <span class="brand-k">K</span>QUEST ${year}
            </h1>
            <p class="lede">
              Initiated by Knowledge Institute of Technology's Department of
              Information Technology with Techtastic and the IEEE CIS Student
              Chapter, KQuest is a 24-hour hackathon where teams turn ideas into
              working solutions.
            </p>
            <dl class="hero-dates" aria-label="Hackathon dates">
              ${dates.map(
                (d) =>
                  html`<div class="hero-date">
                    <dt>${d[0]}</dt>
                    <dd>${d[1]}</dd>
                  </div>`,
              )}
            </dl>
            <aside class="hero-countdown" aria-label="Event countdown">
              <div class="hero-countdown-head" aria-live="polite">
                <span class="eyebrow" data-countdown-label
                  >Upcoming milestone</span
                >
                <strong data-countdown-date></strong>
              </div>
              <div data-countdown-timer></div>
              <p
                class="hero-countdown-message"
                data-countdown-message
                hidden
              ></p>
            </aside>
            <div class="row hero-cta">${regCta("btn-lg", "Register")}</div>
          </div>
        </section>

        <section
          class="section kq-organisers-section"
          aria-labelledby="organisers-title"
        >
          <div class="container">
            <div class="kq-organisers-head reveal">
              <span class="eyebrow">Behind KQuest</span>
              <h2 id="organisers-title">Organising Institutions and Clubs</h2>
            </div>
            <div class="kq-organisers-grid">
              ${organiserCards.map(
                (card) =>
                  html`<article class="kq-organiser reveal">
                    <div class="kq-organiser-logo-wrap">
                      <img
                        class="kq-organiser-logo"
                        src="${organiserImageSources(card)[0] || ""}"
                        data-logo-sources="${organiserImageSources(card).join("|")}"
                        alt="${card.name} logo"
                      />
                      <div
                        class="kq-organiser-logo kq-organiser-placeholder"
                        role="img"
                        aria-label="${card.name} placeholder"
                        hidden
                      >
                        ${card.placeholder}
                      </div>
                    </div>
                    <h3>${card.name}</h3>
                    <p>${card.description}</p>
                  </article>`,
              )}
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
              ? html`<div class="domain-directory">
                  ${domains.map(
                    (d, i) =>
                      html`<a
                        class="domain-entry reveal"
                        href="${HX.url(
                          "participant/problems.html",
                        )}?domain=${d.id}"
                        ${delay(i)}
                      >
                        <span class="domain-entry-index" aria-hidden="true"
                          >${String(i + 1).padStart(2, "0")}</span
                        >
                        <span class="domain-entry-copy">
                          <span class="domain-entry-head">
                            <span class="domain-entry-label">DOMAIN</span>
                            <span
                              class="domain-capacity-tag ${d.isFull
                                ? "is-full"
                                : "is-available"}"
                            >
                              ${d.isFull
                                ? "Full"
                                : d.availableTeams == null
                                  ? "Available"
                                  : d.availableTeams +
                                    (d.availableTeams === 1
                                      ? " spot available"
                                      : " spots available")}
                            </span>
                          </span>
                          <strong>${d.name}</strong>
                          <span class="domain-entry-description"
                            >${d.description ||
                            "Explore the published challenges and build a solution with your team."}</span
                          >
                        </span>
                        <span class="domain-entry-arrow" aria-hidden="true"
                          >${icon("arrow-right", { size: 17 })}</span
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

        <section
          class="section kq-fan-section"
          aria-label="Prize pool and participant support"
        >
          <div class="container">
            <!-- Isolated Hover Stage (Prevents affecting surrounding sections) -->
            <div class="kq-fan-wrapper reveal">
              <!-- Main Top Ticket Card (Lifts left side & rotates slightly clockwise on hover) -->
              <div class="kq-ticket-card">
                <div class="kq-ticket-grid" aria-hidden="true"></div>

                <!-- Top Header Bar -->
                <header class="kq-ticket-header">
                  <div class="kq-ticket-label">
                    <span class="kq-ticket-dot" aria-hidden="true"></span>
                    <span>PRIZE POOL</span>
                  </div>
                </header>

                <!-- Main Split Content -->
                <div class="kq-ticket-body">
                  <!-- Left: Brushed Gold Bullion Card -->
                  <div
                    class="kq-bullion-card"
                    role="img"
                    aria-label="16,000 rupee total prize pool across all domains"
                  >
                    <div class="kq-bullion-sheen" aria-hidden="true"></div>
                    <div class="kq-bullion-top">
                      <span>PRIZE POOL</span>
                      <svg
                        viewBox="0 0 24 24"
                        width="21"
                        height="21"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.75"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                        <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                        <path d="M4 22h16" />
                        <path
                          d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"
                        />
                        <path
                          d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"
                        />
                        <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                      </svg>
                    </div>

                    <div class="kq-bullion-amount">
                      <span class="kq-bullion-rs" aria-hidden="true">₹</span>
                      <strong>16,000</strong>
                    </div>

                    <div class="kq-bullion-bottom">
                      <span>TOTAL CASH PRIZE POOL</span>
                    </div>
                  </div>

                  <!-- Perforated Divider with Top & Bottom Notches -->
                  <div class="kq-ticket-divider" aria-hidden="true"></div>

                  <!-- Right: Prize highlight copy -->
                  <div class="kq-ticket-info">
                    <h2 class="kq-ticket-title">Ideas deserve recognition</h2>
                    <p class="kq-ticket-desc">
                      Compete across the challenge domains for a share of the
                      total cash prize pool and showcase what your team can
                      build.
                    </p>
                  </div>
                </div>
              </div>

              <div class="kq-money-fan" aria-hidden="true">
                <span></span>
                <span></span>
                <span></span>
                <span></span>
                <span></span>
              </div>

              <div class="kq-support-card" aria-label="Participant details">
                <div class="kq-support-row">
                  <strong>
                    <span class="kq-support-icon" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M6 3h12v18H6z" />
                        <path d="M9 7h6M9 11h6M9 15h3" />
                        <path
                          d="M15 15c-.7 1-1.7 1.5-3 1.5A2.5 2.5 0 0 1 9.5 14"
                        />
                      </svg>
                    </span>
                    Registration fee
                  </strong>
                  <span>₹350 per participant</span>
                </div>
                <div class="kq-support-row">
                  <strong>
                    <span class="kq-support-icon" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path
                          d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 3v18M17 3c-3 2-3 7 0 8"
                        />
                      </svg>
                    </span>
                    Food ordering support
                  </strong>
                  <span
                    >Food expenses are not included in the registration fee. Our
                    support team can assist with preferred food ordering.</span
                  >
                </div>
                <div class="kq-support-row">
                  <strong>
                    <span class="kq-support-icon" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path
                          d="M4 9h13v4a6.5 6.5 0 0 1-13 0zM17 11h2.5a2.5 2.5 0 0 1 0 5H17M7 3v3M11 3v3"
                        />
                      </svg>
                    </span>
                    Refreshments
                  </strong>
                  <span
                    >Refreshments will be provided for all participants at no
                    separate registration charge.</span
                  >
                </div>
                <div class="kq-support-row">
                  <strong>
                    <span class="kq-support-icon" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path
                          d="M3 20V7M3 16h18v4M6 16v-5h7a5 5 0 0 1 5 5M8 11V8h3v3"
                        />
                      </svg>
                    </span>
                    Accommodation
                  </strong>
                  <span
                    >Separate accommodations will be provided for boys and
                    girls.</span
                  >
                </div>
                <div class="kq-support-row">
                  <strong>
                    <span class="kq-support-icon" aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        width="18"
                        height="18"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.9"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <circle cx="12" cy="8" r="5" />
                        <path
                          d="m8.5 12-1.5 9 5-3 5 3-1.5-9M10 8l1.5 1.5L14 6.5"
                        />
                      </svg>
                    </span>
                    Participant certificate
                  </strong>
                  <span
                    >Every participant receives an official KQuest
                    certificate.</span
                  >
                </div>
              </div>
            </div>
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
    $$(".kq-organiser-logo[data-logo-sources]", el).forEach((logo) => {
      const sources = (logo.dataset.logoSources || "")
        .split("|")
        .filter(Boolean);
      const placeholder = logo.nextElementSibling;
      let sourceIndex = 0;
      logo.addEventListener("load", () => {
        logo.hidden = false;
        if (placeholder) placeholder.hidden = true;
      });
      logo.addEventListener("error", () => {
        sourceIndex += 1;
        if (sourceIndex < sources.length) {
          logo.src = sources[sourceIndex];
        } else {
          logo.hidden = true;
          if (placeholder) placeholder.hidden = false;
        }
      });
      if (logo.src) logo.src = sources[0] || "";
    });
    const countdown = $(".hero-countdown", el);
    const milestoneLabel = $("[data-countdown-label]", countdown);
    const milestoneDate = $("[data-countdown-date]", countdown);
    const timerHost = $("[data-countdown-timer]", countdown);
    const message = $("[data-countdown-message]", countdown);
    let activeMilestone = "";
    const renderCountdown = () => {
      const next = milestones.find((milestone) => milestone.at > HX.now());
      const ended = next
        ? null
        : milestones.find((milestone) => milestone.key === "end");
      const current = next || ended;
      const key = current
        ? (next ? current.key : "ended") + ":" + current.at
        : "schedule-unannounced";
      if (key === activeMilestone) return;
      activeMilestone = key;
      if (!current) {
        milestoneLabel.textContent = "Schedule to be announced";
        milestoneDate.textContent = "";
        timerHost.textContent = "";
        message.textContent =
          "Registration and hackathon times will appear here once announced.";
        message.hidden = false;
        return;
      }
      milestoneLabel.textContent = next ? current.label : "Hackathon ended";
      milestoneDate.textContent = HX.fmt.dateTime(
        new Date(current.at).toISOString(),
        false,
      );
      message.textContent = next
        ? ""
        : "The 24-hour challenge window has ended.";
      message.hidden = !!next;
      HX.mount(
        timerHost,
        HX.countdownHtml(
          new Date(current.at).toISOString(),
          milestoneLabel.textContent,
          "hero-countdown-clock",
        ),
      );
    };
    renderCountdown();
    const countdownInterval = setInterval(renderCountdown, 1000);
    window.addEventListener(
      "pagehide",
      () => clearInterval(countdownInterval),
      { once: true },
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
                              </span>`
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
      location.replace(HX.url("participant/problems.html") + location.search);
      return;
    }
    HX.setTitle("Problem statements");
    const [ds, ps, participant] = await Promise.all([
      HX.api.get("/public/domains"),
      HX.api.get("/public/problems"),
      HX.api.get("/participant/me"),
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
        <section class="section" style="padding-top:0">
          <div class="container">
            <article class="panel assigned-problem">
              <div class="panel-h">
                <div>
                  <span class="eyebrow"
                    >Your team ·
                    ${participant.domain
                      ? participant.domain.name
                      : "Registered domain"}</span
                  >
                  <h2>Your Problem Statement</h2>
                </div>
                ${HX.badge(
                  participant.assignmentStatus === "assigned"
                    ? "Assigned"
                    : participant.assignmentStatus === "submitted"
                      ? "Submitted"
                      : "Awaiting allocation",
                  participant.assignmentStatus === "assigned" ||
                    participant.assignmentStatus === "submitted"
                    ? "ok"
                    : "warn",
                )}
              </div>
              <div class="panel-pad">
                ${participant.problem
                  ? html`<h3>${participant.problem.title}</h3>
                      <p class="muted assigned-problem-description">
                        ${participant.problem.description}
                      </p>
                      ${participant.problem.outcome
                        ? html`<h4>Expected outcome</h4>
                            <p class="muted">${participant.problem.outcome}</p>`
                        : ""}${participant.problem.constraints
                        ? html`<h4>Constraints</h4>
                            <p class="muted">
                              ${participant.problem.constraints}
                            </p>`
                        : ""}`
                  : participant.team.customProblem
                    ? html`<h3>${participant.team.customProblem.title}</h3>
                        <p class="muted assigned-problem-description">
                          ${participant.team.customProblem.description}
                        </p>`
                    : html`<p class="muted">
                        ${participant.domain &&
                        participant.domain.openInnovation
                          ? "Submit your team problem from the Bidding page."
                          : "Your team will see its assigned statement here after allocation."}
                      </p>`}
                ${participant.domain &&
                participant.domain.openInnovation &&
                participant.assignmentStatus !== "submitted"
                  ? html`<a class="btn btn-primary btn-sm" href="bidding.html"
                      >Enter problem statement</a
                    >`
                  : ""}
              </div>
            </article>
          </div>
        </section>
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
        "Turning ideas into practical solutions",
        html`<p>
            KQuest is a student hackathon hosted at Knowledge Institute of
            Technology, Salem, bringing together students to explore technology,
            innovation, and real-world problem-solving.
          </p>
          <p>
            Participants work collaboratively to understand challenges, develop
            ideas, design solutions, and build working prototypes. The focus is
            on applying technical knowledge to create solutions that address
            meaningful problems.
          </p>
          <p>
            Beyond coding, the hackathon encourages critical thinking,
            creativity, teamwork, technical decision-making, and the ability to
            present ideas effectively.
          </p>
          <div class="purpose-pillars" aria-label="KQuest principles">
            <div>
              <span>01</span><b>Discover</b>
              <small>Understand the problem and identify opportunities.</small>
            </div>
            <div>
              <span>02</span><b>Innovate</b>
              <small>Design and develop practical technology solutions.</small>
            </div>
            <div>
              <span>03</span><b>Demonstrate</b>
              <small>Showcase your solution and communicate its impact.</small>
            </div>
          </div>`,
      ],

      [
        "format",
        "Format",
        "From problem identification to project showcase",
        html`<p>
            KQuest provides a collaborative environment where participants
            transform ideas into demonstrable solutions through practical
            implementation and teamwork.
          </p>
          <p>
            Teams follow the official event schedule, work on their selected
            challenges, develop their solutions, and prepare for the final
            project presentation. Participants should allocate sufficient time
            for development, testing, documentation, and demonstration.
          </p>
          <div class="facts">
            <div><b>01</b><span>Understand the challenge</span></div>
            <div><b>02</b><span>Develop the solution</span></div>
            <div><b>03</b><span>Showcase the project</span></div>
          </div>
          <div class="format-flow" aria-label="Challenge format">
            <span>Register</span><i aria-hidden="true"></i> <span>Explore</span
            ><i aria-hidden="true"></i> <span>Build</span
            ><i aria-hidden="true"></i>
            <span>Present</span>
          </div>`,
      ],

      [
        "eligibility",
        "Eligibility",
        "Who can participate",
        list([
          "Participation is open only to students from external colleges.",
          "Students from any department or discipline can join.",
          "Each participant must register as part of an eligible team.",
          "Team size must follow the composition guidelines provided during registration.",
          "Participant and registration details must be accurate and complete.",
          "All registrations are subject to verification by the organising committee.",
          "Participants must follow the official event guidelines throughout the hackathon.",
        ]),
      ],

      [
        "teams",
        "Team structure",
        "A clear journey from registration to participation",
        html`<ol class="team-steps">
          <li>
            <div>
              <b>Team Formation & Registration</b>
              <p>
                Confirm eligible members and team composition. The team leader
                submits the complete registration before the deadline.
              </p>
            </div>
          </li>
          <li>
            <div>
              <b>Verification & Approval</b>
              <p>
                The organising committee reviews the submitted registration
                details and verifies the team's eligibility.
              </p>
            </div>
          </li>
          <li>
            <div>
              <b>Participation & Workspace</b>
              <p>
                Follow the instructions shared by the organisers to access event
                information, challenges, schedules, and relevant participant
                resources.
              </p>
            </div>
          </li>
        </ol>`,
      ],

      [
        "github",
        "Mandatory GitHub Participation",
        "Your public repository is part of the review",
        html`<div class="github-showcase">
          <span class="github-watermark" aria-hidden="true">
            ${icon("github", { size: 132 })}
          </span>
          <div class="github-copy">
            <span class="github-label">PUBLIC REPOSITORY REQUIRED</span>
            <p>
              Every team must create and connect a public <b>GitHub</b>
              repository. Organisers will monitor repository activity to track
              progress and collaboration during the hackathon.
            </p>
            <ul>
              <li>
                Know the basics: create a repository, commit and push changes,
                and keep a README up to date.
              </li>
              <li>
                Use branches and pull requests to organise and review team
                contributions.
              </li>
              <li>
                Keep the repository and demonstration resources accessible.
              </li>
              <li>
                Never expose passwords, API keys, credentials, or sensitive
                personal information in repositories.
              </li>
            </ul>
          </div>
        </div>`,
      ],

      [
        "review",
        "Project Review",
        "How projects are evaluated",
        list([
          "Problem Understanding: Clarity in identifying the problem and its requirements.",
          "Innovation: Originality, creativity, and uniqueness of the proposed solution.",
          "Technical Implementation: Appropriate technology choices and system design.",
          "Functionality: How effectively the developed solution addresses the problem.",
          "Code Quality: Organisation, maintainability, and implementation practices.",
          "User Experience: Usability, accessibility, and overall interface design.",
          "Feasibility: Practical applicability, scalability, and potential real-world impact.",
          "Validation: Testing, reliability, and consideration of possible edge cases.",
          "Presentation: Ability to explain the solution, demonstrate functionality, and justify technical decisions.",
        ]),
      ],

      [
        "rules",
        "Rules",
        "Maintain integrity, safety, and fair participation",
        list([
          "Only registered participants may compete. Follow Knowledge Institute of Technology check-in, attendance, and venue-access procedures.",
          "Follow campus safety instructions. Do not enter restricted areas or use college equipment without permission.",
          "Alcohol, smoking/vaping, illegal substances, weapons, and other prohibited items are not allowed on Knowledge Institute of Technology premises. Violations may lead to removal, disqualification, and campus-policy action.",
          "Treat participants, faculty, mentors, organisers, and judges respectfully. Harassment, discrimination, threats, and disruption are prohibited.",
          "Protect campus property, keep work areas clean, and report damage or hazards. Unsafe activity is not permitted.",
          "Submit original work and credit external code, libraries, data, and tools. Plagiarism and copying another team's work are prohibited.",
          "Attend mandatory briefings, check-ins, mentor reviews, and final judging on time. Missing a required checkpoint without prior organiser approval may disqualify the team.",
          "Do not share accounts, misrepresent contributions, or access systems without authorisation. Protect credentials, submit on time, and follow organiser instructions; violations may lead to disqualification.",
        ]),
      ],
    ];

    HX.mount(
      el,
      html`<section class="section about-page">
        <div class="container about">
          <aside class="about-aside">
            <div class="about-intro">
              <h1>About KQuest</h1>
              <p>
                Discover KQuest: its purpose, participation process, team
                structure, project development, evaluation criteria, and event
                guidelines.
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
    const people = HX.contactPeople();
    HX.mount(
      el,
      html`<div class="contact-page">
        ${pageHead(
          "Contact",
          "Contact the KQuest team",
          "Need help with registration, your team, or event details? Call one of our contacts below.",
        )}
        <section class="section contact-section">
          <div class="container contact-wrap">
            ${people.length
              ? html`<div
                  class="contact-grid"
                  aria-label="KQuest phone contacts"
                >
                  ${people.map(
                    (person) =>
                      html`<article
                        class="contact-card contact-card--directory"
                      >
                        <div class="contact-card-content">
                          <div class="contact-card-heading">
                            <span class="contact-card-icon"
                              >${icon("user", { size: 20 })}</span
                            >
                            <h2>${person.name}</h2>
                          </div>
                          <a
                            class="contact-mobile contact-card-phone"
                            href="tel:${person.mobile}"
                            aria-label="Call ${person.name} at ${person.mobile}"
                          >
                            <span>${person.mobile}</span>
                          </a>
                        </div>
                      </article>`,
                  )}
                </div>`
              : HX.empty({
                  icon: "phone",
                  title: "Contact details to be announced",
                  text: "The organisers have not published contact information yet.",
                })}
          </div>
        </section>
      </div>`,
    );
  };
})(window.HX);
