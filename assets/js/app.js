/* app.js — core utilities, templating, formatting, UI primitives and boot sequence */
(function (HX) {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  HX.$ = $;
  HX.$$ = $$;

  /* ------------------------------ safe templating ------------------------------ */
  class Safe {
    constructor(s) {
      this.s = s;
    }
    toString() {
      return this.s;
    }
  }
  HX.raw = (s) => new Safe(s);
  HX.esc = (v) =>
    String(v == null ? "" : v).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const part = (v) =>
    v instanceof Safe
      ? v.s
      : Array.isArray(v)
        ? v.map(part).join("")
        : v === false || v == null
          ? ""
          : HX.esc(v);
  HX.html = (strs, ...vals) => {
    let o = strs[0];
    vals.forEach((v, i) => {
      o += part(v) + strs[i + 1];
    });
    return new Safe(o);
  };
  HX.mount = (el, safe) => {
    el.innerHTML = safe instanceof Safe ? safe.s : String(safe);
    return el;
  };
  const html = HX.html,
    raw = HX.raw,
    icon = (n, o) => HX.icon(n, o);

  HX.passwordToggle = (root) => {
    root.querySelectorAll('input[type="password"]').forEach((input) => {
      if (input.closest(".password-input")) return;
      const wrapper = document.createElement("span");
      wrapper.className = "password-input";
      const toggle = document.createElement("button");
      toggle.className = "password-toggle";
      toggle.type = "button";
      const label =
        input.labels[0]?.childNodes[0]?.textContent.trim() ||
        input.name ||
        "password";
      toggle.setAttribute("aria-label", "Show " + label);
      toggle.setAttribute("aria-pressed", "false");
      toggle.innerHTML = icon("eye", { size: 16 }).s;
      input.parentNode.insertBefore(wrapper, input);
      wrapper.append(input, toggle);
      toggle.addEventListener("click", () => {
        const visible = input.type === "password";
        input.type = visible ? "text" : "password";
        toggle.setAttribute("aria-pressed", String(visible));
        toggle.setAttribute(
          "aria-label",
          (visible ? "Hide " : "Show ") + label,
        );
      });
    });
  };

  HX.on = (root, evt, sel, fn) =>
    root.addEventListener(evt, (e) => {
      const t = e.target.closest(sel);
      if (t && root.contains(t)) fn(e, t);
    });
  HX.debounce = (fn, ms) => {
    let t;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms || 200);
    };
  };
  HX.params = () => new URLSearchParams(location.search);
  HX.url = (p) => (HX.root || "") + p;
  HX.store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {
        /* ignore */
      }
    },
  };

  /* ------------------------------ time (Asia/Kolkata, server-authoritative) ------------------------------ */
  HX.clock = { offset: 0 };
  HX.setClock = (serverTime) => {
    if (serverTime) HX.clock.offset = serverTime - Date.now();
  };
  HX.now = () => Date.now() + HX.clock.offset;
  const TZ = HX.cfg.timezone,
    LOC = HX.cfg.locale;
  const dtf = (o) =>
    new Intl.DateTimeFormat(LOC, Object.assign({ timeZone: TZ }, o));
  const P = (v) => (typeof v === "number" ? v : Date.parse(v));
  HX.fmt = {
    date: (v) =>
      v
        ? dtf({ day: "numeric", month: "short", year: "numeric" }).format(P(v))
        : "—",
    dateLong: (v) =>
      v
        ? dtf({
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(P(v))
        : "—",
    day: (v) => dtf({ day: "2-digit" }).format(P(v)),
    mon: (v) => dtf({ month: "short" }).format(P(v)).toUpperCase(),
    time: (v) =>
      v
        ? dtf({ hour: "numeric", minute: "2-digit", hour12: true }).format(P(v))
        : "—",
    dateTime: (v, includeTimezone = true) =>
      v
        ? dtf({
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          }).format(P(v)) + (includeTimezone ? " IST" : "")
        : "—",
    clock12(hhmm) {
      if (!hhmm) return "";
      const [h, m] = hhmm.split(":").map(Number);
      return (
        (h % 12 || 12) +
        ":" +
        String(m).padStart(2, "0") +
        " " +
        (h < 12 ? "AM" : "PM")
      );
    },
    money: (n) => "₹" + Number(n || 0).toLocaleString(LOC),
    rel(v) {
      const d = P(v) - HX.now(),
        a = Math.abs(d),
        s = d < 0 ? " ago" : "";
      const pre = d >= 0 ? "in " : "";
      if (a < 6e4) return "just now";
      if (a < 36e5) return pre + Math.round(a / 6e4) + " min" + s;
      if (a < 864e5) return pre + Math.round(a / 36e5) + " h" + s;
      return pre + Math.round(a / 864e5) + " d" + s;
    },
    /* "2026-12-20" + "09:00" (IST wall time) -> epoch ms */
    wall: (date, hhmm) =>
      Date.parse(date + "T" + (hhmm || "00:00") + ":00+05:30"),
    istLocalToIso: (v) => (v ? v + ":00+05:30" : null),
    isoToIstLocal(iso) {
      if (!iso) return "";
      const d = new Date(P(iso) + 5.5 * 36e5);
      return d.toISOString().slice(0, 16);
    },
    hms(ms) {
      ms = Math.max(0, ms);
      const s = Math.floor(ms / 1000);
      return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
    },
    bytes: (n) =>
      n > 1048576
        ? (n / 1048576).toFixed(1) + " MB"
        : Math.ceil(n / 1024) + " KB",
  };

  /* ------------------------------ brand + event state ------------------------------ */
  HX.brand = {
    year: () => String((HX.ed && HX.ed.edition) || "2027").trim(),
    name: () => "KQuest " + HX.brand.year(),
  };
  HX.eventState = function (cfg) {
    cfg = cfg || HX.ed;
    if (!cfg) return { key: "none", label: "Not announced", tone: "neutral" };
    const now = HX.now(),
      dl = cfg.registrationDeadline
        ? Date.parse(cfg.registrationDeadline)
        : null,
      ev = cfg.eventDate ? Date.parse(cfg.eventDate) : null;
    if (cfg.registrationStatus === "open" && (!dl || now < dl))
      return { key: "open", label: "Registration open", tone: "ok" };
    if (cfg.registrationStatus === "upcoming")
      return {
        key: "upcoming",
        label: "Registration opening soon",
        tone: "info",
      };
    if (
      cfg.registrationStatus === "ended" ||
      (ev && now > ev + (cfg.eventDuration || 24) * 36e5 + 864e5)
    )
      return { key: "ended", label: "Event concluded", tone: "neutral" };
    return { key: "closed", label: "Registration closed", tone: "warn" };
  };
  HX.setTitle = (t) => {
    document.title = [t, HX.brand.name(), "KIOT Hackathon"]
      .filter(Boolean)
      .join(" | ");
  };

  /* ------------------------------ UI snippets ------------------------------ */
  HX.badge = (text, tone) =>
    html`<span class="badge badge-${tone || "neutral"}">${text}</span>`;
  const MAP = {
    payment: {
      pending: ["Pending verification", "warn"],
      verified: ["Verified", "ok"],
      rejected: ["Rejected", "err"],
      not_required: ["Not required", "neutral"],
    },
    approval: {
      pending: ["Pending review", "warn"],
      approved: ["Approved", "ok"],
      rejected: ["Rejected", "err"],
      correction: ["Correction requested", "info"],
    },
    challenge: {
      not_started: ["Not started", "neutral"],
      running: ["In progress", "info"],
      ended: ["Ended", "neutral"],
    },
    exec: {
      pending: ["Pending", "warn"],
      approved: ["Approved", "ok"],
      rejected: ["Rejected", "err"],
    },
    publish: {
      published: ["Published", "ok"],
      draft: ["Draft", "neutral"],
      completed: ["Completed", "neutral"],
    },
  };
  HX.status = (kind, v) => {
    const m = (MAP[kind] || {})[v] || [v || "—", "neutral"];
    return html`<span class="badge badge-${m[1]}"
      ><i class="dot"></i>${m[0]}</span
    >`;
  };
  HX.empty = (o) =>
    html`<div class="empty">
      <div class="empty-ic">${icon(o.icon || "layers", { size: 22 })}</div>
      <h3>${o.title}</h3>
      ${o.text ? html`<p>${o.text}</p>` : ""}${o.action ? raw(o.action) : ""}
    </div>`;
  HX.skeleton = (n, cls) =>
    html`<div
      class="skel-wrap ${cls || ""}"
      aria-busy="true"
      aria-label="Loading"
    >
      ${Array.from({ length: n || 3 }, () => html`<div class="skel"></div>`)}
    </div>`;
  HX.errorState = (e) =>
    html`<div class="empty empty-err">
      <div class="empty-ic">${icon("alert-triangle", { size: 22 })}</div>
      <h3>Something went wrong</h3>
      <p>${(e && e.message) || "Unexpected error."}</p>
      <button class="btn btn-ghost btn-sm" data-retry>
        ${icon("refresh", { size: 14 })} Try again
      </button>
    </div>`;
  HX.copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      HX.toast("Copied to clipboard", "ok");
    } catch (e) {
      HX.toast("Copy failed", "err");
    }
  };

  /* reveal on scroll */
  HX.reveal = function (root) {
    const els = $$(".reveal:not(.in)", root || document);
    if (!els.length) return;
    if (
      !("IntersectionObserver" in window) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      els.forEach((e) => e.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (en) =>
        en.forEach((x) => {
          if (x.isIntersecting) {
            x.target.classList.add("in");
            io.unobserve(x.target);
          }
        }),
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    els.forEach((e) => io.observe(e));
    /* safety: nothing may stay invisible forever (print, bots, odd viewports) */
    setTimeout(() => els.forEach((e) => e.classList.add("in")), 2500);
  };

  /* countdown ticker */
  HX.countdownHtml = (iso, label, cls) =>
    html`<div
      class="cd ${cls || ""}"
      data-target="${iso}"
      role="timer"
      aria-label="${label}"
    >
      <div><b data-u="d">--</b><span>days</span></div>
      <div><b data-u="h">--</b><span>hrs</span></div>
      <div><b data-u="m">--</b><span>min</span></div>
      <div><b data-u="s">--</b><span>sec</span></div>
    </div>`;
  function tick() {
    $$(".cd[data-target]").forEach((el) => {
      let ms = Math.max(0, Date.parse(el.dataset.target) - HX.now());
      const s = Math.floor(ms / 1000);
      const v = {
        d: Math.floor(s / 86400),
        h: Math.floor((s % 86400) / 3600),
        m: Math.floor((s % 3600) / 60),
        s: s % 60,
      };
      Object.keys(v).forEach((k) => {
        const b = el.querySelector('[data-u="' + k + '"]');
        const t = String(v[k]).padStart(2, "0");
        if (b && b.textContent !== t) {
          b.textContent = t;
          if (k === "s") {
            b.classList.remove("tick");
            void b.offsetWidth;
            b.classList.add("tick");
          }
        }
      });
      el.classList.toggle("is-zero", ms === 0);
    });
  }
  HX.startTicker = () => {
    tick();
    if (!HX._tk) HX._tk = setInterval(tick, 1000);
  };

  /* ------------------------------ toast / modal ------------------------------ */
  function layer() {
    let l = $("#hx-layer");
    if (!l) {
      l = document.createElement("div");
      l.id = "hx-layer";
      document.body.appendChild(l);
    }
    return l;
  }
  HX.toast = function (msg, tone) {
    let t = $(".toasts", layer());
    if (!t) {
      t = document.createElement("div");
      t.className = "toasts";
      t.setAttribute("aria-live", "polite");
      layer().appendChild(t);
    }
    const el = document.createElement("div");
    el.className = "toast toast-" + (tone || "info");
    el.innerHTML =
      '<span class="toast-ic">' +
      icon(
        tone === "err"
          ? "alert-triangle"
          : tone === "ok"
            ? "check-circle"
            : "info",
        { size: 16 },
      ).s +
      "</span><span>" +
      HX.esc(msg) +
      "</span>";
    t.appendChild(el);
    requestAnimationFrame(() => el.classList.add("in"));
    setTimeout(
      () => {
        el.classList.remove("in");
        setTimeout(() => el.remove(), 300);
      },
      tone === "err" ? 6000 : 3800,
    );
  };
  HX.modal = function (o) {
    const prev = document.activeElement;
    const wrap = document.createElement("div");
    wrap.className = "modal-wrap" + (o.drawer ? " is-drawer" : "");
    wrap.innerHTML =
      '<div class="modal-scrim" data-close></div><div class="modal ' +
      (o.size ? "modal-" + o.size : "") +
      '" role="dialog" aria-modal="true" aria-labelledby="mdl-t" tabindex="-1"><header class="modal-h"><h2 id="mdl-t">' +
      HX.esc(o.title || "") +
      '</h2><button class="btn btn-icon btn-subtle" data-close aria-label="Close">' +
      icon("x").s +
      '</button></header><div class="modal-b"></div>' +
      (o.footer ? '<footer class="modal-f"></footer>' : "") +
      "</div>";
    layer().appendChild(wrap);
    const body = $(".modal-b", wrap);
    HX.mount(body, o.body || "");
    if (o.footer) HX.mount($(".modal-f", wrap), o.footer);
    document.body.classList.add("no-scroll");
    requestAnimationFrame(() => wrap.classList.add("in"));
    const m = $(".modal", wrap);
    m.focus();
    let done = false;
    const isTopModal = () => {
      const modals = document.querySelectorAll(".modal-wrap");
      return modals[modals.length - 1] === wrap;
    };
    const close = (val) => {
      if (done) return;
      done = true;
      wrap.classList.remove("in");
      document.removeEventListener("keydown", key);
      setTimeout(() => {
        wrap.remove();
        if (!document.querySelector(".modal-wrap"))
          document.body.classList.remove("no-scroll");
      }, 220);
      if (prev && prev.focus) prev.focus();
      if (o.onClose) o.onClose(val);
    };
    const key = (e) => {
      if (e.key === "Escape" && isTopModal()) close(null);
      if (e.key === "Tab" && isTopModal()) {
        const f = $$(
          'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])',
          m,
        ).filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        const a = f[0],
          z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    wrap.addEventListener("click", (e) => {
      if (isTopModal() && e.target.closest("[data-close]")) close(null);
    });
    return { el: wrap, body, footer: $(".modal-f", wrap), close };
  };
  HX.confirm = (o) =>
    new Promise((res) => {
      const needs = o.typeText
        ? html`<div class="field">
            <label for="cf-t"
              >Type <b class="mono">${o.typeText}</b> to confirm</label
            ><input class="input" id="cf-t" autocomplete="off" />
          </div>`
        : "";
      const m = HX.modal({
        title: o.title,
        size: "sm",
        body: html`<p class="modal-text">${o.message}</p>
          ${needs}`,
        footer: html`<button class="btn btn-ghost" data-close>Cancel</button
          ><button
            class="btn ${o.tone === "danger" ? "btn-danger" : "btn-primary"}"
            data-ok
            ${o.typeText ? "disabled" : ""}
          >
            ${o.confirmLabel || "Confirm"}
          </button>`,
        onClose: (v) => res(v === true),
      });
      const ok = $("[data-ok]", m.el);
      if (o.typeText)
        $("#cf-t", m.el).addEventListener("input", (e) => {
          ok.disabled = e.target.value.trim() !== o.typeText;
        });
      ok.addEventListener("click", () => m.close(true));
    });
  /* form modal: fields + async submit (errors shown inline) -> resolves result or null */
  HX.formModal = (o) =>
    new Promise((res) => {
      const m = HX.modal({
        title: o.title,
        size: o.size || "md",
        drawer: o.drawer,
        body: html`<form class="form-grid" novalidate id="fm">
          ${o.intro
            ? html`<p class="field-full modal-text">${o.intro}</p>`
            : ""}${HX.fields.render(o.fields, o.values || {})}
          <p class="form-err field-full" role="alert" hidden></p>
        </form>`,
        footer: html`<button class="btn btn-ghost" data-close>Cancel</button
          ><button
            class="btn ${o.tone === "danger" ? "btn-danger" : "btn-primary"}"
            data-submit
          >
            ${o.submitLabel || "Save"}
          </button>`,
        onClose: (v) => res(v === undefined ? null : v),
      });
      const form = $("#fm", m.el),
        btn = $("[data-submit]", m.el);
      HX.fields.bind(form);
      const go = async () => {
        if (btn.disabled) return;
        const vals = HX.fields.read(form, o.fields),
          errs = HX.fields.validate(o.fields, vals);
        HX.fields.showErrors(form, errs);
        if (Object.keys(errs).length) {
          const f = form.querySelector('[aria-invalid="true"]');
          if (f) f.focus();
          return;
        }
        btn.disabled = true;
        btn.classList.add("is-loading");
        const fe = $(".form-err", form);
        fe.hidden = true;
        try {
          const r = o.onSubmit ? await o.onSubmit(vals) : vals;
          m.close(r === undefined ? true : r);
        } catch (e) {
          btn.disabled = false;
          btn.classList.remove("is-loading");
          if (e.fields) HX.fields.showErrors(form, e.fields);
          fe.textContent = e.message;
          fe.hidden = false;
        }
      };
      btn.addEventListener("click", go);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        go();
      });
    });

  /* ------------------------------ form fields ------------------------------ */
  const fid = (n) => "f-" + n;
  HX.fields = {
    render(defs, values) {
      values = values || {};
      return defs.map((d) => {
        if (d.type === "heading")
          return html`<h3 class="field-full form-sub">${d.label}</h3>`;
        const id = fid(d.name),
          v =
            values[d.name] == null
              ? d.default == null
                ? ""
                : d.default
              : values[d.name];
        const req = d.required ? " required" : "",
          ar =
            ' aria-describedby="' +
            id +
            "-err" +
            (d.hint ? " " + id + "-h" : "") +
            '"';
        let c;
        const attrs =
          (d.placeholder
            ? ' placeholder="' + HX.esc(d.placeholder) + '"'
            : "") +
          (d.autocomplete ? ' autocomplete="' + d.autocomplete + '"' : "") +
          (d.readonly ? " readonly" : "") +
          (d.maxlength ? ' maxlength="' + d.maxlength + '"' : "") +
          (d.minlength ? ' minlength="' + d.minlength + '"' : "") +
          (d.min != null ? ' min="' + d.min + '"' : "") +
          (d.max != null ? ' max="' + d.max + '"' : "");
        const t = d.type || "text";
        if (t === "textarea")
          c = html`<textarea
            class="input"
            id="${id}"
            name="${d.name}"
            rows="${d.rows || 4}"
            ${raw(req + ar + attrs)}
          >
${v}</textarea
          >`;
        else if (t === "list")
          c = html`<textarea
            class="input"
            id="${id}"
            name="${d.name}"
            rows="${d.rows || 4}"
            ${raw(req + ar + attrs)}
          >
${Array.isArray(v) ? v.join("\n") : v}</textarea
          >`;
        else if (t === "multiselect")
          c = html`<div
            class="multi-options"
            id="${id}"
            role="group"
            aria-labelledby="${id}-label"
            aria-describedby="${id}-err${d.hint ? " " + id + "-h" : ""}"
            aria-required="${d.required ? "true" : "false"}"
            tabindex="-1"
          >
            ${(d.options || []).map((o) => {
              const ov = typeof o === "object" ? o.value : o,
                ol = typeof o === "object" ? o.label : o,
                selectedValues = Array.isArray(v) ? v.map(String) : [];
              return html`<label class="multi-option">
                <input
                  type="checkbox"
                  name="${d.name}"
                  value="${ov}"
                  ${selectedValues.includes(String(ov))
                    ? raw("checked")
                    : ""}
                />
                <span class="multi-option-check" aria-hidden="true"
                  >${icon("check", { size: 12, stroke: 3 })}</span
                ><span class="multi-option-label">${ol}</span>
              </label>`;
            })}
          </div>`;
        else if (t === "clubassignments") {
          const assignments = Array.isArray(v) ? v : [];
          c = html`<div
            class="club-assignment-list multi-options"
            id="${id}"
            role="group"
            aria-labelledby="${id}-label"
            aria-describedby="${id}-err${d.hint ? " " + id + "-h" : ""}"
            aria-required="${d.required ? "true" : "false"}"
            tabindex="-1"
          >
            ${(d.options || []).map((option) => {
              const clubId =
                  typeof option === "object" ? option.value : option,
                clubName =
                  typeof option === "object" ? option.label : option,
                assignment = assignments.find(
                  (item) => String(item.clubId) === String(clubId),
                ),
                designationId = assignment
                  ? String(assignment.designationId || "")
                  : "";
              return html`<div class="club-assignment">
                <label class="multi-option">
                  <input
                    type="checkbox"
                    value="${clubId}"
                    data-club-assignment-toggle
                    ${assignment ? raw("checked") : ""}
                  />
                  <span class="multi-option-check" aria-hidden="true"
                    >${icon("check", { size: 12, stroke: 3 })}</span
                  ><span class="multi-option-label">${clubName}</span>
                </label>
                <div
                  class="club-assignment-designation"
                  data-club-assignment-designation="${clubId}"
                  ${assignment ? "" : raw("hidden")}
                >
                  <label for="${id}-designation-${clubId}"
                    >Designation for ${clubName}</label
                  >
                  <select
                    class="input"
                    id="${id}-designation-${clubId}"
                    data-club-designation="${clubId}"
                  >
                    <option value="">Select designation…</option>
                    ${(d.designationOptions || []).map((designation) => {
                      const value =
                          typeof designation === "object"
                            ? designation.value
                            : designation,
                        label =
                          typeof designation === "object"
                            ? designation.label
                            : designation;
                      return html`<option
                        value="${value}"
                        ${String(value) === designationId
                          ? raw("selected")
                          : ""}
                        >${label}</option
                      >`;
                    })}
                  </select>
                </div>
              </div>`;
            })}
          </div>`;
        } else if (t === "suggest")
          c = html`<input
            class="input"
            type="text"
            id="${id}"
            name="${d.name}"
            list="${id}-options"
            value="${v}"
            ${raw(req + ar + attrs)}
          /><datalist id="${id}-options">
            ${(d.options || []).map((option) => {
              const value =
                typeof option === "object" ? option.value : option;
              return html`<option value="${value}"></option>`;
            })}
          </datalist>`;
        else if (t === "select")
          c = html`<select
            class="input"
            id="${id}"
            name="${d.name}"
            ${raw(req + ar)}
          >
            <option value="">${d.placeholder || "Select…"}</option>
            ${(d.options || []).map((o) => {
              const ov = typeof o === "object" ? o.value : o,
                ol = typeof o === "object" ? o.label : o;
              return html`<option
                value="${ov}"
                ${String(ov) === String(v) ? raw("selected") : ""}
              >
                ${ol}
              </option>`;
            })}
          </select>`;
        else if (t === "checkbox")
          return html`<div
            class="field ${d.full === false ? "" : "field-full"}"
            data-field="${d.name}"
          >
            <label class="check"
              ><input
                type="checkbox"
                id="${id}"
                name="${d.name}"
                ${v ? raw("checked") : ""}
              /><span class="check-box"
                >${icon("check", { size: 12, stroke: 3 })}</span
              ><span>${d.label}</span></label
            >${d.hint
              ? html`<p class="field-hint" id="${id}-h">${d.hint}</p>`
              : ""}
            <p class="field-err" id="${id}-err" role="alert"></p>
          </div>`;
        else if (t === "file")
          c = html`<div class="file">
            <input
              class="file-input"
              type="file"
              id="${id}"
              name="${d.name}"
              accept="${d.accept || HX.cfg.uploads.acceptAttr}"
              ${raw(req + ar)}
            /><label for="${id}" class="file-drop"
              >${icon("upload", { size: 18 })}<span class="file-main"
                ><b class="file-name"
                  >${d.current
                    ? "Current file kept — choose to replace"
                    : "Choose a file"}</b
                ><small
                  >${d.fileHint || "PDF, JPG, PNG or WebP · max 5 MB"}</small
                ></span
              ><img class="file-thumb" alt="" hidden
            /></label>
          </div>`;
        else if (t === "datetime")
          c = html`<input
            class="input"
            type="datetime-local"
            id="${id}"
            name="${d.name}"
            value="${HX.fmt.isoToIstLocal(v)}"
            ${raw(req + ar)}
          />`;
        else
          c = html`<input
            class="input"
            type="${t}"
            id="${id}"
            name="${d.name}"
            value="${v}"
            ${raw(
              req +
                ar +
                attrs +
                (t === "number"
                  ? ' step="' + (d.step || 1) + '" inputmode="numeric"'
                  : ""),
            )}
          />`;
        const fieldLabel = html`${d.label}${d.required
          ? html`<i class="req" aria-hidden="true">*</i>`
          : ""}${d.optional
          ? html`<small class="opt">Optional</small>`
          : ""}`;
        return html`<div
          class="field ${d.full ? "field-full" : ""}"
          data-field="${d.name}"
        >
          ${t === "multiselect" || t === "clubassignments"
            ? html`<span class="field-label" id="${id}-label"
                >${fieldLabel}</span
              >`
            : html`<label for="${id}">${fieldLabel}</label>`}${c}${d.hint
            ? html`<p class="field-hint" id="${id}-h">${d.hint}</p>`
            : ""}
          <p class="field-err" id="${id}-err" role="alert"></p>
        </div>`;
      });
    },
    bind(form) {
      form.addEventListener("change", (e) => {
        const i = e.target;
        if (i.matches("[data-club-assignment-toggle]")) {
          const assignment = Array.from(
            form.querySelectorAll("[data-club-assignment-designation]"),
          ).find(
            (row) =>
              row.dataset.clubAssignmentDesignation === i.value,
          );
          if (assignment) assignment.hidden = !i.checked;
          return;
        }
        if (i.type !== "file") return;
        const f = i.files[0],
          lab = form.querySelector('label.file-drop[for="' + i.id + '"]');
        if (!lab) return;
        const n = lab.querySelector(".file-name"),
          th = lab.querySelector(".file-thumb");
        if (!f) {
          n.textContent = "Choose a file";
          th.hidden = true;
          return;
        }
        n.textContent = f.name + " · " + HX.fmt.bytes(f.size);
        if (/^image\//.test(f.type)) {
          th.src = URL.createObjectURL(f);
          th.hidden = false;
        } else th.hidden = true;
        const err = HX.fields.fileError(f);
        HX.fields.showErrors(form, { [i.name]: err || "" });
      });
      form.addEventListener(
        "blur",
        (e) => {
          const i = e.target;
          if (
            i.dataset &&
            i.closest("[data-field]") &&
            i.required &&
            i.type !== "file"
          ) {
            const w = i.closest("[data-field]");
            if (!i.value.trim())
              HX.fields.showErrors(form, { [w.dataset.field]: "Required" });
            else HX.fields.showErrors(form, { [w.dataset.field]: "" });
          }
        },
        true,
      );
    },
    fileError(f) {
      if (!f) return null;
      if (f.size > HX.cfg.uploads.maxBytes) return "File exceeds 5 MB";
      if (!HX.cfg.uploads.accept.includes(f.type))
        return "Only PDF, JPG, PNG or WebP files";
      return null;
    },
    read(form, defs) {
      const v = {};
      defs.forEach((d) => {
        if (d.type === "heading") return;
        if (d.type === "multiselect") {
          v[d.name] = Array.from(form.elements)
            .filter(
              (control) =>
                control.name === d.name &&
                control.type === "checkbox" &&
                control.checked,
            )
            .map((control) => control.value.trim());
          return;
        }
        if (d.type === "clubassignments") {
          const designations = Array.from(
            form.querySelectorAll("[data-club-designation]"),
          );
          v[d.name] = Array.from(
            form.querySelectorAll("[data-club-assignment-toggle]:checked"),
          ).map((toggle) => {
            const designation = designations.find(
              (control) =>
                control.dataset.clubDesignation === toggle.value,
            );
            return {
              clubId: toggle.value,
              designationId: designation ? designation.value.trim() : "",
            };
          });
          return;
        }
        const el = form.elements[d.name];
        if (!el) return;
        const t = d.type || "text";
        if (t === "checkbox") v[d.name] = el.checked;
        else if (t === "file") v[d.name] = el.files[0] || null;
        else if (t === "list")
          v[d.name] = el.value
            .split("\n")
            .map((x) => x.trim())
            .filter(Boolean);
        else if (t === "number")
          v[d.name] = el.value === "" ? null : Number(el.value);
        else if (t === "datetime") v[d.name] = HX.fmt.istLocalToIso(el.value);
        else v[d.name] = t === "password" ? el.value : el.value.trim();
      });
      return v;
    },
    validate(defs, v) {
      const e = {};
      const em = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      defs.forEach((d) => {
        if (d.type === "heading" || d.skip) return;
        const val = v[d.name],
          t = d.type || "text";
        const empty =
          val == null ||
          val === "" ||
          (Array.isArray(val) && !val.length) ||
          (val === false && t !== "checkbox");
        if (
          d.required &&
          (empty || (t === "checkbox" && !val)) &&
          !(t === "file" && d.current)
        ) {
          e[d.name] =
            t === "file"
              ? "Upload required"
              : t === "checkbox"
                ? "Please accept to continue"
                : "Required";
          return;
        }
        if (empty) return;
        if (
          t === "clubassignments" &&
          val.some((assignment) => !assignment.designationId)
        ) {
          e[d.name] = "Choose a designation for each selected club.";
          return;
        }
        if (t === "email" && !em.test(val))
          e[d.name] = "Enter a valid email address";
        else if (
          t === "tel" &&
          !/^\+?[0-9]{10,13}$/.test(String(val).replace(/[\s-]/g, ""))
        )
          e[d.name] = "Enter a valid phone number";
        else if (t === "url" && !/^https?:\/\/\S+\.\S+/i.test(val))
          e[d.name] = "Enter a full URL starting with https://";
        else if (
          t === "number" &&
          ((d.min != null && val < d.min) || (d.max != null && val > d.max))
        )
          e[d.name] = "Must be between " + d.min + " and " + d.max;
        else if (d.minlength && val.length < d.minlength)
          e[d.name] = "Use at least " + d.minlength + " characters.";
        else if (t === "file") {
          const fe = HX.fields.fileError(val);
          if (fe) e[d.name] = fe;
        } else if (d.pattern && !new RegExp(d.pattern).test(val))
          e[d.name] = d.patternMsg || "Invalid format";
        if (!e[d.name] && d.validate) {
          const m = d.validate(val, v);
          if (m) e[d.name] = m;
        }
      });
      return e;
    },
    showErrors(form, errs) {
      Object.keys(errs).forEach((k) => {
        const w = form.querySelector('[data-field="' + k + '"]');
        if (!w) return;
        const p = w.querySelector(".field-err"),
          i = w.querySelector(".multi-options, input, select, textarea");
        p.textContent = errs[k] || "";
        w.classList.toggle("has-err", !!errs[k]);
        if (i) i.setAttribute("aria-invalid", errs[k] ? "true" : "false");
      });
    },
  };

  HX.cropSquarePhoto = async function (file) {
    if (!file) throw new Error("Choose an image file to crop.");
    const fileError = HX.fields.fileError(file);
    if (fileError) throw new Error(fileError);
    if (!file.type.startsWith("image/"))
      throw new Error("Choose an image file to crop.");

    const image = new Image();
    const sourceUrl = URL.createObjectURL(file);
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () =>
          reject(new Error("Could not read the selected photograph."));
        image.src = sourceUrl;
      });
    } finally {
      URL.revokeObjectURL(sourceUrl);
    }

    const sourceWidth = image.naturalWidth;
    const sourceHeight = image.naturalHeight;
    if (!sourceWidth || !sourceHeight)
      throw new Error("The selected photograph has no usable image data.");

    return new Promise((resolve) => {
      const modal = HX.modal({
        title: "Preview and crop profile photo",
        size: "sm",
        body: html`<div class="photo-cropper">
          <p>Drag the photo to position it inside the square.</p>
          <div class="photo-crop-stage">
            <canvas
              class="photo-crop-canvas"
              width="360"
              height="360"
              aria-label="Square crop preview"
            ></canvas>
          </div>
          <label class="photo-crop-zoom">
            <span>Zoom</span>
            <input
              class="input"
              type="range"
              min="1"
              max="3"
              step="0.01"
              value="1"
              aria-label="Zoom photo"
            />
          </label>
          <p class="field-hint">Square profile photo · 1:1 ratio</p>
        </div>`,
        footer: html`<button class="btn btn-ghost" data-crop-cancel>
            Cancel
          </button>
          <button class="btn btn-primary" data-crop-confirm>
            Use this crop
          </button>`,
        onClose: resolve,
      });
      const canvas = $(".photo-crop-canvas", modal.el);
      const context = canvas.getContext("2d");
      if (!context) {
        HX.toast("This browser could not prepare the photo crop.", "err");
        modal.close(null);
        return;
      }

      const shortSide = Math.min(sourceWidth, sourceHeight);
      let cropSize = shortSide;
      let cropX = (sourceWidth - cropSize) / 2;
      let cropY = (sourceHeight - cropSize) / 2;
      let drag = null;
      const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
      const draw = () => {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(
          image,
          cropX,
          cropY,
          cropSize,
          cropSize,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      };
      const zoom = $(".photo-crop-zoom input", modal.el);
      zoom.addEventListener("input", () => {
        const centerX = cropX + cropSize / 2;
        const centerY = cropY + cropSize / 2;
        cropSize = shortSide / Number(zoom.value);
        cropX = clamp(centerX - cropSize / 2, 0, sourceWidth - cropSize);
        cropY = clamp(centerY - cropSize / 2, 0, sourceHeight - cropSize);
        draw();
      });
      canvas.addEventListener("pointerdown", (event) => {
        drag = {
          clientX: event.clientX,
          clientY: event.clientY,
          cropX,
          cropY,
        };
        canvas.setPointerCapture(event.pointerId);
        canvas.classList.add("is-dragging");
      });
      canvas.addEventListener("pointermove", (event) => {
        if (!drag) return;
        const scale =
          cropSize / Math.max(1, canvas.getBoundingClientRect().width);
        cropX = clamp(
          drag.cropX - (event.clientX - drag.clientX) * scale,
          0,
          sourceWidth - cropSize,
        );
        cropY = clamp(
          drag.cropY - (event.clientY - drag.clientY) * scale,
          0,
          sourceHeight - cropSize,
        );
        draw();
      });
      const endDrag = () => {
        drag = null;
        canvas.classList.remove("is-dragging");
      };
      canvas.addEventListener("pointerup", endDrag);
      canvas.addEventListener("pointercancel", endDrag);
      $("[data-crop-cancel]", modal.el).addEventListener("click", () =>
        modal.close(null),
      );
      $("[data-crop-confirm]", modal.el).addEventListener("click", () => {
        try {
          modal.close(canvas.toDataURL("image/jpeg", 0.88));
        } catch (error) {
          HX.toast("Could not create the cropped photograph.", "err");
        }
      });
      draw();
    });
  };

  /* ------------------------------ boot splash ------------------------------ */
  HX.splash = function () {
    const overlay = document.createElement("div");
    overlay.id = "kq-splash-overlay";
    overlay.innerHTML = `
    <div class="kq-splash-inner" aria-hidden="true">
      <span class="kq-logo-wrap">
        <span class="kq-k">K</span><span class="kq-collapse-part">nowledge </span><span class="kq-quest">Quest</span>
      </span>
    </div>
  `;
    document.body.appendChild(overlay);

    const middleText = overlay.querySelector(".kq-collapse-part");

    if (middleText) {
      // 1. Lock in the full pixel width of "nowledge " right away
      middleText.style.maxWidth = middleText.scrollWidth + "px";

      // 2. Hold "Knowledge Quest" for 500ms, then collapse into "KQuest"
      setTimeout(() => {
        requestAnimationFrame(() => {
          middleText.classList.add("is-shrunk");
        });
      }, 500);
    }

    const finishSplash = () => {
      if (!overlay.isConnected) return;
      overlay.classList.add("is-hidden");
      setTimeout(() => overlay.remove(), 600);
    };

    // Dismiss after the shrink finishes, with a max fallback timer
    if (document.readyState === "complete") {
      setTimeout(finishSplash, 1400);
    } else {
      window.addEventListener("load", () => setTimeout(finishSplash, 1400));
    }
    setTimeout(finishSplash, 2400);
  };

  /* ------------------------------ boot ------------------------------ */
  HX.boot = async function () {
    const b = document.body;
    HX.scope = b.dataset.scope;
    HX.page = b.dataset.page;
    HX.root = b.dataset.root || "";
    HX.splash();
    const main = $("#main");
    const pageSkeleton = () =>
      HX.page === "home" && typeof HX.pages.homeSkeleton === "function"
        ? HX.pages.homeSkeleton()
        : HX.skeleton(4, "page-skel");
    if (!main.dataset.retryBound) {
      main.addEventListener("click", (event) => {
        if (event.target.closest("[data-retry]")) main.__hxRetry();
      });
      main.dataset.retryBound = "true";
    }
    main.__hxRetry = () => HX.boot();
    const authScope = b.dataset.auth;
    const loginPath = (scope) =>
      HX.root +
      (scope === "admin"
        ? "manage_portal_kquest/login.html"
        : scope === "executive"
          ? "executive/login.html"
          : "participant/login.html");
    if (HX.page === "p-admin-login" || authScope === "admin") {
      const apiOrigin = new URL(HX.cfg.apiBaseUrl, location.origin).origin;
      if (apiOrigin !== location.origin) {
        const apiUrl = new URL(
          location.pathname + location.search + location.hash,
          apiOrigin,
        );
        location.replace(apiUrl.href);
        return;
      }
    }
    if (authScope) {
      window.addEventListener("pageshow", async (event) => {
        if (!event.persisted) return;
        document.documentElement.style.visibility = "hidden";
        try {
          await HX.api.get("/auth/session", { query: { role: authScope } });
          location.reload();
        } catch (error) {
          if (error.status === 401) {
            HX.session.clear(authScope);
            HX.session.clear("role");
            location.replace(loginPath(authScope));
            return;
          }
          HX.mount(main, HX.errorState(error));
          document.documentElement.style.visibility = "";
        }
      });
    }
    try {
      if (authScope && !HX.session.get(authScope)) {
        location.replace(
          loginPath(authScope) +
            "?next=" +
            encodeURIComponent(
              location.pathname.split("/").slice(-2).join("/"),
            ),
        );
        return;
      }
      HX.mount(main, pageSkeleton());
      const siteStartedAt = Date.now();
      let siteAttempt = 0;
      let site;
      while (true) {
        try {
          site = await HX.api.get("/public/site");
          break;
        } catch (error) {
          const canRetry =
            HX.page === "home" &&
            (error.status === 0 || [502, 503, 504].includes(error.status)) &&
            Date.now() - siteStartedAt < 120000;
          if (!canRetry) throw error;
          const delay = Math.min(8000, 1000 * 2 ** siteAttempt++);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
      HX.site = site;
      HX.setClock(site.serverTime);
      HX.ed = site.edition ? site.edition.cfg : null;
      HX.theme.applyDefault(
        site.content && site.content.theme && site.content.theme.default,
      );
      HX.nav.render();
      const fn = HX.pages[HX.page];
      const run = async () => {
        try {
          HX.mount(main, pageSkeleton());
          await fn({ el: main, site });
          HX.reveal(main);
          HX.startTicker();
        } catch (e) {
          if (e.status === 401 && authScope) {
            HX.session.clear(authScope);
            HX.session.clear("role");
            location.replace(loginPath(authScope));
            return;
          }
          HX.mount(main, HX.errorState(e));
        }
      };
      main.__hxRetry = run;
      if (fn) await run();
      HX.startTicker();
    } catch (e) {
      HX.mount(main, HX.errorState(e));
    }
  };
})(window.HX);
