import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const mongoose = require("mongoose");
const previousSessionSameSite = process.env.SESSION_SAMESITE;
process.env.SESSION_SAMESITE = "lax";
const server = require("../server");
if (previousSessionSameSite === undefined)
  delete process.env.SESSION_SAMESITE;
else process.env.SESSION_SAMESITE = previousSessionSameSite;
const models = {
  Config: mongoose.model("Config"),
  Executive: mongoose.model("Executive"),
  Session: mongoose.model("Session"),
  SiteVisitor: mongoose.model("SiteVisitor"),
  Team: mongoose.model("Team"),
};
let listener;

afterEach(async () => {
  if (listener) {
    await new Promise((resolve) => listener.close(resolve));
    listener = null;
  }
  vi.restoreAllMocks();
});

async function request(method, endpoint, body, cookie) {
  if (!listener) {
    listener = server.app.listen(0);
    await new Promise((resolve) => listener.once("listening", resolve));
  }
  const { port } = listener.address();
  return fetch(`http://127.0.0.1:${port}/api/v1${endpoint}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

describe("unique website visitors", () => {
  it("counts a browser only once, even when it reports repeat visits", async () => {
    const duplicate = Object.assign(new Error("duplicate visitor"), {
      code: 11000,
    });
    const createVisitor = vi
      .spyOn(models.SiteVisitor, "create")
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(duplicate);
    const visitorId = "a".repeat(64);

    const first = await request("POST", "/public/visit", { visitorId });
    const repeated = await request("POST", "/public/visit", { visitorId });

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ recorded: true });
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toEqual({ recorded: false });
    expect(createVisitor.mock.calls[0][0].visitorKey).toMatch(/^[a-f0-9]{64}$/);
    expect(createVisitor.mock.calls[0][0].visitorKey).not.toBe(visitorId);
    expect(createVisitor.mock.calls[0][0]).toEqual(
      createVisitor.mock.calls[1][0],
    );
  });

  it("rejects malformed visitor identifiers", async () => {
    const createVisitor = vi.spyOn(models.SiteVisitor, "create");

    const response = await request("POST", "/public/visit", {
      visitorId: "not-a-random-id",
    });

    expect(response.status).toBe(422);
    expect(createVisitor).not.toHaveBeenCalled();
  });

  it("exposes the persisted unique visitor total in admin stats", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue({
      lean: () => Promise.resolve({ email: "admin@example.com", role: "admin" }),
    });
    vi.spyOn(models.Config, "findOne").mockReturnValue({
      lean: () => Promise.resolve(null),
    });
    vi.spyOn(models.Team, "countDocuments").mockResolvedValue(0);
    vi.spyOn(models.Team, "aggregate").mockResolvedValue([]);
    vi.spyOn(models.Executive, "countDocuments").mockResolvedValue(0);
    vi.spyOn(models.SiteVisitor, "countDocuments").mockResolvedValue(17);

    const response = await request(
      "GET",
      "/admin/stats",
      undefined,
      "kquest_admin=test-admin-session",
    );

    expect(response.status).toBe(200);
    expect((await response.json()).visitors).toBe(17);
    expect(models.SiteVisitor.countDocuments).toHaveBeenCalledWith();
  });
});
