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
  Account: mongoose.model("Account"),
  AuditEntry: mongoose.model("AuditEntry"),
  Domain: mongoose.model("Domain"),
  Executive: mongoose.model("Executive"),
  Otp: mongoose.model("Otp"),
  RepositoryAnalysis: mongoose.model("RepositoryAnalysis"),
  Resource: mongoose.model("Resource"),
  Session: mongoose.model("Session"),
  Team: mongoose.model("Team"),
  TeamReview: mongoose.model("TeamReview"),
  Verification: mongoose.model("Verification"),
};

let listener;

afterEach(async () => {
  if (listener) {
    await new Promise((resolve) => listener.close(resolve));
    listener = null;
  }
  vi.restoreAllMocks();
});

function query(value) {
  return { lean: () => Promise.resolve(value) };
}

async function deleteRequest(path) {
  listener = server.app.listen(0);
  await new Promise((resolve) => listener.once("listening", resolve));
  const { port } = listener.address();
  return fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
    method: "DELETE",
    headers: { Cookie: "kquest_admin=test-admin-session" },
  });
}

function stubAdminSession() {
  vi.spyOn(models.Session, "findOne").mockReturnValue(
    query({ email: "admin@example.com", role: "admin" }),
  );
}

describe("administrator account deletion", () => {
  it("permanently deletes a team and its participant records", async () => {
    const team = {
      id: "team-1",
      domainId: "domain-1",
      approvalStatus: "pending",
      members: [
        { email: "leader@example.com" },
        { email: "member@example.com" },
      ],
    };
    stubAdminSession();
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Team, "findOne").mockReturnValue(query(team));
    vi.spyOn(models.Team, "findOneAndDelete").mockReturnValue(query(team));
    vi.spyOn(models.Domain, "findById").mockReturnValue(
      query({
        _id: "domain-1",
        reservedTeams: 1,
        reservationsInitialized: true,
      }),
    );
    vi.spyOn(models.Domain, "updateOne").mockResolvedValue({
      matchedCount: 1,
    });
    vi.spyOn(models.Account, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Session, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Otp, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Verification, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.TeamReview, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.RepositoryAnalysis, "deleteMany").mockResolvedValue({});

    const response = await deleteRequest("/admin/teams/team-1");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    expect(models.Account.deleteMany).toHaveBeenCalledWith({
      $or: [
        { ownerId: "team-1" },
        { email: { $in: ["leader@example.com", "member@example.com"] } },
      ],
    });
    expect(models.Session.deleteMany).toHaveBeenCalledWith({
      email: { $in: ["leader@example.com", "member@example.com"] },
    });
    expect(models.Otp.deleteMany).toHaveBeenCalledOnce();
    expect(models.Verification.deleteMany).toHaveBeenCalledOnce();
    expect(models.TeamReview.deleteMany).toHaveBeenCalledWith({
      teamId: "team-1",
    });
    expect(models.RepositoryAnalysis.deleteMany).toHaveBeenCalledWith({
      teamId: "team-1",
    });
    expect(models.Team.findOneAndDelete).toHaveBeenCalledWith({
      id: "team-1",
    });
    expect(models.Domain.updateOne).toHaveBeenCalledWith(
      {
        _id: "domain-1",
        reservationsInitialized: true,
        reservedTeams: { $gt: 0 },
      },
      { $inc: { reservedTeams: -1 } },
    );
  });

  it("deletes executive credentials and clears committee and mentor references", async () => {
    const executive = {
      id: "exec-1",
      email: "executive@example.com",
    };
    stubAdminSession();
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Executive, "findOne").mockReturnValue(query(executive));
    vi.spyOn(models.Account, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Session, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Otp, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Verification, "deleteMany").mockResolvedValue({});
    vi.spyOn(models.Team.collection, "updateMany").mockResolvedValue({});
    vi.spyOn(models.Resource.collection, "updateMany").mockResolvedValue({});
    vi.spyOn(models.Executive, "deleteOne").mockResolvedValue({});

    const response = await deleteRequest("/admin/executives/exec-1");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    expect(models.Account.deleteMany).toHaveBeenCalledWith({
      $or: [
        { ownerId: "exec-1" },
        { email: "executive@example.com" },
      ],
    });
    expect(models.Session.deleteMany).toHaveBeenCalledWith({
      email: "executive@example.com",
    });
    expect(models.Team.collection.updateMany).toHaveBeenCalledWith(
      { mentorExecId: "exec-1" },
      { $unset: { mentorExecId: "" } },
    );
    expect(models.Resource.collection.updateMany).toHaveBeenCalledWith(
      { bucket: "committees" },
      { $pull: { "data.members": { execId: "exec-1" } } },
    );
    expect(models.Executive.deleteOne).toHaveBeenCalledWith({ id: "exec-1" });
  });
});
