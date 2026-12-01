/* ==========================================================================
   mock-data.js — THE ONLY PLACE sample values live.
   Used exclusively when HP_CONFIG.apiMode === "mock". Everything here is
   neutral development scaffolding, not real event information. The site
   shows a "mock API" bar while this is active. Participant, team, executive
   and result collections intentionally start EMPTY so no fake people or
   numbers ever appear.
   ========================================================================== */
(function () {
  "use strict";

  function seed(now) {
    const D = (days, h = 10, m = 0) => {
      const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.toISOString();
    };

    return {
      version: 1,
      edition: {
        id: "ed-sample",
        year: new Date(now).getFullYear() + 1,
        status: "published",
        isPlaceholder: true,
        eventName: "Your Event Name",
        eventShortName: "EVENT",
        tagline: "Tagline is set by the admin for every edition.",
        edition: "Edition",
        eventLogo: null,
        eventDescription: "Describe the challenge here. Admins edit this text from Event editor; it flows to the homepage, about page and footer.",
        eventDate: { start: D(45, 9), end: D(46, 9) },
        registrationStatus: "open", // open | closed | not_open | waitlist
        registrationOpens: D(-3),
        registrationDeadline: D(30, 23, 59),
        venue: "Venue to be announced",
        registrationFee: 0,           // per person, INR — admin configured
        currency: "INR",
        teamSizeMin: 2,
        teamSizeMax: 4,
        eventDuration: 24,            // hours
        heroHeadline: "Build something that works, in one continuous run.",
        heroDescription: "Form a team, pick a real problem, and ship a working product before your clock runs out.",
        heroCTA: "Register your team",
        secondaryCTA: "Explore domains",
        eligibility: ["Eligibility rules are published by the admin."],
        rules: ["Rules are published by the admin."],
        evaluation: "Submissions are reviewed manually by organisers and judges. There is no automated scoring.",
        studentIdRequiredForMembers: true,
        prizes: [],
        sponsors: [],
        contact: { email: "", phone: "", address: "", channels: [] },
        social: [],
        footerNote: "",
        problemReleaseAt: D(44, 9),
        problemSelectionLocked: false,
        submissionRequirements: ["Hosted project URL", "Public GitHub repository", "Short project description"],
      },

      organisers: [
        { id: "org-kiot", name: "Knowledge Institute of Technology", short: "KIOT", role: "Host institution", description: "", logo: null, url: "" },
        { id: "org-it", name: "Department of Information Technology", short: "IT", role: "Organising department", description: "", logo: null, url: "" },
        { id: "org-tt", name: "TechTastic Club", short: "TT", role: "Student club", description: "", logo: null, url: "" },
        { id: "org-ieee", name: "IEEE CIS Student Chapter", short: "CIS", role: "Student chapter", description: "", logo: null, url: "" },
      ],

      domains: [
        { id: "dom-ai", order: 1, name: "AI & Machine Learning", slug: "ai-ml", icon: "brain-circuit", color: "", description: "Models, data and intelligent systems that solve a concrete problem for real users.", open: false },
        { id: "dom-fin", order: 2, name: "FinTech", slug: "fintech", icon: "landmark", color: "", description: "Payments, credit, savings and financial access — tools that move money more fairly.", open: false },
        { id: "dom-green", order: 3, name: "Sustainability & GreenTech", slug: "greentech", icon: "leaf", color: "", description: "Energy, waste, water and climate — technology with a measurable environmental effect.", open: false },
        { id: "dom-open", order: 4, name: "Open Innovation", slug: "open-innovation", icon: "lightbulb", color: "", description: "Bring your own problem. Define it, justify it, and build the answer.", open: true,
          openRules: ["Describe the problem you chose and who it affects.", "Explain why it falls outside the listed statements.", "Organisers confirm your proposal before the challenge starts."] },
      ],

      problems: [
        { id: "ps-1", title: "Sample problem statement", domainId: "dom-ai", published: true, releaseAt: D(-1), selectionStatus: "open",
          description: "This is neutral sample text. Real statements are authored in Admin → Problem statements and only appear once published and released.",
          outcome: "A working prototype addressing the stated problem.", constraints: ["Must be demonstrable via a hosted URL."], attachments: [] },
        { id: "ps-2", title: "Unreleased sample (hidden publicly)", domainId: "dom-fin", published: false, releaseAt: D(20), selectionStatus: "closed",
          description: "Unreleased statements are never exposed by the public API.", outcome: "", constraints: [], attachments: [] },
      ],

      timeline: [
        { id: "tl-1", activity: "Registrations open", description: "Team leaders can register and pay.", date: D(-3), startTime: "10:00", endTime: "", venue: "Online", status: "completed", published: true, notify: true },
        { id: "tl-2", activity: "Registration deadline", description: "Applications close at midnight IST.", date: D(30), startTime: "23:59", endTime: "", venue: "Online", status: "scheduled", published: true, notify: true },
        { id: "tl-3", activity: "Problem statements released", description: "Official statements become visible.", date: D(44), startTime: "09:00", endTime: "", venue: "Online", status: "scheduled", published: true, notify: true },
        { id: "tl-4", activity: "Challenge window", description: "Each team starts its own 24-hour clock.", date: D(45), startTime: "09:00", endTime: "09:00", venue: "On campus", status: "scheduled", published: true, notify: true },
      ],

      faqs: [
        { id: "faq-1", order: 1, q: "Who can participate?", a: "Eligibility is defined by the organisers for each edition. See the About page for the current rules.", published: true },
        { id: "faq-2", order: 2, q: "How does the 24-hour timer work?", a: "Each team has its own timer. It starts when the team leader presses Start Hackathon and is enforced by the server, so refreshing or closing the browser does not change it.", published: true },
        { id: "faq-3", order: 3, q: "Do I need a GitHub repository?", a: "Yes. Teams connect a public repository. Private repositories are not supported.", published: true },
        { id: "faq-4", order: 4, q: "How is payment handled?", a: "Payment is verified manually by organisers. Payment verification and team approval are separate steps.", published: true },
      ],

      clubs: [
        { id: "club-tt", name: "TechTastic Club" },
        { id: "club-ieee", name: "IEEE CIS Student Chapter" },
      ],
      designations: [
        { id: "des-chair", name: "Chairperson", priority: 1 },
        { id: "des-vice", name: "Vice Chairperson", priority: 2 },
        { id: "des-sec", name: "Secretary", priority: 3 },
        { id: "des-exec", name: "Executive Member", priority: 9 },
      ],

      faculty: [],       // [{id,name,designation,photo,visible,order}]
      executives: [],    // approved + pending applications (status field)
      committees: [],
      committeeMembers: [],
      mentorAssignments: [],
      registrations: [], // teams (leader + members + payment + approval)
      participants: [],
      submissions: [],
      githubReports: [],
      results: { published: false, items: [] },
      announcements: [],
      notifications: [],
      audit: [],
      challenges: {},    // teamId → {startedAt,endsAt,status,extensions:[]}
      settings: { themeDefault: "system", registrationConfig: { requireIdForMembers: true }, notificationRules: { deadlineReminderHours: [72, 24, 1], challengeReminderMinutes: [360, 60, 10] } },
    };
  }

  window.HP_MOCK = { seed };
})();
