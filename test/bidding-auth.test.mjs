import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { newRound } = require("../bidding-utils");
const previousSessionSameSite = process.env.SESSION_SAMESITE;
process.env.SESSION_SAMESITE = "lax";
const expressServer = require("../server");
const mongoose = require("mongoose");
const Session = mongoose.model("Session");
const Account = mongoose.model("Account");
const Team = mongoose.model("Team");
const Domain = mongoose.model("Domain");
const Resource = mongoose.model("Resource");
const BiddingControl = mongoose.model("BiddingControl");
const BiddingSession = mongoose.model("BiddingSession");
const BiddingAudit = mongoose.model("BiddingAudit");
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
    const reset = await fetch(`${base}/admin/bidding/reset`, {
      method: "POST",
      headers: { Cookie: "kquest_admin=guest", "Content-Type": "application/json" },
      body: "{}",
    });
    expect(participant.status).toBe(401);
    expect(admin.status).toBe(401);
    expect(reset.status).toBe(401);
  });

  it("resets bidding assignments and restores statement capacity transactionally", async () => {
    const assignedAt = new Date("2026-12-13T10:00:00Z");
    const currentControl = {
      _id: "main",
      status: "active",
      startedAt: assignedAt,
      statementsReleasedAt: assignedAt,
      allocationVersion: 4,
      sessionGeneration: 4,
    };
    const query = (value) => {
      const result = {
        select: () => result,
        session: () => result,
        lean: () => Promise.resolve(value),
        then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
      };
      return result;
    };
    const transaction = {
      withTransaction: async (work) => work(),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(Session, "findOne").mockReturnValue(
      query({ email: "admin@example.test", role: "admin" }),
    );
    vi.spyOn(mongoose, "startSession").mockResolvedValue(transaction);
    const controlUpdate = vi.spyOn(BiddingControl, "findOneAndUpdate").mockImplementation(
      (_filter, _update, options) =>
        query(options && options.upsert
          ? currentControl
          : { ...currentControl, status: "idle", statementsReleasedAt: null }),
    );
    vi.spyOn(BiddingControl, "findById").mockReturnValue(query(currentControl));
    vi.spyOn(Team, "find").mockReturnValue(
      query([{ id: "team-1", problemId: "problem-1" }]),
    );
    vi.spyOn(Team, "countDocuments").mockReturnValue(query(1));
    const teamUpdate = vi.spyOn(Team, "updateMany").mockResolvedValue({ modifiedCount: 1 });
    const resource = {
      id: "problem-1",
      data: { capacity: 3 },
    };
    vi.spyOn(Resource, "findOne").mockReturnValue(query(resource));
    const capacityUpdate = vi.spyOn(Resource, "updateOne").mockResolvedValue({ modifiedCount: 1 });
    vi.spyOn(BiddingSession, "deleteMany").mockResolvedValue({ deletedCount: 2 });
    const audit = vi.spyOn(BiddingAudit, "create").mockResolvedValue([]);

    const base = await listen();
    const response = await fetch(`${base}/admin/bidding/reset`, {
      method: "POST",
      headers: { Cookie: "kquest_admin=admin-session", "Content-Type": "application/json" },
      body: "{}",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sessionsDeleted: 2,
      assignmentsRemoved: 1,
      capacitiesRestored: 1,
    });
    expect(teamUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ id: { $in: ["team-1"] } }),
      { $set: { problemId: "", customProblem: null, problemAssignment: null } },
      expect.objectContaining({ session: transaction }),
    );
    expect(capacityUpdate).toHaveBeenCalledWith(
      { bucket: "problems", id: "problem-1" },
      { $set: { "data.remainingCapacity": 2 } },
      expect.objectContaining({ session: transaction }),
    );
    expect(controlUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ sessionGeneration: 4 }),
      expect.objectContaining({
        $set: expect.objectContaining({ sessionGeneration: 5 }),
      }),
      expect.objectContaining({ session: transaction }),
    );
    expect(audit).toHaveBeenCalledWith(
      [expect.objectContaining({ actor: "admin@example.test", action: "bidding-reset" })],
      { session: transaction },
    );
  });

  it("allows a round to finish early only after no legal moves remain", async () => {
    const now = Date.now();
    const query = (value) => ({
      lean: () => Promise.resolve(value),
    });
    const team = {
      id: "team-1",
      domainId: "dm_math",
      approvalStatus: "approved",
      members: [{ email: "leader@example.test", role: "leader" }],
    };
    const rounds = Array.from({ length: 5 }, () =>
      newRound(Array.from({ length: 13 }, (_, index) => index), () => 0),
    );
    Object.assign(rounds[0], {
      numbers: [5, 4, 0],
      usedIndices: [0, 1],
      startIndex: 0,
      currentResult: 1,
      operatorCounts: { add: 3, subtract: 3, multiply: 3, divide: 0 },
      startedAt: new Date(now - 1000),
      expiresAt: new Date(now + 119000),
    });
    const session = {
      teamId: team.id,
      domainId: team.domainId,
      sessionGeneration: 0,
      version: 2,
      currentRound: 0,
      startedAt: new Date(now - 1000),
      rounds,
    };
    vi.spyOn(Session, "findOne").mockReturnValue(
      query({ email: "leader@example.test", role: "participant" }),
    );
    vi.spyOn(Account, "findOne").mockReturnValue(
      query({ ownerId: team.id }),
    );
    vi.spyOn(Team, "findOne").mockResolvedValue(team);
    vi.spyOn(Domain, "findById").mockReturnValue(query({ _id: team.domainId }));
    vi.spyOn(BiddingControl, "findOneAndUpdate").mockReturnValue(
      query({
        status: "active",
        sessionGeneration: 0,
        statementsReleasedAt: null,
      }),
    );
    vi.spyOn(BiddingSession, "findOne").mockResolvedValue(session);
    const save = vi.spyOn(BiddingSession, "findOneAndUpdate").mockImplementation(
      (_filter, update) =>
        query({
          ...session,
          ...update.$set,
          version: session.version + 1,
        }),
    );

    const base = await listen();
    const response = await fetch(`${base}/participant/bidding/round/finish`, {
      method: "POST",
      headers: {
        Cookie: "kquest_participant=leader-session",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result.session.currentRound).toBe(1);
    expect(result.session.rounds[0]).toMatchObject({
      finishReason: "no-valid-moves",
      score: 1,
    });
    expect(save).toHaveBeenCalledOnce();

    session.currentRound = 0;
    Object.assign(session.rounds[0], {
      usedIndices: [0],
      currentResult: 5,
      operatorCounts: { add: 0, subtract: 0, multiply: 0, divide: 0 },
      finishedAt: null,
      finishReason: null,
      score: null,
    });
    const premature = await fetch(
      `${base}/participant/bidding/round/finish`,
      {
        method: "POST",
        headers: {
          Cookie: "kquest_participant=leader-session",
          "Content-Type": "application/json",
        },
        body: "{}",
      },
    );
    expect(premature.status).toBe(409);
    expect(await premature.json()).toMatchObject({
      message: "At least one valid number and operator move remains.",
    });
    expect(save).toHaveBeenCalledOnce();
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
