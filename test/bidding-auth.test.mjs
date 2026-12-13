import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const previousSessionSameSite = process.env.SESSION_SAMESITE;
process.env.SESSION_SAMESITE = "lax";
const expressServer = require("../server");
const mongoose = require("mongoose");
const Session = mongoose.model("Session");
const Account = mongoose.model("Account");
const Team = mongoose.model("Team");
const Domain = mongoose.model("Domain");
if (previousSessionSameSite === undefined)
  delete process.env.SESSION_SAMESITE;
else process.env.SESSION_SAMESITE = previousSessionSameSite;

describe("bidding authorization", () => {
  let httpServer;

  afterEach(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
      httpServer = null;
    }
    vi.restoreAllMocks();
  });

  async function listen() {
    httpServer = expressServer.app.listen(0);
    await new Promise((resolve) => httpServer.once("listening", resolve));
    return `http://127.0.0.1:${httpServer.address().port}/api/v1`;
  }

  it("requires participant and Admin sessions for their respective routes", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () => Promise.resolve(null),
    });
    const base = await listen();
    const participant = await fetch(`${base}/participant/bidding`, {
      headers: { Cookie: "kquest_participant=guest" },
    });
    const admin = await fetch(`${base}/admin/bidding/start`, {
      method: "POST",
      headers: { Cookie: "kquest_admin=guest", "Content-Type": "application/json" },
      body: "{}",
    });
    expect(participant.status).toBe(401);
    expect(admin.status).toBe(401);
  });

  it("rejects a participant account that is not the registered team leader", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () =>
        Promise.resolve({ email: "member@example.test", role: "participant" }),
    });
    vi.spyOn(Account, "findOne").mockReturnValue({
      lean: () => Promise.resolve({ ownerId: "team-owned-by-account" }),
    });
    vi.spyOn(Team, "findOne").mockResolvedValue({
      id: "team-owned-by-account",
      approvalStatus: "approved",
      members: [{ email: "member@example.test", role: "member" }],
    });
    const base = await listen();
    const response = await fetch(`${base}/participant/bidding`, {
      headers: { Cookie: "kquest_participant=member-session" },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      message: "Only the approved team leader can use bidding.",
    });
  });

  it("uses the registered domain and never exposes the game to Open Innovation", async () => {
    vi.spyOn(Session, "findOne").mockReturnValue({
      lean: () =>
        Promise.resolve({ email: "leader@example.test", role: "participant" }),
    });
    vi.spyOn(Account, "findOne").mockReturnValue({
      lean: () => Promise.resolve({ ownerId: "team-from-account" }),
    });
    vi.spyOn(Team, "findOne").mockResolvedValue({
      id: "team-from-account",
      approvalStatus: "approved",
      domainId: "dm_open",
      members: [{ email: "leader@example.test", role: "leader" }],
    });
    vi.spyOn(Domain, "findById").mockReturnValue({
      lean: () => Promise.resolve({ _id: "dm_open", openInnovation: true }),
    });
    const base = await listen();
    const response = await fetch(`${base}/participant/bidding`, {
      headers: { Cookie: "kquest_participant=leader-session" },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      message: "Open Innovation teams submit their own problem statement instead.",
    });
  });
});
