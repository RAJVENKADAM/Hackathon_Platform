import { createRequire } from "node:module";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const express = require("express");
const mongoose = require("mongoose");
const config = require("../production-config");
const seo = require("../seo-config");
const buildFrontend = require("../tools/build-frontend");
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
process.env.GITHUB_REQUEST_TIMEOUT_MS = "5";
const previousSessionSameSite = process.env.SESSION_SAMESITE;
process.env.SESSION_SAMESITE = "lax";
const server = require("../server");
const AuditEntry = mongoose.model("AuditEntry");
const Account = mongoose.model("Account");
const Domain = mongoose.model("Domain");
const Resource = mongoose.model("Resource");
const Session = mongoose.model("Session");
const Team = mongoose.model("Team");
if (previousSessionSameSite === undefined)
  delete process.env.SESSION_SAMESITE;
else process.env.SESSION_SAMESITE = previousSessionSameSite;

describe("exact-origin CORS and cross-origin credentials", () => {
  it("allows same-origin and exact configured origins with credentials", () => {
    const middleware = config.allowedOriginMiddleware({
      CORS_ALLOWED_ORIGINS: "https://frontend.example,https://second.example",
    });
    const calls = [];
    const req = {
      method: "GET",
      headers: { origin: "https://frontend.example", host: "api.example" },
      protocol: "https",
    };
    const res = {
      set(name, value) {
        calls.push([name, value]);
      },
      statusCode: 200,
      status() {
        return this;
      },
      json(value) {
        return value;
      },
    };
    let nextCalled = false;
    middleware(req, res, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(calls).toContainEqual([
      "Access-Control-Allow-Credentials",
      "true",
    ]);
  });

  it("rejects unapproved origins and never adds a wildcard", () => {
    const middleware = config.allowedOriginMiddleware({
      CORS_ALLOWED_ORIGINS: "https://approved.example",
    });
    const req = {
      method: "GET",
      headers: { origin: "https://evil.example", host: "api.example" },
      protocol: "https",
    };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(value) {
        return value;
      },
    };
    middleware(req, res, () => {
      throw new Error("unapproved origin reached next");
    });
    expect(res.statusCode).toBe(403);
  });
});

describe("pagination and upload boundaries", () => {
  it("uses bounded defaults and caps page sizes", () => {
    expect(config.parsePagination({})).toEqual({ limit: 100, offset: 0 });
    expect(config.parsePagination({ limit: "999", offset: "-2" })).toEqual({
      limit: 200,
      offset: 0,
    });
    expect(config.parsePagination({ offset: "1000000" }).offset).toBe(10000);
  });

  it("retains the documented JSON and multipart limits", () => {
    expect(config.DEFAULT_JSON_LIMIT).toBe("1mb");
    expect(config.DEFAULT_FILE_SIZE).toBe(5 * 1024 * 1024);
    expect(config.DEFAULT_FILE_COUNT).toBe(2);
  });
});

describe("production static frontend package", () => {
  it("contains website files without server or environment files", () => {
    const temporaryRoot = fs.mkdtempSync(
      path.join(projectRoot, ".build-frontend-test-"),
    );
    const previousPublicSiteUrl = process.env.PUBLIC_SITE_URL;
    const previousApiBaseUrl = process.env.KQUEST_API_BASE_URL;
    process.env.PUBLIC_SITE_URL = "https://kquest.example";
    process.env.KQUEST_API_BASE_URL = "https://api.kquest.example/api/v1";
    try {
      const output = buildFrontend(path.join(temporaryRoot, "dist"));
      expect(fs.existsSync(path.join(output, "index.html"))).toBe(true);
      expect(
        fs.existsSync(
          path.join(output, "manage_portal_kquest", "reviews.html"),
        ),
      ).toBe(true);
      expect(fs.existsSync(path.join(output, "admin"))).toBe(false);
      expect(
        fs.existsSync(
          path.join(output, "participant", "members-dashboard.html"),
        ),
      ).toBe(true);
      for (const workspacePage of ["timeline.html", "problems.html"]) {
        const html = fs.readFileSync(
          path.join(output, "participant", workspacePage),
          "utf8",
        );
        expect(html).toContain('data-auth="participant"');
        expect(html).toContain("assets/js/public.js");
        expect(html).toContain("assets/css/public.css");
      }
      expect(fs.existsSync(path.join(output, "executive", "login.html"))).toBe(
        true,
      );
      expect(
        fs.existsSync(path.join(output, "executive", "register.html")),
      ).toBe(true);
      const executiveDashboard = fs.readFileSync(
        path.join(output, "participant", "members-dashboard.html"),
        "utf8",
      );
      expect(executiveDashboard).toContain('data-auth="executive"');
      const sharedAdminLogin = fs.readFileSync(
        path.join(output, "manage_portal_kquest", "login.html"),
        "utf8",
      );
      expect(sharedAdminLogin).toContain('data-page="p-admin-login"');
      expect(sharedAdminLogin).toContain("assets/js/participant.js");
      expect(sharedAdminLogin).not.toContain("assets/js/admin.js");
      expect(sharedAdminLogin).toContain(
        'type="image/png" href="../assets/images/branding/logo.png"',
      );
      const executiveLogin = fs.readFileSync(
        path.join(output, "executive", "login.html"),
        "utf8",
      );
      expect(executiveLogin).toContain('data-page="p-executive-login"');
      const executiveRegistration = fs.readFileSync(
        path.join(output, "executive", "register.html"),
        "utf8",
      );
      expect(executiveRegistration).toContain('data-page="reg-executive"');
      expect(
        fs.existsSync(
          path.join(output, "assets", "images", "branding", "logo.png"),
        ),
      ).toBe(true);
      const homePage = fs.readFileSync(path.join(output, "index.html"), "utf8");
      expect(homePage).toContain('href="register/leader.html"');
      expect(homePage).not.toContain('href="timeline.html"');
      expect(homePage).not.toContain('href="problem-statements.html"');
      expect(homePage).toContain(
        '<meta name="kquest-api-base" content="https://api.kquest.example/api/v1">',
      );
      expect(homePage).toContain(
        "<title>KQuest KIOT Hackathon | 24-Hour Student Innovation Challenge</title>",
      );
      expect(homePage).toContain(
        '<link rel="canonical" href="https://kquest.example/">',
      );
      expect(homePage).toContain(
        '<meta property="og:url" content="https://kquest.example/">',
      );
      expect(homePage).toContain("KQuest: KIOT Student Hackathon");
      expect(homePage).toContain('name="description"');
      const publicPages = [
        "index.html",
        "about.html",
        "timeline.html",
        "problem-statements.html",
        "organisers.html",
        "faq.html",
        "contact.html",
        path.join("register", "index.html"),
      ];
      const canonicalUrls = [];
      for (const relativePath of publicPages) {
        const html = fs.readFileSync(path.join(output, relativePath), "utf8");
        expect(html).toMatch(/<title>[^<]+<\/title>/);
        expect(html).toContain('<meta name="description"');
        expect(html).toContain('<meta property="og:title"');
        expect(html).toContain('<meta name="twitter:card" content="summary">');
        expect(html).toMatch(/<main[^>]*>[\s\S]*<h1>[^<]+<\/h1>/);
        canonicalUrls.push(
          html.match(/<link rel="canonical" href="([^"]+)">/)[1],
        );
      }
      expect(new Set(canonicalUrls).size).toBe(publicPages.length);
      expect(fs.existsSync(path.join(output, "our-team.html"))).toBe(false);
      const navigation = fs.readFileSync(
        path.join(output, "assets", "js", "navigation.js"),
        "utf8",
      );
      expect(navigation).not.toContain("our-team.html");
      expect(navigation).not.toContain("nav-more");
      expect(executiveDashboard).toContain(
        '<meta name="robots" content="noindex,nofollow">',
      );
      const registrationForm = fs.readFileSync(
        path.join(output, "register", "leader.html"),
        "utf8",
      );
      expect(registrationForm).toContain(
        '<meta name="robots" content="noindex,follow">',
      );
      const policy = config.contentSecurityPolicy({ NODE_ENV: "production" });
      const collectHtmlFiles = (directory) =>
        fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
          const file = path.join(directory, entry.name);
          if (entry.isDirectory()) return collectHtmlFiles(file);
          return entry.name.endsWith(".html") ? [file] : [];
        });
      for (const htmlFile of collectHtmlFiles(output)) {
        const html = fs.readFileSync(htmlFile, "utf8");
        for (const [, inlineScript] of html.matchAll(
          /<script>([\s\S]*?)<\/script>/g,
        )) {
          const hash = crypto
            .createHash("sha256")
            .update(inlineScript)
            .digest("base64");
          expect(policy).toContain(`'sha256-${hash}'`);
        }
      }
      expect(fs.existsSync(path.join(output, "assets", "js", "config.js"))).toBe(
        true,
      );
      for (const deadModule of ["mock.js", "mock-data.js", "ui.js"]) {
        expect(
          fs.existsSync(path.join(output, "assets", "js", deadModule)),
        ).toBe(false);
      }
      expect(fs.existsSync(path.join(output, "assets", "fonts"))).toBe(false);
      expect(fs.existsSync(path.join(output, "server.js"))).toBe(false);
      expect(fs.existsSync(path.join(output, ".env.example"))).toBe(false);
      expect(fs.existsSync(path.join(output, "package.json"))).toBe(false);
    } finally {
      if (previousPublicSiteUrl === undefined)
        delete process.env.PUBLIC_SITE_URL;
      else process.env.PUBLIC_SITE_URL = previousPublicSiteUrl;
      if (previousApiBaseUrl === undefined)
        delete process.env.KQUEST_API_BASE_URL;
      else process.env.KQUEST_API_BASE_URL = previousApiBaseUrl;
      fs.rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
});

describe("administrator portal path", () => {
  it("serves admin pages from the private path and hides the old URL", async () => {
    const listener = server.app.listen(0);
    await new Promise((resolve) => listener.once("listening", resolve));
    const { port } = listener.address();
    try {
      const portal = await fetch(
        `http://127.0.0.1:${port}/manage_portal_kquest`,
        { redirect: "manual" },
      );
      expect(portal.status).toBe(308);
      expect(portal.headers.get("location")).toBe(
        "/manage_portal_kquest/login.html",
      );

      const login = await fetch(
        `http://127.0.0.1:${port}/manage_portal_kquest/login.html`,
      );
      expect(login.status).toBe(200);
      expect(await login.text()).toContain('data-page="p-admin-login"');

      const dashboard = await fetch(
        `http://127.0.0.1:${port}/manage_portal_kquest/dashboard.html`,
      );
      expect(dashboard.status).toBe(200);
      expect(await dashboard.text()).toContain('data-auth="admin"');

      const oldPath = await fetch(
        `http://127.0.0.1:${port}/admin/login.html`,
      );
      expect(oldPath.status).toBe(404);
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }
  });
});

describe("security response headers", () => {
  it("adds a strict script policy and baseline security headers", () => {
    const calls = [];
    const response = {
      set(name, value) {
        calls.push([name, value]);
      },
    };
    const next = vi.fn();
    config.securityHeaders({ NODE_ENV: "production" })({}, response, next);
    const policy = calls.find(([name]) => name === "Content-Security-Policy")[1];
    expect(calls).toContainEqual(["X-Content-Type-Options", "nosniff"]);
    expect(calls).toContainEqual(["X-Frame-Options", "DENY"]);
    expect(calls).toContainEqual(["Cross-Origin-Opener-Policy", "same-origin"]);
    expect(calls).toContainEqual([
      "Cross-Origin-Resource-Policy",
      "same-origin",
    ]);
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("'sha256-WQmBgEiXhafA9hKVpFpbyXrgXH7Q8+ySVaCGhNOA4Jg='");
    expect(policy.match(/script-src ([^;]+)/)[1]).not.toContain("unsafe-inline");
    expect(() =>
      config.securityHeaders({
        NODE_ENV: "production",
        CSP_CONNECT_ORIGINS: "http://api.example",
      }),
    ).toThrow(/exact origins/);
    expect(calls).toContainEqual([
      "Strict-Transport-Security",
      "max-age=31536000",
    ]);
    expect(next).toHaveBeenCalledOnce();
  });
});

describe("production startup configuration", () => {
  it("rejects example credentials and accepts explicit production secrets", () => {
    expect(() =>
      config.assertProductionConfig({
        NODE_ENV: "production",
        MONGO_URI: "mongodb://database:27017/kquest",
        ADMIN_EMAIL: "admin@example.com",
        ADMIN_PASSWORD: "change-this-before-startup",
      }),
    ).toThrow(/ADMIN_EMAIL, ADMIN_PASSWORD/);

    expect(() =>
      config.assertProductionConfig({
        NODE_ENV: "production",
        MONGO_URI: "mongodb+srv://database.example/kquest",
        ADMIN_EMAIL: "security@hackathon.test",
        ADMIN_PASSWORD: "test-only-long-password",
      }),
    ).not.toThrow();
    expect(() =>
      config.assertProductionConfig({
        NODE_ENV: "production",
        ADMIN_EMAIL: "security@hackathon.test",
        ADMIN_PASSWORD: "test-only-long-password",
      }),
    ).toThrow(/MONGO_URI/);
    expect(() =>
      config.assertProductionConfig({ NODE_ENV: "development" }),
    ).not.toThrow();
  });
});

describe("public SEO origin configuration", () => {
  it("accepts a trusted origin and rejects paths or insecure production URLs", () => {
    expect(
      seo.publicSiteOrigin({
        NODE_ENV: "production",
        PUBLIC_SITE_URL: "https://www.kquest.example/",
      }),
    ).toBe("https://www.kquest.example");
    expect(() =>
      seo.publicSiteOrigin({
        NODE_ENV: "production",
        PUBLIC_SITE_URL: "https://www.kquest.example/path",
      }),
    ).toThrow(/absolute HTTPS origin/);
    expect(() =>
      seo.publicSiteOrigin({
        NODE_ENV: "production",
        PUBLIC_SITE_URL: "http://www.kquest.example",
      }),
    ).toThrow(/absolute HTTPS origin/);
  });
});

describe("API request rate limiting", () => {
  it("returns 429 after the configured per-IP request budget", async () => {
    const app = express();
    app.use(server.createApiRateLimiter({ API_REQUESTS_PER_MINUTE: "1" }));
    app.get("/", (_req, res) => res.json({ ok: true }));
    const listener = app.listen(0);
    await new Promise((resolve) => listener.once("listening", resolve));
    const { port } = listener.address();
    try {
      const first = await fetch(`http://127.0.0.1:${port}/`);
      const second = await fetch(`http://127.0.0.1:${port}/`);
      expect(first.status).toBe(200);
      expect(second.status).toBe(429);
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }
  });
});

describe("authentication rate limiting", () => {
  it("limits failed sign-in attempts independently of the general API budget", async () => {
    const app = express();
    app.post(
      "/login",
      server.createAuthRateLimiter({ AUTH_LOGIN_ATTEMPTS: "1" }),
      (_req, res) => res.status(401).json({ message: "Invalid credentials." }),
    );
    const listener = app.listen(0);
    await new Promise((resolve) => listener.once("listening", resolve));
    const { port } = listener.address();
    try {
      const first = await fetch(`http://127.0.0.1:${port}/login`, {
        method: "POST",
      });
      const second = await fetch(`http://127.0.0.1:${port}/login`, {
        method: "POST",
      });
      expect(first.status).toBe(401);
      expect(second.status).toBe(429);
    } finally {
      await new Promise((resolve) => listener.close(resolve));
    }
  });
});

describe("secure session cookie policy", () => {
  it("uses browser-session cookies for admins and persistent cookies for users", () => {
    const headers = [];
    const response = {
      append(name, value) {
        headers.push([name, value]);
      },
    };

    server.setSessionCookie(response, "admin-token", "admin");
    server.setSessionCookie(response, "participant-token", "participant");

    const adminCookie = headers.find(
      ([, value]) => value.startsWith("kquest_admin="),
    )[1];
    const participantCookie = headers.find(
      ([, value]) => value.startsWith("kquest_participant="),
    )[1];
    expect(adminCookie).toContain("HttpOnly");
    expect(adminCookie).not.toContain("Max-Age=");
    expect(participantCookie).toContain("Max-Age=2592000");
  });

  it("uses HttpOnly session cookies with explicit Secure and valid SameSite", () => {
    const policy = config.sessionCookiePolicy({
      NODE_ENV: "production",
      SESSION_SAMESITE: "none",
    });
    expect(policy).toEqual({ secure: true, sameSite: "None" });
    expect(() =>
      config.sessionCookiePolicy({
        NODE_ENV: "development",
        SESSION_SAMESITE: "none",
      }),
    ).toThrow(/only valid in production/);
  });
});

describe("production OTP fail-closed behavior", () => {
  it("returns 503 before creating or delivering a production code", async () => {
    const old = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      await expect(server.createOtp("person@example.com", "register")).rejects.toMatchObject({
        status: 503,
      });
    } finally {
      if (old === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = old;
    }
  });
});

describe("GitHub upstream timeout", () => {
  it("fails clearly when the configured request timeout expires", async () => {
    vi.stubGlobal(
      "fetch",
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    await expect(
      server.githubData("https://github.com/example/project"),
    ).rejects.toMatchObject({ status: 504 });
    vi.unstubAllGlobals();
  });
});

describe("approved workspace content APIs", () => {
  let httpServer;

  afterEach(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
      httpServer = null;
    }
    vi.restoreAllMocks();
  });

  it("rejects guest requests for the schedule and problem statements", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () => Promise.resolve(null),
    });
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const { port } = httpServer.address();

    for (const resource of ["timeline", "problems"]) {
      const response = await fetch(
        `http://127.0.0.1:${port}/api/v1/public/${resource}`,
      );
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({
        message: "Sign in to continue.",
      });
    }
  });

  it("allows published schedule content only for an approved team", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () =>
        Promise.resolve({
          email: "leader@example.com",
          role: "participant",
        }),
    });
    vi.spyOn(Account, "findOne").mockReturnValue({
      lean: () => Promise.resolve({ ownerId: "team-1" }),
    });
    vi.spyOn(Team, "findOne").mockReturnValue({
      lean: () => Promise.resolve(null),
    });
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const { port } = httpServer.address();
    const pending = await fetch(
      `http://127.0.0.1:${port}/api/v1/public/timeline`,
      { headers: { Cookie: "kquest_participant=pending-session" } },
    );
    expect(pending.status).toBe(403);

    Team.findOne.mockReturnValue({
      lean: () =>
        Promise.resolve({ id: "team-1", approvalStatus: "approved" }),
    });
    vi.spyOn(Resource, "find").mockReturnValue({
      sort: () => ({
        lean: () =>
          Promise.resolve([
            {
              id: "check-in",
              data: {
                activity: "Team check-in",
                date: "2027-01-01",
                published: true,
              },
            },
          ]),
      }),
    });
    const approved = await fetch(
      `http://127.0.0.1:${port}/api/v1/public/timeline`,
      { headers: { Cookie: "kquest_participant=approved-session" } },
    );
    expect(approved.status).toBe(200);
    expect(await approved.json()).toMatchObject([
      { id: "check-in", activity: "Team check-in" },
    ]);
  });
});

describe("idempotent shutdown", () => {
  it("returns the same shutdown completion for repeated requests", async () => {
    const first = server.shutdown("SIGTERM");
    const second = server.shutdown("SIGINT");
    expect(second).toBe(first);
    await first;
  });
});

describe("HTTP readiness and CORS runtime", () => {
  let httpServer;

  afterEach(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
      httpServer = null;
    }
    vi.restoreAllMocks();
  });

  it("serves liveness 200 and readiness 503 while MongoDB is disconnected", async () => {
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const address = httpServer.address();
    const base = `http://127.0.0.1:${address.port}`;
    const live = await fetch(`${base}/api/v1/health/live`);
    const ready = await fetch(`${base}/api/v1/health/ready`);
    expect(live.status).toBe(200);
    expect((await live.json()).ok).toBe(true);
    expect(ready.status).toBe(503);
    expect((await ready.json()).database).toBe("unavailable");
  });

  it("rejects an unapproved browser origin at runtime", async () => {
    const oldOrigins = process.env.CORS_ALLOWED_ORIGINS;
    process.env.CORS_ALLOWED_ORIGINS = "https://approved.example";
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const address = httpServer.address();
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/v1/health/live`,
      { headers: { Origin: "https://evil.example" } },
    );
    expect(response.status).toBe(403);
    if (oldOrigins === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = oldOrigins;
  });

  it("returns persisted audit entries in newest-first paginated order", async () => {
    const entries = [
      {
        actor: "admin@example.com",
        action: "Updated",
        target: "content",
        detail: "Updated content configuration.",
        at: new Date("2026-12-04T07:00:00.000Z"),
      },
    ];
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () =>
        Promise.resolve({ email: "admin@example.com", role: "admin" }),
    });
    const query = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue(entries),
    };
    vi.spyOn(AuditEntry, "find").mockReturnValue(query);
    vi.spyOn(AuditEntry, "countDocuments").mockResolvedValue(1);
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const { port } = httpServer.address();
    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/admin/audit?limit=20&offset=0`,
      { headers: { Cookie: "kquest_admin=test-admin-session" } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-total-count")).toBe("1");
    expect(await response.json()).toMatchObject([
      {
        ...entries[0],
        at: entries[0].at.toISOString(),
      },
    ]);
    expect(query.sort).toHaveBeenCalledWith({ at: -1 });
    expect(query.limit).toHaveBeenCalledWith(20);
  });

  it("writes a body-free audit entry before confirming an admin change", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () =>
        Promise.resolve({ email: "admin@example.com", role: "admin" }),
    });
    vi.spyOn(Domain, "create").mockResolvedValue({
      _id: "domain-1",
      name: "Robotics",
      toObject() {
        return { _id: this._id, name: this.name };
      },
    });
    const createAudit = vi.spyOn(AuditEntry, "create").mockResolvedValue({});
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const { port } = httpServer.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/admin/domains`, {
      method: "POST",
      headers: {
        Cookie: "kquest_admin=test-admin-session",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Robotics",
        description: "Never store request content in the audit history.",
      }),
    });

    expect(response.status).toBe(201);
    expect(createAudit).toHaveBeenCalledOnce();
    expect(createAudit.mock.calls[0][0]).toMatchObject({
      actor: "admin@example.com",
      action: "Created",
      target: "domains",
      detail: "Created domains configuration.",
    });
    expect(JSON.stringify(createAudit.mock.calls[0][0])).not.toContain(
      "Never store request content",
    );
  });

  it("reports audit persistence failure after an administrator change", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () =>
        Promise.resolve({ email: "admin@example.com", role: "admin" }),
    });
    vi.spyOn(Domain, "create").mockResolvedValue({
      _id: "domain-1",
      name: "Robotics",
      toObject() {
        return { _id: this._id, name: this.name };
      },
    });
    vi.spyOn(AuditEntry, "create").mockRejectedValue(
      new Error("audit database unavailable"),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const { port } = httpServer.address();
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/admin/domains`, {
      method: "POST",
      headers: {
        Cookie: "kquest_admin=test-admin-session",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Robotics" }),
    });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      message: expect.stringContaining("audit entry could not be recorded"),
    });
  });

  it("serves a canonical-host sitemap without listing private pages", async () => {
    const oldPublicSiteUrl = process.env.PUBLIC_SITE_URL;
    process.env.PUBLIC_SITE_URL = "https://www.kquest.example";
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const address = httpServer.address();
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const robots = await fetch(`${base}/robots.txt`, {
        headers: { Host: "attacker.example" },
      });
      const sitemap = await fetch(`${base}/sitemap.xml`, {
        headers: { Host: "attacker.example" },
      });
      const sitemapText = await sitemap.text();
      expect(robots.status).toBe(200);
      expect(await robots.text()).toContain(
        "Sitemap: https://www.kquest.example/sitemap.xml",
      );
      expect(sitemap.status).toBe(200);
      expect(sitemapText).toContain("https://www.kquest.example/");
      expect(sitemapText).not.toContain(
        "https://www.kquest.example/problem-statements.html",
      );
      expect(sitemapText).not.toContain(
        "https://www.kquest.example/timeline.html",
      );
      expect(sitemapText).not.toContain("attacker.example");
      expect(sitemapText).not.toContain("/admin/");
      expect(sitemapText).not.toContain("/participant/");
      expect(sitemapText).not.toContain("/register/leader");
    } finally {
      if (oldPublicSiteUrl === undefined) delete process.env.PUBLIC_SITE_URL;
      else process.env.PUBLIC_SITE_URL = oldPublicSiteUrl;
    }
  });

  it("serves the branding logo from the favicon fallback route", async () => {
    httpServer = server.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    const address = httpServer.address();
    const base = `http://127.0.0.1:${address.port}`;
    try {
      const redirect = await fetch(`${base}/favicon.ico`, {
        redirect: "manual",
      });
      expect(redirect.status).toBe(308);
      expect(redirect.headers.get("location")).toBe(
        "/assets/images/branding/logo.png",
      );
      const icon = await fetch(`${base}/assets/images/branding/logo.png`);
      expect(icon.status).toBe(200);
      expect(icon.headers.get("content-type")).toContain("image/png");
      expect((await icon.arrayBuffer()).byteLength).toBeGreaterThan(0);
    } finally {
      await new Promise((resolve) => httpServer.close(resolve));
      httpServer = null;
    }
  });
});
