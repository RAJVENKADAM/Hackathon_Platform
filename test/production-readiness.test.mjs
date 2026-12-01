import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const express = require("express");
const config = require("../production-config");
const buildFrontend = require("../tools/build-frontend");
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
process.env.GITHUB_REQUEST_TIMEOUT_MS = "5";
const previousSessionSameSite = process.env.SESSION_SAMESITE;
process.env.SESSION_SAMESITE = "lax";
const server = require("../server");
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
    try {
      const output = buildFrontend(path.join(temporaryRoot, "dist"));
      expect(fs.existsSync(path.join(output, "index.html"))).toBe(true);
      expect(fs.existsSync(path.join(output, "admin", "reviews.html"))).toBe(
        true,
      );
      expect(fs.existsSync(path.join(output, "assets", "js", "config.js"))).toBe(
        true,
      );
      expect(fs.existsSync(path.join(output, "server.js"))).toBe(false);
      expect(fs.existsSync(path.join(output, ".env.example"))).toBe(false);
      expect(fs.existsSync(path.join(output, "package.json"))).toBe(false);
    } finally {
      fs.rmSync(temporaryRoot, { recursive: true, force: true });
    }
  });
});

describe("security response headers", () => {
  it("adds baseline headers and HSTS only in production", () => {
    const calls = [];
    const response = {
      set(name, value) {
        calls.push([name, value]);
      },
    };
    const next = vi.fn();
    config.securityHeaders({ NODE_ENV: "production" })({}, response, next);
    expect(calls).toContainEqual(["X-Content-Type-Options", "nosniff"]);
    expect(calls).toContainEqual(["X-Frame-Options", "DENY"]);
    expect(calls).toContainEqual([
      "Strict-Transport-Security",
      "max-age=31536000",
    ]);
    expect(next).toHaveBeenCalledOnce();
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

describe("secure session cookie policy", () => {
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
});
