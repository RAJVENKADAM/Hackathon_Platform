/* participant.js — private competition workspace. Authorisation is enforced by the backend; the UI only reflects it. */
(function (HX) {
  "use strict";
  const { html, raw, icon, $ } = HX;
  const P = HX.pages;
  let ME = null;
  async function me(force) {
    if (!ME || force) {
      ME = await HX.api.get("/participant/me");
      HX.setClock(ME.serverTime);
      HX.ed = ME.edition.cfg;
      const t = $("#top-team");
      if (t) t.textContent = ME.team.name;
    }
    return ME;
  }
  const head = (t, s) =>
    html`<div class="pg-head">
      <span class="eyebrow">${ME ? ME.team.name : "Workspace"}</span>
      <h1>${t}</h1>
      ${s ? html`<p>${s}</p>` : ""}
    </div>`;
  const tile = (l, v, mono) =>
    html`<div class="tile">
      <span class="l">${l}</span
      ><span class="v ${mono ? "mono" : ""}">${v}</span>
    </div>`;
  const isLeader = () => ME.participant.role === "leader";
  const approved = () => ME.team.approvalStatus === "approved";
  const alert = (tone, title, text) =>
    html`<div class="alert alert-${tone}">
      ${icon(tone === "ok" ? "check-circle" : "alert-triangle", { size: 18 })}
      <div><b>${title}</b>${text}</div>
    </div>`;
  const stateAlert = () => {
    const t = ME.team;
    return t.approvalStatus === "rejected"
      ? alert("err", "Application rejected", t.rejectionReason || "")
      : t.approvalStatus === "correction"
        ? alert("warn", "Correction requested", t.correction || "")
        : t.paymentStatus === "rejected"
          ? alert("err", "Payment rejected", t.paymentNote || "")
          : !approved()
            ? alert(
                "info",
                "Awaiting approval",
                "Organisers verify payment and review your team separately. The team leader will be notified when workspace access is approved.",
              )
            : "";
  };
  const imageData = (file) =>
    new Promise((resolve, reject) => {
      if (
        !file ||
        !/^image\/(?:jpeg|png|webp)$/.test(file.type) ||
        file.size > 5 * 1024 * 1024
      )
        return reject(
          new Error("Choose a JPEG, PNG or WebP image smaller than 5 MB."),
        );
      const image = new Image(),
        url = URL.createObjectURL(file);
      image.onload = () => {
        URL.revokeObjectURL(url);
        const ratio = Math.min(1, 360 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * ratio));
        canvas.height = Math.max(1, Math.round(image.height * ratio));
        const context = canvas.getContext("2d");
        if (!context)
          return reject(new Error("Could not process the uploaded image."));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const photo = canvas.toDataURL(
          file.type === "image/png" ? "image/png" : "image/jpeg",
          0.82,
        );
        if (photo.length > 700000)
          return reject(new Error("Choose a smaller or simpler photograph."));
        resolve(photo);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read the uploaded image."));
      };
      image.src = url;
    });

  /* -------------------- login -------------------- */
  async function login(el, expectedRole) {
    HX.setTitle(expectedRole === "executive" ? "Executive sign in" : "Sign in");
    let activeSession = false;
    let sessionError = "";
    try {
      const session = await HX.api.get("/auth/session", {
        query: { role: expectedRole },
      });
      activeSession = session.role === expectedRole;
      if (activeSession) {
        ["admin", "participant", "executive"].forEach((role) => {
          HX.session.clear(role);
        });
        HX.session.set("role", expectedRole);
        HX.session.set(expectedRole);
      }
    } catch (error) {
      if (error.status !== 401) {
        sessionError =
          "Could not verify an existing sign-in (" +
          error.message +
          "). Sign in again to continue.";
      }
      HX.session.clear(expectedRole);
      if (HX.session.get("role") === expectedRole)
        HX.session.clear("role");
    }
    const destinations = {
      admin: "admin/dashboard.html",
      executive: "participant/members-dashboard.html",
      participant: "participant/dashboard.html",
    };
    if (activeSession) {
      location.replace(HX.url(destinations[expectedRole]));
      return;
    }
    const defs = [
      {
        name: "email",
        label: "Email address",
        type: "email",
        required: true,
        autocomplete: "email",
      },
      {
        name: "password",
        label: "Password",
        type: "password",
        required: true,
        autocomplete: "current-password",
      },
    ];
    HX.mount(
      el,
      html`<div class="auth-card">
        <div>
          <span class="eyebrow"
            ><i class="brand-k">K</i>Quest ${HX.brand.year()} ·
            ${expectedRole === "executive"
              ? "Executive"
              : expectedRole === "admin"
                ? "Admin"
                : "Participant"} login</span
          >
          <h1 style="margin-top:14px">Sign in</h1>
          <p class="muted" style="margin-top:8px">
            ${expectedRole === "executive"
              ? "Sign in with your approved executive account."
              : expectedRole === "admin"
                ? "Sign in with the administrator credentials configured on the server."
                : "Sign in with your participant account credentials."}
          </p>
        </div>
        <form novalidate>
          ${HX.fields.render(defs, {})}
          <p class="form-err" hidden role="alert"></p>
          ${sessionError
            ? html`<p class="form-err" role="alert">${sessionError}</p>`
            : ""}
          <button class="btn btn-primary btn-lg" style="margin-top:6px">
            Sign in
          </button>
        </form>
        ${expectedRole !== "admin"
          ? html`<p class="muted" style="font-size:.88rem">
              ${expectedRole === "executive"
                ? html`Applying to join the executive team?
                    <a class="link" href="${HX.url("executive/register.html")}">Register</a>`
                : html`New team application?
                    <a class="link" href="${HX.url("register/leader.html")}">Register</a>`}
            </p>`
          : ""}
      </div>`,
    );
    const f = $("form", el);
    HX.fields.bind(f);
    HX.passwordToggle(f);
    const submitButton = $("button", f);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (submitButton.disabled) return;
      const values = HX.fields.read(f, defs),
        errors = HX.fields.validate(defs, values);
      HX.fields.showErrors(f, errors);
      if (Object.keys(errors).length) return;
      submitButton.disabled = true;
      submitButton.classList.add("is-loading");
      try {
        const result = await HX.api.post(
          "/auth/login",
          Object.assign({ role: expectedRole }, values),
        );
        if (result.role !== expectedRole) {
          await HX.api.post("/auth/logout");
          throw new Error(
            expectedRole === "executive"
              ? "This page is for executive accounts. Use your executive account to sign in."
              : expectedRole === "admin"
                ? "This page is for administrator accounts."
                : "This page is for participant accounts. Executive and admin accounts must use their separate sign-in pages.",
          );
        }
        HX.session.set("role", result.role);
        HX.session.set(result.role);
        if (result.role === "admin") {
          location.href = HX.url("admin/dashboard.html");
          return;
        }
        if (result.role === "executive") {
          location.href = HX.url("participant/members-dashboard.html");
          return;
        }
        const next = HX.params().get("next");
        location.href =
          next && /^participant\//.test(next)
            ? HX.url(next)
            : HX.url("participant/dashboard.html");
      } catch (error) {
        submitButton.disabled = false;
        submitButton.classList.remove("is-loading");
        const message = $(".form-err", f);
        message.textContent = error.message;
        message.hidden = false;
      }
    });
  }
  P["p-login"] = async ({ el }) =>
    login(el, HX.scope === "admin" ? "admin" : "participant");
  P["p-admin-login"] = async ({ el }) => login(el, "admin");
  P["p-executive-login"] = async ({ el }) => login(el, "executive");

  /* -------------------- dashboard -------------------- */
  P.dashboard = async ({ el }) => {
    HX.setTitle("Dashboard");
    await me(true);
    const t = ME.team,
      ch = t.challengeState;
    HX.mount(
      el,
      html`${head(
          "Dashboard",
          "Everything about your team in one place.",
        )}${stateAlert()}
        <div class="tiles">
          ${tile("Registration",
            HX.status("approval", t.approvalStatus),
          )}${tile("Payment", HX.status("payment", t.paymentStatus))}${tile(
            "Domain",
            ME.domain ? ME.domain.name : "—",
          )}${tile(
            "Problem",
            ME.problem
              ? ME.problem.title
              : t.customProblem
                ? t.customProblem.title
                : "Not selected",
          )}${tile(
            "Mentor",
            ME.mentor ? ME.mentor.name : "Not assigned",
          )}${tile("Challenge", HX.status("challenge", ch))}
        </div>
        <div class="cols">
          <div class="stack" style="--gap:24px">
            <section class="panel">
              <div class="panel-h">
                <h3>Team members (${t.members.length}/${t.size})</h3>
                <a class="link" href="team.html">Open workspace</a>
              </div>
              <ul class="list-rows">
                ${t.members.map(
                  (m) =>
                    html`<li>
                      <span>${m.name}<span class="sub">${m.email}</span></span
                      >${m.role === "leader"
                        ? HX.badge("Leader", "info")
                        : HX.badge("Member")}
                    </li>`,
                )}
              </ul>
            </section>
            <section class="panel">
              <div class="panel-h"><h3>Announcements</h3></div>
              ${ME.announcements.length
                ? html`<ul class="list-rows">
                    ${ME.announcements.map(
                      (a) =>
                        html`<li>
                          <span
                            ><b>${a.title}</b
                            ><span class="sub">${a.body}</span></span
                          ><time class="sub mono">${HX.fmt.rel(a.at)}</time>
                        </li>`,
                    )}
                  </ul>`
                : html`<p class="muted panel-pad">No announcements yet.</p>`}
            </section>
          </div>
          <section class="panel">
            <div class="panel-h"><h3>Important deadlines</h3></div>
            ${approved() && ME.deadlines.length
              ? html`<ul class="list-rows">
                  ${ME.deadlines.map(
                    (d) =>
                      html`<li>
                        <span
                          >${d.activity}<span class="sub"
                            >${HX.fmt.dateTime(
                              HX.fmt.wall(d.date, d.startTime),
                            )}</span
                          ></span
                        >
                      </li>`,
                  )}
                </ul>`
              : html`<p class="muted panel-pad">
                  ${approved()
                    ? "The organisers have not published deadlines."
                    : "The published schedule is available after your team is approved."}
                </p>`}
            ${t.challenge
              ? html`<div
                  class="panel-pad"
                  style="border-top:1px solid var(--line)"
                >
                  <span class="eyebrow">Challenge ends</span>
                  <p class="mono" style="margin-top:8px;font-weight:600">
                    ${HX.fmt.dateTime(t.challenge.endsAt)}
                  </p>
                </div>`
              : ""}
          </section>
        </div>`,
    );
  };

  /* -------------------- executive members dashboard -------------------- */
  P["members-dashboard"] = async ({ el }) => {
    HX.setTitle("Members Dashboard");
    const [data, options] = await Promise.all([
      HX.api.get("/executive/me"),
      HX.api.get("/public/options"),
    ]);
    const executive = data.executive;
    const initial = (executive.name || "?").charAt(0);
    const executiveClubIds = executive.clubIds || [];
    const executiveClubs =
      executive.clubs && executive.clubs.length
        ? executive.clubs
        : executive.club
          ? [executive.club]
          : [];
    const executiveClubAssignments =
      Array.isArray(executive.clubAssignments) &&
      executive.clubAssignments.length
        ? executive.clubAssignments
        : executiveClubIds.map((clubId, index) => ({
            clubId,
            club: executiveClubs[index] || "",
            designationId: executive.designationId || "",
            designation: executive.designation || "",
          }));
    const yearOptions = HX.cfg.yearOptions || [];
    const legacyYear = executive.year && !yearOptions.includes(executive.year);
    const photoMarkup = () =>
      executive.photo
        ? html`<img
            src="${executive.photo}"
            alt="${executive.name} profile photo"
          />`
        : html`<span>${initial}</span>`;
    const githubMarkup = (activity) => {
      if (!activity.connected)
        return HX.empty({
          icon: "github",
          title: "No repository connected",
          text: "This team has not connected a public GitHub repository.",
        });
      return html`<p class="muted" style="margin-bottom:10px">
          <a
            class="link"
            href="${activity.repo.url}"
            target="_blank"
            rel="noopener"
            >${activity.repo.fullName}</a
          >
        </p>
        ${activity.commits.length
          ? activity.commits.slice(0, 6).map(
              (commit) =>
                html`<div class="commit">
                  <div>
                    <a href="${commit.url}" target="_blank" rel="noopener"
                      ><b>${commit.message}</b></a
                    ><br /><code>${commit.sha.slice(0, 7)}</code> ·
                    ${commit.author}
                  </div>
                  <small>${HX.fmt.dateTime(commit.date)}</small>
                </div>`,
            )
          : html`<p class="muted">No commits yet.</p>`}`;
    };
    HX.mount(
      el,
      html`<div class="pg-head">
          <span class="eyebrow">Executive workspace</span>
          <h1>Members Dashboard</h1>
          <p>
            Your committee assignments, responsibilities, and teams you mentor.
          </p>
        </div>
        <section class="panel exec-profile">
          <div class="exec-avatar-wrap">
            <div class="exec-avatar" data-exec-avatar>${photoMarkup()}</div>
            <input
              class="exec-photo-input"
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              data-profile-photo
              aria-label="Choose a new profile photo"
            />
            <button
              class="exec-photo-edit"
              type="button"
              data-profile-edit
              aria-label="Change profile photo"
              title="Change profile photo"
            >
              ${icon("pencil", { size: 14 })}
            </button>
          </div>
          <div class="exec-profile-info">
            <div class="exec-profile-main">
              <div class="exec-profile-identity">
                <span class="exec-profile-overline">Executive member</span>
                <h2 class="exec-profile-name">${executive.name}</h2>
                <p class="exec-profile-subtitle">${executive.email}</p>
              </div>
              <div class="exec-profile-detail">
                <span>Class year</span><strong>${executive.year || "—"}</strong>
              </div>
              <div class="exec-profile-detail">
                <span>Section</span><strong>${executive.section || "—"}</strong>
              </div>
            </div>
            <div class="exec-profile-affiliations">
              <span class="exec-profile-label">Club and designation | </span>
              <div class="exec-profile-club-list">
                ${executiveClubAssignments.length
                  ? executiveClubAssignments.map(
                      (assignment) =>
                        html`<span class="exec-profile-club"
                          ><strong>${assignment.club}</strong
                          ><span
                            >${assignment.designation ||
                            "Executive Member"}</span
                          ></span
                        >`,
                    )
                  : html`<span class="exec-profile-subtitle"
                      >No club assigned</span
                    >`}
              </div>
            </div>
          </div>
          <button
            class="exec-profile-details-edit"
            type="button"
            data-profile-edit-details
            aria-label="Edit academic year, clubs and designation"
            title="Edit academic year, clubs and designation"
          >
            ${icon("pencil", { size: 16 })}
          </button>
        </section>
        <section class="exec-section">
          <div class="a-head">
            <div>
              <h2>My committees</h2>
              <p>Committee details and the work assigned to each team.</p>
            </div>
          </div>
          ${data.committees.length
            ? html`<div class="exec-committee-grid">
                ${data.committees.map(
                  (committee) =>
                    html`<article class="panel exec-committee">
                      <div class="panel-h">
                        <h3>${committee.name}</h3>
                        ${HX.badge(committee.role, "info")}
                      </div>
                      <div class="panel-pad">
                        <p>
                          ${committee.description ||
                          "No description has been added yet."}
                        </p>
                        ${committee.responsibilities
                          ? html`<h4 class="exec-subhead">Committee work</h4>
                              <p class="exec-work">
                                ${committee.responsibilities}
                              </p>`
                          : html`<p class="muted exec-work">
                              Committee work has not been described yet.
                            </p>`}
                      </div>
                    </article>`,
                )}
              </div>`
            : HX.empty({
                icon: "briefcase",
                title: "No committee assignments yet",
                text: "Your assigned committees will appear here once an administrator adds you.",
              })}
        </section>
        <section class="exec-section">
          <div class="a-head">
            <div>
              <h2>Teams I mentor</h2>
              <p>
                View team information and read-only public GitHub activity. AI
                analysis is not available in this workspace.
              </p>
            </div>
          </div>
          ${data.teams.length
            ? html`<div class="exec-team-grid">
                ${data.teams.map(
                  (team) =>
                    html`<article class="panel exec-team">
                      <div class="panel-h">
                        <div>
                          <h3>${team.name}</h3>
                          <span class="cell-sub">${team.domain || "Approved team"}</span>
                        </div>
                      </div>
                      <dl class="kv panel-pad">
                        <dt>Problem</dt>
                        <dd>${team.problem || "Not selected"}</dd>
                        <dt>Repository</dt>
                        <dd>
                          ${team.repoUrl
                            ? html`<a
                                class="link"
                                href="${team.repoUrl}"
                                target="_blank"
                                rel="noopener"
                                >${team.repoUrl}</a
                              >`
                            : "Not connected"}
                        </dd>
                      </dl>
                      <div class="exec-team-members">
                        <h4>Team members (${team.members.length})</h4>
                        <div class="table-wrap">
                          <table class="table">
                            <thead>
                              <tr>
                                <th>Name / email</th>
                                <th>Role</th>
                                <th>Phone</th>
                                <th>College / department</th>
                                <th>Year</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${team.members.map(
                                (member) =>
                                  html`<tr>
                                    <td>
                                      <span class="cell-main"
                                        >${member.name}</span
                                      ><br /><span class="cell-sub"
                                        >${member.email}</span
                                      >
                                    </td>
                                    <td>
                                      ${member.role === "leader"
                                        ? "Team leader"
                                        : "Member"}
                                    </td>
                                    <td>${member.phone}</td>
                                    <td>
                                      ${member.college}${member.department
                                        ? html`<br /><span class="cell-sub"
                                              >${member.department}</span
                                            >`
                                        : ""}
                                    </td>
                                    <td>${member.year}</td>
                                  </tr>`,
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      <div class="panel-pad exec-github">
                        <button
                          class="btn btn-ghost btn-sm"
                          data-team-github="${team.id}"
                        >
                          ${icon("github", { size: 15 })} Load GitHub activity
                        </button>
                        <div
                          class="exec-github-data"
                          data-github-host="${team.id}"
                          aria-live="polite"
                        ></div>
                      </div>
                    </article>`,
                )}
              </div>`
            : HX.empty({
                icon: "users",
                title: "No mentored teams",
                text: "Teams assigned to you as a mentor will appear here.",
              })}
        </section>`,
    );

    const photoInput = $("[data-profile-photo]", el);
    const photoEdit = $("[data-profile-edit]", el);
    photoEdit.addEventListener("click", () => photoInput.click());
    photoInput.addEventListener("change", async () => {
      if (!photoInput.files.length) return;
      photoEdit.disabled = true;
      photoEdit.classList.add("is-loading");
      try {
        const result = await HX.api.put("/executive/profile", {
          photo: await imageData(photoInput.files[0]),
        });
        executive.photo = result.photo;
        HX.mount($("[data-exec-avatar]", el), photoMarkup());
        HX.toast("Profile photo updated", "ok");
      } catch (error) {
        HX.toast(
          error.message || "Could not update your profile photo.",
          "err",
        );
      } finally {
        photoEdit.classList.remove("is-loading");
        photoEdit.disabled = false;
        photoInput.value = "";
      }
    });
    HX.on(el, "click", "[data-profile-edit-details]", async () => {
      const profileYearOptions = legacyYear
        ? [executive.year, ...yearOptions].map((year) => ({
            value: year,
            label: year,
          }))
        : yearOptions;
      const result = await HX.formModal({
        title: "Edit profile details",
        drawer: true,
        intro:
          "Choose each club and its designation. You can assign different designations for each club.",
        values: {
          year: executive.year,
          clubAssignments: executiveClubAssignments,
        },
        fields: [
          {
            name: "year",
            label: "Academic year",
            type: "select",
            required: true,
            options: profileYearOptions,
          },
          {
            name: "clubAssignments",
            label: "Clubs and designations",
            type: "clubassignments",
            required: true,
            options: options.clubs.map((club) => ({
              value: club.id,
              label: club.name,
            })),
            designationOptions: options.designations.map((designation) => ({
              value: designation.id,
              label: designation.name,
            })),
            hint: "Select each club, then choose its designation.",
          },
        ],
        submitLabel: "Save profile",
        onSubmit: (values) => HX.api.put("/executive/profile", values),
      });
      if (result) {
        HX.toast("Profile details updated", "ok");
        await P["members-dashboard"]({ el });
      }
    });
    HX.on(el, "click", "[data-team-github]", async (_event, button) => {
      const host = $$("[data-github-host]", el).find(
        (item) => item.dataset.githubHost === button.dataset.teamGithub,
      );
      if (!host) return;
      button.disabled = true;
      HX.mount(host, HX.skeleton(2));
      try {
        const activity = await HX.api.get(
          "/executive/github/" + encodeURIComponent(button.dataset.teamGithub),
        );
        HX.mount(host, githubMarkup(activity));
      } catch (error) {
        HX.mount(host, HX.errorState(error));
      } finally {
        button.disabled = false;
      }
    });
  };

  /* -------------------- team workspace -------------------- */
  P.team = async ({ el }) => {
    HX.setTitle("Team workspace");
    await me(true);
    const t = ME.team,
      c = ME.edition.cfg;
    const open = ME.domain && ME.domain.openInnovation;
    const locked =
      c.problemSelectionLocked || t.challengeState !== "not_started";
    HX.mount(
      el,
      html`${head(
          "Team workspace",
          "Private to your team and the organisers.",
        )}${stateAlert()}
        <div class="cols">
          <div class="stack" style="--gap:24px">
            <section class="panel">
              <div class="panel-h"><h3>Team</h3></div>
              <dl class="kv panel-pad" style="padding-block:6px">
                <dt>Name</dt>
                <dd>${t.name}</dd>
                <dt>Domain</dt>
                <dd>${ME.domain ? ME.domain.name : "—"}</dd>
                <dt>Leader</dt>
                <dd>
                  ${(t.members.find((m) => m.role === "leader") || {}).name}
                </dd>
                <dt>Mentor</dt>
                <dd>
                  ${ME.mentor
                    ? html`${ME.mentor.name}<br /><span class="muted"
                          >${ME.mentor.clubAssignments &&
                          ME.mentor.clubAssignments.length
                            ? ME.mentor.clubAssignments
                                .map(
                                  (assignment) =>
                                    `${assignment.club} — ${assignment.designation}`,
                                )
                                .join(", ")
                            : `${ME.mentor.designation || ""} · ${ME.mentor.club || ""}`}</span
                        ><br /><a class="link" href="mailto:${ME.mentor.email}"
                          >${ME.mentor.email}</a
                        >`
                    : "Not assigned yet"}
                </dd>
                <dt>Repository</dt>
                <dd>
                  ${t.repoUrl
                    ? html`<a
                        class="link"
                        href="${t.repoUrl}"
                        target="_blank"
                        rel="noopener"
                        >${t.repoUrl}</a
                      >`
                    : "Not connected"}
                </dd>
              </dl>
            </section>
            <section class="panel">
              <div class="panel-h">
                <h3>Members</h3>
                ${HX.badge(t.members.length + " of " + t.size + " joined")}
              </div>
              <div class="table-wrap" style="border:0;border-radius:0">
                <table class="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Phone</th>
                      <th>College</th>
                      <th>Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${t.members.map(
                      (m) =>
                        html`<tr>
                          <td class="cell-main">${m.name}</td>
                          <td>${m.email}</td>
                          <td class="num">${m.phone}</td>
                          <td>${m.college}</td>
                          <td>${m.role === "leader" ? "Leader" : "Member"}</td>
                        </tr>`,
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
          <div class="stack" style="--gap:24px">
            <section class="panel">
              <div class="panel-h"><h3>Selected problem</h3></div>
              <div class="panel-pad">
                ${ME.problem
                  ? html`<h3>${ME.problem.title}</h3>
                      <p
                        class="muted"
                        style="margin-top:8px;white-space:pre-line"
                      >
                        ${ME.problem.description}
                      </p>`
                  : t.customProblem
                    ? html`<h3>${t.customProblem.title}</h3>
                        <p class="muted" style="margin-top:8px">
                          ${t.customProblem.description}
                        </p>`
                    : html`<p class="muted">
                        No problem selected yet.
                      </p>`}${isLeader() && approved() && !locked
                  ? html`<button
                      class="btn btn-ghost btn-sm"
                      style="margin-top:16px"
                      data-pick
                    >
                      ${icon("target", { size: 15 })}
                      ${ME.problem || t.customProblem ? "Change" : "Select"}
                      problem
                    </button>`
                  : isLeader() && locked
                    ? html`<p
                        class="muted"
                        style="margin-top:12px;font-size:.85rem"
                      >
                        ${icon("lock", { size: 13 })} Selection is locked.
                      </p>`
                    : ""}
              </div>
            </section>
            <section class="panel">
              <div class="panel-h"><h3>GitHub repository</h3></div>
              <div class="panel-pad">
                ${isLeader()
                  ? html`<p
                        class="muted"
                        style="font-size:.9rem;margin-bottom:12px"
                      >
                        Public repositories only.
                      </p>
                      <button class="btn btn-ghost btn-sm" data-repo>
                        ${icon("github", { size: 15 })}
                        ${t.repoUrl ? "Change" : "Connect"} repository
                      </button>`
                  : html`<p class="muted">
                      The team leader connects the repository.
                    </p>`}
              </div>
            </section>
            <section class="panel">
              <div class="panel-h">
                <h3>Challenge</h3>
                ${HX.status("challenge", t.challengeState)}
              </div>
              <div class="panel-pad">
                <a class="btn btn-primary btn-sm" href="challenge.html"
                  >Open challenge ${icon("arrow-right", { size: 14 })}</a
                >
              </div>
            </section>
          </div>
        </div>`,
    );
    HX.on(el, "click", "[data-repo]", async () => {
      const r = await HX.formModal({
        title: "Connect GitHub repository",
        fields: [
          {
            name: "url",
            label: "Public repository URL",
            type: "url",
            required: true,
            placeholder: "https://github.com/owner/repo",
            full: true,
            default: t.repoUrl,
          },
        ],
        submitLabel: "Connect",
        onSubmit: (v) => HX.api.put("/participant/repo", { url: v.url }),
      });
      if (r) {
        HX.toast("Repository connected", "ok");
        P.team({ el });
      }
    });
    HX.on(el, "click", "[data-pick]", async () => {
      const opts = ME.problems
        .filter((p) => p.domainId === t.domainId)
        .map((p) => ({ value: p.id, label: p.title }));
      if (open)
        opts.push({ value: "__custom", label: "Propose my own problem" });
      if (!opts.length) {
        HX.toast(
          "No problem statements have been released for your domain yet.",
          "err",
        );
        return;
      }
      const r = await HX.formModal({
        title: "Select problem",
        fields: [
          {
            name: "problemId",
            label: "Problem",
            type: "select",
            required: true,
            options: opts,
            full: true,
            default: t.problemId,
          },
          {
            name: "customTitle",
            label: "Your problem title",
            hint: "Only for “Propose my own problem”.",
            full: true,
            optional: true,
          },
          {
            name: "customDescription",
            label: "Describe the problem",
            type: "textarea",
            full: true,
            optional: true,
          },
        ],
        onSubmit: (v) =>
          HX.api.put(
            "/participant/problem",
            v.problemId === "__custom"
              ? {
                  customTitle: v.customTitle,
                  customDescription: v.customDescription,
                }
              : { problemId: v.problemId },
          ),
      });
      if (r) {
        HX.toast("Problem saved", "ok");
        P.team({ el });
      }
    });
  };

  /* -------------------- challenge -------------------- */
  let tm;
  P.challenge = async ({ el }) => {
    HX.setTitle("Challenge");
    clearInterval(tm);
    await me(true);
    const t = ME.team,
      hrs = 24;
    const draw = () => {
      const ch = ME.team.challenge,
        state = ME.team.challengeState;
      HX.mount(
        el,
        html`${head(
            "Challenge",
            "Every team shares the same global 24-hour event window.",
          )}
          <div class="timer-stage">
            ${state === "not_started"
              ? html`<span class="status status-neutral"
                    >Global event starts</span
                  >
                  <div class="timer-big" id="tb">--:--:--</div>
                  <p class="lede">
                    ${ch
                      ? "The event starts at " +
                        HX.fmt.dateTime(ch.startedAt) +
                        ". The clock will begin automatically for all teams."
                      : "The organisers have not published the global start time yet."}
                  </p>`
              : html`<span
                    class="status status-${state === "running"
                      ? "ok"
                      : "neutral"}"
                    >${state === "running"
                      ? "Clock running"
                      : "Challenge ended"}</span
                  >
                  <div class="timer-big" id="tb" aria-live="off">--:--:--</div>
                  <div class="timer-bar" aria-hidden="true">
                    <i id="tbar"></i>
                  </div>
                  <div class="timer-meta">
                    <span>Started<b>${HX.fmt.dateTime(ch.startedAt)}</b></span
                    ><span>Ends<b>${HX.fmt.dateTime(ch.endsAt)}</b></span
                    >${(ch.extensions || []).length
                      ? html`<span
                          >Admin adjustments<b>${ch.extensions.length}</b></span
                        >`
                      : ""}
                  </div>
                  ${state === "running"
                    ? html`<div class="row">
                        <a class="btn btn-primary" href="github-activity.html"
                          >View GitHub activity
                          ${icon("arrow-right", { size: 15 })}</a
                        >
                      </div>`
                    : ""}`}
          </div>
          ${ME.problem || t.customProblem
            ? html`<section class="panel" style="margin-top:24px">
                <div class="panel-h"><h3>Your brief</h3></div>
                <div class="panel-pad">
                  <h3>${(ME.problem || t.customProblem).title}</h3>
                  <p
                    style="white-space:pre-line;margin-top:10px;color:var(--ink-2)"
                  >
                    ${(ME.problem || t.customProblem).description}
                  </p>
                  ${ME.problem && ME.problem.outcome
                    ? html`<h4 style="margin-top:20px">Expected outcome</h4>
                        <p style="white-space:pre-line">
                          ${ME.problem.outcome}
                        </p>`
                    : ""}${ME.problem && ME.problem.constraints
                    ? html`<h4 style="margin-top:20px">Constraints</h4>
                        <p style="white-space:pre-line">
                          ${ME.problem.constraints}
                        </p>`
                    : ""}
                </div>
              </section>`
            : html`<div style="margin-top:24px">
                ${HX.empty({
                  icon: "file-text",
                  title: "No problem selected",
                  text: "Select a problem in the team workspace.",
                  action:
                    '<a class="btn btn-ghost btn-sm" href="team.html">Team workspace</a>',
                })}
              </div>`}`,
      );
      if (ch && (state === "running" || state === "not_started")) {
        const tb = $("#tb"),
          bar = $("#tbar"),
          total = ch.endsAt - ch.startedAt;
        const upd = () => {
          const target = state === "not_started" ? ch.startedAt : ch.endsAt,
            left = target - HX.now();
          if (tb) tb.textContent = HX.fmt.hms(left);
          if (tb)
            tb.classList.toggle("low", state === "running" && left < 6 * 36e5);
          if (tb)
            tb.classList.toggle("crit", state === "running" && left < 36e5);
          if (bar) bar.style.width = Math.max(0, (left / total) * 100) + "%";
          if (left <= 0) {
            clearInterval(tm);
            me(true).then(draw);
          }
        };
        upd();
        tm = setInterval(upd, 1000);
      } else if (ch && $("#tb")) $("#tb").textContent = "00:00:00";
    };
    draw();
    setInterval(() => {
      if (navigator.onLine)
        me(true)
          .then(draw)
          .catch(() => {});
    }, 60000);
  };

  /* -------------------- github activity -------------------- */
  P["github-activity"] = async ({ el }) => {
    HX.setTitle("GitHub activity");
    await me(true);
    const load = async () => {
      HX.mount($("#gh", el), HX.skeleton(3));
      const g = await HX.api.get("/participant/github");
      if (!g.connected)
        return HX.mount(
          $("#gh", el),
          HX.empty({
            icon: "github",
            title: "No repository connected",
            text: isLeader()
              ? "Connect your public repository from the team workspace."
              : "Your team leader connects the repository.",
            action:
              '<a class="btn btn-primary btn-sm" href="team.html">Team workspace</a>',
          }),
        );
      if (g.error)
        return HX.mount($("#gh", el), HX.errorState({ message: g.error }));
      const authors = [...new Set(g.commits.map((c) => c.author))];
      HX.mount(
        $("#gh", el),
        html`<div class="tiles" style="margin-bottom:24px">
            ${tile(
              "Repository",
              html`<a
                class="link"
                href="${g.repo.url}"
                target="_blank"
                rel="noopener"
                >${g.repo.fullName}</a
              >`,
            )}${tile(
              "Latest activity",
              g.commits[0] ? HX.fmt.dateTime(g.commits[0].date) : "None",
            )}${tile("Commits fetched", g.commits.length)}${tile(
              "Authors",
              authors.length,
            )}${tile("Branches", g.branches.length)}
          </div>
          <div class="cols">
            <section class="panel">
              <div class="panel-h"><h3>Commits</h3></div>
              ${g.commits.length
                ? g.commits.map(
                    (c) =>
                      html`<div class="commit">
                        ${icon("git-commit", { size: 18 })}
                        <div>
                          <a href="${c.url}" target="_blank" rel="noopener"
                            ><b>${c.message}</b></a
                          ><br /><code>${c.sha.slice(0, 7)}</code> · ${c.author}
                        </div>
                        <small>${HX.fmt.dateTime(c.date)}</small>
                      </div>`,
                  )
                : html`<p class="muted panel-pad">No commits yet.</p>`}
            </section>
            <div class="stack" style="--gap:24px">
              <section class="panel">
                <div class="panel-h"><h3>Pushes</h3></div>
                ${g.pushes.length
                  ? html`<ul class="list-rows">
                      ${g.pushes.slice(0, 8).map(
                        (p) =>
                          html`<li>
                            <span
                              >${p.actor}<span class="sub"
                                >${icon("git-branch", { size: 12 })} ${p.branch}
                                · ${p.commits} commit(s)</span
                              ></span
                            ><span class="sub mono">${HX.fmt.rel(p.at)}</span>
                          </li>`,
                      )}
                    </ul>`
                  : html`<p class="muted panel-pad">No recent push events.</p>`}
              </section>
              <section class="panel">
                <div class="panel-h"><h3>Branches</h3></div>
                <div class="panel-pad row">
                  ${g.branches.map((b) => html`<span class="chip">${b}</span>`)}
                </div>
              </section>
              <section class="panel">
                <div class="panel-h"><h3>Latest file changes</h3></div>
                ${g.latestFiles.length
                  ? html`<ul class="list-rows">
                      ${g.latestFiles.map(
                        (f) =>
                          html`<li>
                            <span
                              class="mono"
                              style="font-size:.8rem;overflow-wrap:anywhere"
                              >${f.name}</span
                            ><span class="sub mono"
                              >+${f.additions} −${f.deletions}</span
                            >
                          </li>`,
                      )}
                    </ul>`
                  : html`<p class="muted panel-pad">No file data.</p>`}
              </section>
            </div>
          </div>`,
      );
    };
    HX.mount(
      el,
      html`${head(
          "GitHub activity",
          "Visible to your team and the organisers only.",
        )}
        <div class="row" style="margin:-8px 0 20px">
          <button class="btn btn-ghost btn-sm" data-refresh>
            ${icon("refresh", { size: 14 })} Refresh
          </button>
        </div>
        <div id="gh"></div>`,
    );
    HX.on(el, "click", "[data-refresh]", load);
    await load();
  };
})(window.HX);
