import { createRequire } from "node:module";
import crypto from "node:crypto";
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
  Club: mongoose.model("Club"),
  Config: mongoose.model("Config"),
  Designation: mongoose.model("Designation"),
  Domain: mongoose.model("Domain"),
  Executive: mongoose.model("Executive"),
  Resource: mongoose.model("Resource"),
  Session: mongoose.model("Session"),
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

function query(value) {
  return { lean: () => Promise.resolve(value) };
}

function findQuery(value) {
  const result = {
    lean: () => Promise.resolve(value),
    limit: () => result,
    select: () => result,
    sort: () => result,
  };
  return result;
}

function stubRegistrationEmailLookups({
  account = null,
  team = null,
  executive = null,
} = {}) {
  vi.spyOn(models.Account, "findOne").mockReturnValue(query(account));
  vi.spyOn(models.Team, "findOne").mockReturnValue(query(team));
  vi.spyOn(models.Executive, "findOne").mockReturnValue(query(executive));
}

function stubApprovedExecutive() {
  vi.spyOn(models.Session, "findOne").mockReturnValue(
    query({ email: "alex@example.com", role: "executive" }),
  );
  vi.spyOn(models.Account, "findOne").mockReturnValue(
    query({ ownerId: "exec-1", role: "executive" }),
  );
  vi.spyOn(models.Executive, "findOne").mockReturnValue(
    query({
      id: "exec-1",
      email: "alex@example.com",
      status: "approved",
      year: "1st year",
    }),
  );
}

async function request(method, path, body, cookie) {
  listener = server.app.listen(0);
  await new Promise((resolve) => listener.once("listening", resolve));
  const { port } = listener.address();
  return fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("sessions, registrations, and admin team review", () => {
  it("validates restored admin sessions and disables API caching", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );

    const response = await request(
      "GET",
      "/auth/session?role=admin",
      undefined,
      "kquest_admin=valid-session",
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      authenticated: true,
      role: "admin",
    });
  });

  it("rejects a restored page when its server session is gone", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(query(null));

    const response = await request(
      "GET",
      "/auth/session?role=admin",
      undefined,
      "kquest_admin=expired-session",
    );

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("restores executive sessions from the shared participant cookie", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "alex@example.com", role: "executive" }),
    );

    const response = await request(
      "GET",
      "/auth/session?role=executive",
      undefined,
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      authenticated: true,
      role: "executive",
    });
  });

  it("does not treat an admin session as an executive session", async () => {
    const findSession = vi
      .spyOn(models.Session, "findOne")
      .mockImplementation((criteria) =>
        query(criteria.role === "executive" ? null : { role: "admin" }),
      );

    const response = await request(
      "GET",
      "/auth/session?role=executive",
      undefined,
      "kquest_admin=valid-admin-session",
    );

    expect(response.status).toBe(401);
    expect(findSession).toHaveBeenCalledWith(
      expect.objectContaining({ role: "executive" }),
    );
  });

  it("allows an executive to update their academic year to a custom value", async () => {
    stubApprovedExecutive();
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(
        query({ id: "exec-1", photo: "data:image/jpeg;base64,ZmFrZQ==", year: "M.Sc. 2nd year" }),
      );

    const response = await request(
      "PUT",
      "/executive/profile",
      { year: "M.Sc. 2nd year" },
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ year: "M.Sc. 2nd year" });
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1", status: "approved" },
      { $set: { year: "M.Sc. 2nd year" } },
      { new: true },
    );
  });

  it("allows an executive to update year, clubs, and designation together", async () => {
    stubApprovedExecutive();
    const clubIds = [
      new mongoose.Types.ObjectId().toString(),
      new mongoose.Types.ObjectId().toString(),
    ];
    const designationId = new mongoose.Types.ObjectId().toString();
    vi.spyOn(models.Club, "find").mockReturnValue(
      query(clubIds.map((_id) => ({ _id }))),
    );
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: designationId }),
    );
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(
        query({
          id: "exec-1",
          year: "3rd year",
          clubId: clubIds[0],
          clubIds,
          designationId,
        }),
      );

    const response = await request(
      "PUT",
      "/executive/profile",
      { year: "3rd year", clubIds, designationId },
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      year: "3rd year",
      clubIds,
      designationId,
    });
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1", status: "approved" },
      {
        $set: {
          year: "3rd year",
          clubIds,
          clubId: clubIds[0],
          designationId,
          clubAssignments: clubIds.map((clubId) => ({
            clubId,
            designationId,
          })),
        },
      },
      { new: true },
    );
  });

  it("allows an executive to update a different designation for each club", async () => {
    stubApprovedExecutive();
    const clubIds = ["club-robotics", "club-coding"];
    const designationIds = ["designation-lead", "designation-member"];
    const clubAssignments = clubIds.map((clubId, index) => ({
      clubId,
      designationId: designationIds[index],
    }));
    vi.spyOn(models.Club, "find").mockReturnValue(
      query(clubIds.map((_id) => ({ _id }))),
    );
    vi.spyOn(models.Designation, "findById").mockImplementation((id) =>
      query({ _id: id }),
    );
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(
        query({
          id: "exec-1",
          clubId: clubIds[0],
          clubIds,
          designationId: designationIds[0],
          clubAssignments,
        }),
      );

    const response = await request(
      "PUT",
      "/executive/profile",
      { clubAssignments },
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      clubIds,
      designationId: designationIds[0],
      clubAssignments,
    });
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1", status: "approved" },
      {
        $set: {
          clubAssignments,
          clubIds,
          clubId: clubIds[0],
          designationId: designationIds[0],
        },
      },
      { new: true },
    );
  });

  it("rejects club memberships that do not exist", async () => {
    stubApprovedExecutive();
    const clubId = new mongoose.Types.ObjectId().toString();
    vi.spyOn(models.Club, "find").mockReturnValue(query([]));
    const updateExecutive = vi.spyOn(
      models.Executive,
      "findOneAndUpdate",
    );

    const response = await request(
      "PUT",
      "/executive/profile",
      { clubIds: [clubId] },
      "kquest_participant=valid-executive-session",
    );
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.fields.clubIds).toContain("no longer exist");
    expect(updateExecutive).not.toHaveBeenCalled();
  });

  it("rejects profile-photo updates", async () => {
    stubApprovedExecutive();
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate");

    const response = await request(
      "PUT",
      "/executive/profile",
      { photo: "data:image/jpeg;base64,ZmFrZQ==" },
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(422);
    expect((await response.json()).message).toContain("photos are no longer supported");
    expect(updateExecutive).not.toHaveBeenCalled();
  });

  it("clears only legacy executive and faculty profile photo fields", async () => {
    const updateExecutives = vi
      .spyOn(models.Executive.collection, "updateMany")
      .mockResolvedValue({ modifiedCount: 2 });
    const updateFaculty = vi
      .spyOn(models.Resource.collection, "updateMany")
      .mockResolvedValue({ modifiedCount: 1 });

    await expect(server.clearLegacyProfilePhotos()).resolves.toEqual({
      executives: 2,
      faculty: 1,
    });

    expect(updateExecutives).toHaveBeenCalledWith(
      { photo: { $exists: true } },
      { $unset: { photo: "" } },
    );
    expect(updateFaculty).toHaveBeenCalledWith(
      { bucket: "faculty", "data.photo": { $exists: true } },
      { $unset: { "data.photo": "" } },
    );
  });

  it("omits profile photos from public team member data", async () => {
    vi.spyOn(models.Executive, "find").mockReturnValue(
      findQuery([
        {
          id: "exec-1",
          name: "Alex Example",
          photo: "data:image/jpeg;base64,ZmFrZQ==",
          rowId: "row_hod_faculty",
          order: 1,
          clubAssignments: [
            { clubId: "club-1", designationId: "designation-1" },
          ],
        },
      ]),
    );
    vi.spyOn(models.Club, "find").mockReturnValue(
      findQuery([{ _id: "club-1", name: "Robotics" }]),
    );
    vi.spyOn(models.Designation, "find").mockReturnValue(
      findQuery([{ _id: "designation-1", name: "Club Lead" }]),
    );
    vi.spyOn(models.Resource, "find").mockImplementation((criteria) =>
      findQuery(
        criteria.bucket === "faculty"
          ? [
              {
                id: "faculty-1",
                data: {
                  name: "Professor Example",
                  designation: "Faculty Coordinator",
                  photo: "data:image/jpeg;base64,ZmFrZQ==",
                  order: 1,
                },
              },
            ]
          : [
              {
                id: "row_hod_faculty",
                data: { name: "HOD & Faculty", order: 1 },
              },
            ],
      ),
    );

    const response = await request("GET", "/public/team");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.executives[0]).not.toHaveProperty("photo");
    expect(body.faculty[0]).not.toHaveProperty("photo");
    expect(body.rows[0].members.every((member) => !("photo" in member))).toBe(
      true,
    );
  });

  it("returns designation and all club memberships to the executive dashboard", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "alex@example.com", role: "executive" }),
    );
    vi.spyOn(models.Account, "findOne").mockReturnValue(
      query({ ownerId: "exec-1", role: "executive" }),
    );
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({
        id: "exec-1",
        email: "alex@example.com",
        status: "approved",
        year: "1st year",
        clubId: "club-1",
        clubIds: ["club-1", "club-2"],
        clubAssignments: [
          { clubId: "club-1", designationId: "designation-1" },
          { clubId: "club-2", designationId: "designation-2" },
        ],
        isMentor: false,
      }),
    );
    vi.spyOn(models.Club, "find").mockReturnValue(
      query([
        { _id: "club-1", name: "Robotics" },
        { _id: "club-2", name: "IEEE" },
      ]),
    );
    vi.spyOn(models.Designation, "findById").mockImplementation((id) =>
      query({
        _id: id,
        name: id === "designation-1" ? "Treasurer" : "President",
      }),
    );
    vi.spyOn(models.Resource, "find").mockReturnValue(query([]));
    vi.spyOn(models.Domain, "find").mockReturnValue(query([]));

    const response = await request(
      "GET",
      "/executive/me",
      undefined,
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(200);
    expect((await response.json()).executive).toMatchObject({
      clubIds: ["club-1", "club-2"],
      designationId: "designation-1",
      clubs: ["Robotics", "IEEE"],
      club: "Robotics, IEEE",
      designation: "Treasurer",
      clubAssignments: [
        {
          clubId: "club-1",
          club: "Robotics",
          designationId: "designation-1",
          designation: "Treasurer",
        },
        {
          clubId: "club-2",
          club: "IEEE",
          designationId: "designation-2",
          designation: "President",
        },
      ],
    });
  });

  it("rejects academic-year values longer than the supported limit", async () => {
    stubApprovedExecutive();
    const updateExecutive = vi.spyOn(models.Executive, "findOneAndUpdate");

    const response = await request(
      "PUT",
      "/executive/profile",
      { year: "x".repeat(81) },
      "kquest_participant=valid-executive-session",
    );
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.fields.year).toContain("80 characters");
    expect(updateExecutive).not.toHaveBeenCalled();
  });

  it("detects administrator credentials through the common login", async () => {
    const previousEmail = process.env.ADMIN_EMAIL;
    const previousPassword = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "admin-password";
    const createSession = vi
      .spyOn(models.Session, "create")
      .mockImplementation(async (session) => session);

    try {
      const response = await request("POST", "/auth/login", {
        role: "admin",
        email: "ADMIN@example.com",
        password: "admin-password",
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        authenticated: true,
        role: "admin",
      });
      expect(createSession).toHaveBeenCalledWith(
        expect.objectContaining({ email: "admin@example.com", role: "admin" }),
      );
    } finally {
      if (previousEmail === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = previousEmail;
      if (previousPassword === undefined)
        delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = previousPassword;
    }
  });

  it("does not create an admin session from the executive login page", async () => {
    const previousEmail = process.env.ADMIN_EMAIL;
    const previousPassword = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_EMAIL = "admin@example.com";
    process.env.ADMIN_PASSWORD = "admin-password";
    const createSession = vi.spyOn(models.Session, "create");

    try {
      const response = await request("POST", "/auth/login", {
        role: "executive",
        email: "admin@example.com",
        password: "admin-password",
      });

      expect(response.status).toBe(403);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(createSession).not.toHaveBeenCalled();
    } finally {
      if (previousEmail === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = previousEmail;
      if (previousPassword === undefined)
        delete process.env.ADMIN_PASSWORD;
      else process.env.ADMIN_PASSWORD = previousPassword;
    }
  });

  it("detects an approved executive through the common login", async () => {
    const password = "executive-password-123";
    const account = {
      email: "alex@example.com",
      role: "executive",
      ownerId: "exec-1",
      passwordSalt: "test-salt",
      passwordHash: crypto
        .scryptSync(password, "test-salt", 64)
        .toString("hex"),
      save: vi.fn().mockResolvedValue(undefined),
    };
    vi.spyOn(models.Account, "findOne").mockResolvedValue(account);
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({
        id: "exec-1",
        email: "alex@example.com",
        status: "approved",
      }),
    );
    const createSession = vi
      .spyOn(models.Session, "create")
      .mockImplementation(async (session) => session);

    const response = await request("POST", "/auth/login", {
      role: "executive",
      email: "Alex@example.com",
      password,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      authenticated: true,
      role: "executive",
    });
    expect(response.headers.get("set-cookie")).toContain(
      "kquest_participant=",
    );
    expect(createSession).toHaveBeenCalledWith(
      expect.objectContaining({ email: "alex@example.com", role: "executive" }),
    );
  });

  it("does not grant executive access before admin approval", async () => {
    const password = "executive-password-123";
    vi.spyOn(models.Account, "findOne").mockResolvedValue({
      email: "alex@example.com",
      role: "executive",
      ownerId: "exec-1",
      passwordSalt: "test-salt",
      passwordHash: crypto
        .scryptSync(password, "test-salt", 64)
        .toString("hex"),
      save: vi.fn().mockResolvedValue(undefined),
    });
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({ id: "exec-1", status: "pending" }),
    );
    const createSession = vi.spyOn(models.Session, "create");

    const response = await request("POST", "/auth/login", {
      role: "executive",
      email: "alex@example.com",
      password,
    });
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.message).toContain("pending");
    expect(createSession).not.toHaveBeenCalled();
  });

  it("shows a pending team application without creating a participant session", async () => {
    const password = "participant-password-123";
    vi.spyOn(models.Account, "findOne").mockResolvedValue({
      email: "leader@example.com",
      role: "participant",
      ownerId: "team-1",
      passwordSalt: "test-salt",
      passwordHash: crypto
        .scryptSync(password, "test-salt", 64)
        .toString("hex"),
      save: vi.fn().mockResolvedValue(undefined),
    });
    vi.spyOn(models.Team, "findOne").mockReturnValue(
      query({
        id: "team-1",
        name: "Example Team",
        approvalStatus: "pending",
      }),
    );
    const createSession = vi.spyOn(models.Session, "create");

    const response = await request("POST", "/auth/login", {
      role: "participant",
      email: "leader@example.com",
      password,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      pending: true,
      role: "participant",
      status: "pending",
      teamName: "Example Team",
    });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("shows domain names in the admin team review list", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Config, "findOne").mockReturnValue(
      query({ value: { edition: { cfg: { registrationFee: 500 } } } }),
    );
    const team = {
      id: "team-1",
      domainId: "dm_ai",
      name: "Example Team",
      members: [{ name: "Team Leader", email: "leader@example.com", role: "leader" }],
      size: 1,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    const teamQuery = {
      sort: () => teamQuery,
      skip: () => teamQuery,
      limit: () => teamQuery,
      lean: () => Promise.resolve([team]),
    };
    vi.spyOn(models.Team, "find").mockReturnValue(teamQuery);
    vi.spyOn(models.Team, "countDocuments").mockResolvedValue(1);
    const domainQuery = {
      select: () => domainQuery,
      lean: () => Promise.resolve([{ _id: "dm_ai", name: "Artificial Intelligence" }]),
    };
    const findDomains = vi
      .spyOn(models.Domain, "find")
      .mockReturnValue(domainQuery);

    const response = await request(
      "GET",
      "/admin/teams",
      undefined,
      "kquest_admin=valid-admin-session",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject([
      { name: "Example Team", domainId: "dm_ai", domainName: "Artificial Intelligence" },
    ]);
    expect(findDomains).toHaveBeenCalledWith({ _id: { $in: ["dm_ai"] } });
  });

  it("does not generate a team ID when approving a registration", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Config, "findOne").mockReturnValue(
      query({ value: { content: { registration: { requirePaymentBeforeApproval: true } } } }),
    );
    const team = {
      id: "team-1",
      ref: "APP-ABC123",
      name: "Example Team",
      domainId: "dm_ai",
      approvalStatus: "pending",
      paymentStatus: "not_required",
      size: 1,
      members: [{ id: "leader-1", name: "Team Leader", email: "leader@example.com", role: "leader" }],
    };
    vi.spyOn(models.Team, "findOne").mockResolvedValue(team);
    const updateTeam = vi
      .spyOn(models.Team, "findOneAndUpdate")
      .mockReturnValue(
        query(Object.assign({}, team, { approvalStatus: "approved" })),
      );

    const response = await request(
      "POST",
      "/admin/teams/team-1/approval",
      { status: "approved" },
      "kquest_admin=valid-admin-session",
    );

    expect(response.status).toBe(200);
    expect(updateTeam.mock.calls[0][1].$set).toEqual({
      approvalStatus: "approved",
    });
    expect(team.teamId).toBeUndefined();
  });

  it("returns the latest executive approval status for status refreshes", async () => {
    vi.spyOn(models.Account, "findOne").mockReturnValue(
      query({ role: "executive" }),
    );
    vi.spyOn(models.Team, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({ status: "approved" }),
    );

    const response = await request("POST", "/auth/registration-status", {
      email: "alex@example.com",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      registered: true,
      role: "executive",
      status: "approved",
    });
  });

  it("reports the configured administrator email as already registered", async () => {
    const previousEmail = process.env.ADMIN_EMAIL;
    process.env.ADMIN_EMAIL = "admin@example.com";
    try {
      const response = await request("POST", "/auth/registration-status", {
        email: " ADMIN@example.com ",
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        registered: true,
        role: "admin",
        status: "active",
      });
    } finally {
      if (previousEmail === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = previousEmail;
    }
  });

  it("returns the latest approved team and payment status for status refreshes", async () => {
    vi.spyOn(models.Account, "findOne").mockReturnValue(
      query({ role: "participant" }),
    );
    vi.spyOn(models.Team, "findOne").mockReturnValue(
      query({
        approvalStatus: "approved",
        paymentStatus: "verified",
        name: "Example Team",
        teamId: "T27-001",
      }),
    );
    vi.spyOn(models.Executive, "findOne").mockReturnValue(query(null));

    const response = await request("POST", "/auth/registration-status", {
      email: "alex@example.com",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      registered: true,
      role: "participant",
      status: "approved",
      paymentStatus: "verified",
      teamId: "T27-001",
    });
  });

  it("keeps admin approval notifications out of participant sessions in shared browsers", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Resource, "find").mockImplementation(() => findQuery([]));
    vi.spyOn(models.Session, "findOne").mockImplementation(({ role }) =>
      query(role === "participant" ? { email: "leader@example.com" } : null),
    );
    vi.spyOn(models.Account, "findOne").mockReturnValue(
      query({ ownerId: "team-1" }),
    );
    vi.spyOn(models.Team, "findOne").mockReturnValue(
      query({
        id: "team-1",
        approvalStatus: "pending",
        paymentStatus: "pending",
        createdAt: new Date(),
      }),
    );
    const pendingTeams = vi
      .spyOn(models.Team, "find")
      .mockReturnValue(findQuery([{ createdAt: new Date() }]));
    const pendingExecutives = vi
      .spyOn(models.Executive, "find")
      .mockReturnValue(findQuery([{ createdAt: new Date() }]));

    const response = await request(
      "GET",
      "/notifications?scope=participant",
      undefined,
      "kquest_admin=valid-admin; kquest_participant=valid-participant",
    );
    const notifications = await response.json();

    expect(response.status).toBe(200);
    expect(notifications.map((item) => item.title)).toContain(
      "Application pending",
    );
    expect(notifications.map((item) => item.title)).not.toContain(
      "Team applications need review",
    );
    expect(pendingTeams).not.toHaveBeenCalled();
    expect(pendingExecutives).not.toHaveBeenCalled();
  });

  it("sends pending application notifications only to the admin scope", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Resource, "find").mockImplementation(() => findQuery([]));
    vi.spyOn(models.Session, "findOne").mockImplementation(({ role }) =>
      query(role === "admin" ? { email: "admin@example.com" } : null),
    );
    vi.spyOn(models.Team, "find").mockReturnValue(
      findQuery([{ createdAt: new Date() }]),
    );
    vi.spyOn(models.Executive, "find").mockReturnValue(
      findQuery([{ createdAt: new Date() }]),
    );

    const response = await request(
      "GET",
      "/notifications?scope=admin",
      undefined,
      "kquest_admin=valid-admin; kquest_participant=valid-participant",
    );
    const notifications = await response.json();
    const titles = notifications.map((item) => item.title);

    expect(response.status).toBe(200);
    expect(titles).toContain("Team applications need review");
    expect(titles).toContain("Executive applications need review");
    expect(titles).not.toContain("Application pending");
  });

  it("limits executive GitHub access to teams assigned to that executive", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "alex@example.com", role: "executive" }),
    );
    vi.spyOn(models.Account, "findOne").mockReturnValue(
      query({ ownerId: "exec-1", role: "executive" }),
    );
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({
        id: "exec-1",
        email: "alex@example.com",
        status: "approved",
        isMentor: true,
      }),
    );
    const findTeam = vi.spyOn(models.Team, "findOne").mockReturnValue(query(null));

    const response = await request(
      "GET",
      "/executive/github/team-2",
      undefined,
      "kquest_participant=valid-executive-session",
    );

    expect(response.status).toBe(404);
    expect(findTeam).toHaveBeenCalledWith({
      id: "team-2",
      mentorExecId: "exec-1",
      approvalStatus: "approved",
    });
  });

  it("creates password-protected accounts for executive applications", async () => {
    stubRegistrationEmailLookups();
    vi.spyOn(models.Club, "findById").mockReturnValue(query({ _id: "club-1" }));
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi
      .spyOn(models.Executive, "create")
      .mockImplementation(async (data) => ({
        ...data,
        status: "pending",
      }));
    const createAccount = vi
      .spyOn(models.Account, "create")
      .mockResolvedValue({});

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubId: "club-1",
      designationId: "designation-1",
      year: "M.Sc. 2nd year",
      password: "executive-password-123",
      linkedinUrl: "https://www.linkedin.com/in/alex-example/",
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      status: "pending",
      name: "ALEX EXAMPLE",
    });
    expect(createExecutive).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: "club-1",
        clubIds: ["club-1"],
        year: "M.Sc. 2nd year",
        section: "",
        linkedinUrl: "https://www.linkedin.com/in/alex-example",
      }),
    );
    expect(createExecutive.mock.calls[0][0]).not.toHaveProperty("photo");
    expect(createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "alex@example.com",
        role: "executive",
        ownerId: expect.any(String),
        passwordSalt: expect.any(String),
        passwordHash: expect.not.stringContaining("executive-password-123"),
      }),
    );
  });

  it("rejects executive registration when the email belongs to a participant account", async () => {
    stubRegistrationEmailLookups({
      account: { email: "leader@example.com", role: "participant" },
    });
    vi.spyOn(models.Club, "findById").mockReturnValue(
      query({ _id: "club-1" }),
    );
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi.spyOn(models.Executive, "create");

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "leader@example.com",
      clubId: "club-1",
      designationId: "designation-1",
      year: "III",
      password: "executive-password-123",
    });

    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain(
      "already registered or has an application",
    );
    expect(createExecutive).not.toHaveBeenCalled();
  });

  it("rejects registration with the configured administrator email", async () => {
    const previousEmail = process.env.ADMIN_EMAIL;
    process.env.ADMIN_EMAIL = "admin@example.com";
    vi.spyOn(models.Club, "findById").mockReturnValue(
      query({ _id: "club-1" }),
    );
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi.spyOn(models.Executive, "create");

    try {
      const response = await request("POST", "/register/executive", {
        name: "Admin Example",
        email: "admin@example.com",
        clubId: "club-1",
        designationId: "designation-1",
        year: "III",
        password: "executive-password-123",
      });

      expect(response.status).toBe(409);
      expect((await response.json()).message).toContain(
        "already registered or has an application",
      );
      expect(createExecutive).not.toHaveBeenCalled();
    } finally {
      if (previousEmail === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = previousEmail;
    }
  });

  it("rejects legacy photo uploads during executive registration", async () => {
    const createExecutive = vi.spyOn(models.Executive, "create");

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      password: "executive-password-123",
      photo: { dataUrl: "data:image/jpeg;base64,ZmFrZQ==" },
    });

    expect(response.status).toBe(422);
    expect((await response.json()).message).toContain(
      "does not collect profile photos",
    );
    expect(createExecutive).not.toHaveBeenCalled();
  });

  it("stores multiple valid clubs selected by an executive applicant", async () => {
    stubRegistrationEmailLookups();
    vi.spyOn(models.Club, "findById").mockImplementation((id) =>
      query({ _id: id, name: id === "club-1" ? "Robotics" : "IEEE" }),
    );
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi
      .spyOn(models.Executive, "create")
      .mockImplementation(async (data) => data);
    vi.spyOn(models.Account, "create").mockResolvedValue({});

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubIds: ["club-1", "club-2", "club-1"],
      designationId: "designation-1",
      year: "III",
      section: "A",
      password: "executive-password-123",
    });

    expect(response.status).toBe(201);
    expect(createExecutive).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: "club-1",
        clubIds: ["club-1", "club-2"],
      }),
    );
  });

  it("stores the selected designation separately for each club", async () => {
    stubRegistrationEmailLookups();
    vi.spyOn(models.Club, "findById").mockImplementation((id) =>
      query({ _id: id }),
    );
    vi.spyOn(models.Designation, "findById").mockImplementation((id) =>
      query({ _id: id }),
    );
    const createExecutive = vi
      .spyOn(models.Executive, "create")
      .mockImplementation(async (data) => data);
    vi.spyOn(models.Account, "create").mockResolvedValue({});
    const clubAssignments = [
      { clubId: "club-1", designationId: "designation-1" },
      { clubId: "club-2", designationId: "designation-2" },
    ];

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubAssignments,
      year: "III",
      section: "A",
      password: "executive-password-123",
    });

    expect(response.status).toBe(201);
    expect(createExecutive).toHaveBeenCalledWith(
      expect.objectContaining({
        clubId: "club-1",
        clubIds: ["club-1", "club-2"],
        designationId: "designation-1",
        clubAssignments,
      }),
    );
  });

  it("rejects a selected club without its own designation", async () => {
    const createExecutive = vi.spyOn(models.Executive, "create");

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubAssignments: [
        { clubId: "club-1", designationId: "designation-1" },
        { clubId: "club-2", designationId: "" },
      ],
      year: "III",
      section: "A",
      password: "executive-password-123",
    });
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.fields.clubAssignments).toContain("designation");
    expect(createExecutive).not.toHaveBeenCalled();
  });

  it("rejects an executive application containing an unknown club", async () => {
    vi.spyOn(models.Club, "findById").mockImplementation((id) =>
      query(id === "club-1" ? { _id: id } : null),
    );
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi.spyOn(models.Executive, "create");

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubIds: ["club-1", "unknown-club"],
      designationId: "designation-1",
      year: "III",
      section: "A",
      password: "executive-password-123",
    });
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.fields.clubIds).toContain("valid clubs");
    expect(createExecutive).not.toHaveBeenCalled();
  });

  it("allows an executive application to omit the LinkedIn URL", async () => {
    stubRegistrationEmailLookups();
    vi.spyOn(models.Club, "findById").mockReturnValue(query({ _id: "club-1" }));
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi
      .spyOn(models.Executive, "create")
      .mockImplementation(async (data) => data);
    vi.spyOn(models.Account, "create").mockResolvedValue({});

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubId: "club-1",
      designationId: "designation-1",
      year: "III",
      section: "A",
      password: "executive-password-123",
    });

    expect(response.status).toBe(201);
    expect(createExecutive).toHaveBeenCalledWith(
      expect.objectContaining({ linkedinUrl: "" }),
    );
  });

  it("rejects LinkedIn URLs that point outside LinkedIn", async () => {
    vi.spyOn(models.Club, "findById").mockReturnValue(query({ _id: "club-1" }));
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi.spyOn(models.Executive, "create");

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubId: "club-1",
      designationId: "designation-1",
      year: "III",
      section: "A",
      password: "executive-password-123",
      linkedinUrl: "https://example.com/alex",
    });
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.fields.linkedinUrl).toContain("LinkedIn profile URL");
    expect(createExecutive).not.toHaveBeenCalled();
  });

  it("saves LinkedIn URLs edited by an admin", async () => {
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({ id: "exec-1", rowId: "row-1" }),
    );
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(
        query({
          id: "exec-1",
          linkedinUrl: "https://www.linkedin.com/in/alex-example",
        }),
      );

    const response = await request(
      "PUT",
      "/admin/executives/exec-1",
      { linkedinUrl: "https://linkedin.com/in/alex-example/" },
      "kquest_admin=valid-session",
    );

    expect(response.status).toBe(200);
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1" },
      { $set: { linkedinUrl: "https://www.linkedin.com/in/alex-example" } },
      { new: true },
    );
  });

  it("saves per-club designations changed by an admin", async () => {
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({ id: "exec-1", email: "alex@example.com" }),
    );
    const clubIds = ["club-robotics", "club-coding"];
    const designationIds = ["designation-lead", "designation-member"];
    const clubAssignments = clubIds.map((clubId, index) => ({
      clubId,
      designationId: designationIds[index],
    }));
    vi.spyOn(models.Club, "find").mockReturnValue(
      query(clubIds.map((_id) => ({ _id }))),
    );
    vi.spyOn(models.Designation, "findById").mockImplementation((id) =>
      query({ _id: id }),
    );
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(
        query({
          id: "exec-1",
          clubAssignments,
        }),
      );

    const response = await request(
      "PUT",
      "/admin/executives/exec-1",
      { clubAssignments },
      "kquest_admin=valid-session",
    );

    expect(response.status).toBe(200);
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1" },
      {
        $set: {
          clubAssignments,
          clubIds,
          clubId: clubIds[0],
          designationId: designationIds[0],
        },
      },
      { new: true },
    );
  });

  it("saves admin-edited executive details to the executive record", async () => {
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({ id: "exec-1", email: "alex@example.com" }),
    );
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(
        query({
          id: "exec-1",
          name: "ALEX EXAMPLE",
          year: "M.Sc. 2nd year",
          section: "",
          linkedinUrl: "https://www.linkedin.com/in/alex-example",
        }),
      );

    const response = await request(
      "PUT",
      "/admin/executives/exec-1",
      {
        name: "Alex Example",
        year: "M.Sc. 2nd year",
        section: "",
        linkedinUrl: "https://linkedin.com/in/alex-example/",
      },
      "kquest_admin=valid-session",
    );

    expect(response.status).toBe(200);
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1" },
      {
        $set: {
          name: "ALEX EXAMPLE",
          year: "M.Sc. 2nd year",
          section: "",
          linkedinUrl: "https://www.linkedin.com/in/alex-example",
        },
      },
      { new: true },
    );
  });

  it("updates the executive account when an admin changes its email", async () => {
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Executive, "findOne").mockImplementation((filter) =>
      query(filter.email ? null : { id: "exec-1", email: "old@example.com" }),
    );
    vi.spyOn(models.Account, "findOne").mockImplementation((filter) =>
      query(
        filter.ownerId
          ? { email: "old@example.com", ownerId: "exec-1", role: "executive" }
          : null,
      ),
    );
    const updateAccount = vi
      .spyOn(models.Account, "updateOne")
      .mockResolvedValue({ matchedCount: 1 });
    const updateSessions = vi
      .spyOn(models.Session, "updateMany")
      .mockResolvedValue({ matchedCount: 1 });
    const updateExecutive = vi
      .spyOn(models.Executive, "findOneAndUpdate")
      .mockReturnValue(query({ id: "exec-1", email: "new@example.com" }));

    const response = await request(
      "PUT",
      "/admin/executives/exec-1",
      { email: "NEW@example.com" },
      "kquest_admin=valid-session",
    );

    expect(response.status).toBe(200);
    expect(updateAccount).toHaveBeenCalledWith(
      { ownerId: "exec-1", role: "executive" },
      { $set: { email: "new@example.com" } },
    );
    expect(updateExecutive).toHaveBeenCalledWith(
      { id: "exec-1" },
      { $set: { email: "new@example.com" } },
      { new: true },
    );
    expect(updateSessions).toHaveBeenCalledWith(
      { email: "old@example.com", role: "executive" },
      { $set: { email: "new@example.com" } },
    );
  });

  it("rejects a roster email already used by an executive application", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(
      query({
        value: {
          edition: {
            cfg: {
              registrationStatus: "open",
              registrationFee: 0,
              teamSizeMin: 2,
              teamSizeMax: 2,
            },
          },
        },
      }),
    );
    vi.spyOn(models.Domain, "findById").mockReturnValue(
      query({ _id: "dm_ai" }),
    );
    stubRegistrationEmailLookups({
      executive: { email: "member@example.com" },
    });
    const createTeam = vi.spyOn(models.Team, "create");

    const response = await request("POST", "/register/leader", {
      teamName: "New Team",
      teamSize: 2,
      domainId: "dm_ai",
      name: "Team Leader",
      email: "leader@example.com",
      password: "A-long-test-password",
      phone: "9876543210",
      college: "KIOT",
      department: "IT",
      year: "1st year",
      section: "A",
      members: [
        {
          name: "Roster Member",
          email: "member@example.com",
          phone: "9876543211",
        },
      ],
    });

    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain(
      "already registered or has an application",
    );
    expect(createTeam).not.toHaveBeenCalled();
  });

  it("rejects a payment reference already used by another team", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(
      query({
        value: {
          edition: {
            cfg: {
              registrationStatus: "open",
              registrationFee: 10,
              teamSizeMin: 1,
              teamSizeMax: 1,
            },
          },
        },
      }),
    );
    vi.spyOn(models.Domain, "findById").mockReturnValue(
      query({ _id: "dm_ai" }),
    );
    const findTeam = vi
      .spyOn(models.Team, "findOne")
      .mockReturnValue(findQuery({ _id: "existing-team" }));
    const createTeam = vi.spyOn(models.Team, "create");

    const response = await request("POST", "/register/leader", {
      teamName: "New Team",
      teamSize: 1,
      domainId: "dm_ai",
      name: "Team Leader",
      email: "leader@example.com",
      password: "A-long-test-password",
      phone: "9876543210",
      college: "KIOT",
      department: "IT",
      year: "1st year",
      section: "A",
      members: [],
      payment: {
        payerName: "Team Leader",
        reference: "upi 123",
        amount: 10,
        date: "2026-04-04",
      },
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      message: "This transaction / UTR reference has already been used.",
      fields: {
        payRef:
          "This transaction reference is already associated with a registration.",
      },
    });
    expect(findTeam).toHaveBeenCalledWith({
      paymentReferenceCanonical: "UPI123",
    });
    expect(createTeam).not.toHaveBeenCalled();
    const paymentReferenceIndex = models.Team.schema
      .indexes()
      .find(([keys]) => keys.paymentReferenceCanonical === 1);
    expect(paymentReferenceIndex[1]).toMatchObject({
      unique: true,
      sparse: true,
    });
  });

  it("reports a duplicate transaction reference if concurrent registration wins the unique index", async () => {
    vi.spyOn(models.Account, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Executive, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Config, "findOne").mockReturnValue(
      query({
        value: {
          edition: {
            cfg: {
              registrationStatus: "open",
              registrationFee: 10,
              teamSizeMin: 1,
              teamSizeMax: 1,
            },
          },
        },
      }),
    );
    vi.spyOn(models.Domain, "findById").mockReturnValue(
      query({
        _id: "dm_ai",
        maxTeams: null,
        reservedTeams: 0,
        reservationsInitialized: true,
      }),
    );
    vi.spyOn(models.Team, "findOne").mockReturnValue(findQuery(null));
    vi.spyOn(models.Domain, "findOneAndUpdate").mockReturnValue(
      query({
        _id: "dm_ai",
        maxTeams: null,
        reservedTeams: 1,
        reservationsInitialized: true,
      }),
    );
    vi.spyOn(models.Domain, "updateOne").mockResolvedValue({
      matchedCount: 1,
    });
    vi.spyOn(models.Team, "create").mockRejectedValue(
      Object.assign(new Error("duplicate key"), {
        code: 11000,
        keyPattern: { paymentReferenceCanonical: 1 },
      }),
    );

    const response = await request("POST", "/register/leader", {
      teamName: "New Team",
      teamSize: 1,
      domainId: "dm_ai",
      name: "Team Leader",
      email: "leader@example.com",
      password: "A-long-test-password",
      phone: "9876543210",
      college: "KIOT",
      department: "IT",
      year: "1st year",
      section: "A",
      members: [],
      payment: {
        payerName: "Team Leader",
        reference: "UPI123",
        amount: 10,
        date: "2026-04-04",
      },
    });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      message: "This transaction / UTR reference has already been used.",
      fields: {
        payRef:
          "This transaction reference is already associated with a registration.",
      },
    });
  });

  it("atomically reserves a domain's final team spot", async () => {
    stubRegistrationEmailLookups();
    const config = {
      edition: {
        cfg: {
          registrationStatus: "open",
          teamSizeMin: 1,
          teamSizeMax: 1,
        },
      },
    };
    const domain = {
      _id: "dm_ai",
      name: "AI",
      maxTeams: 1,
      reservedTeams: 0,
      reservationsInitialized: true,
    };
    vi.spyOn(models.Config, "findOne").mockReturnValue(query({ value: config }));
    vi.spyOn(models.Domain, "findById").mockReturnValue(query(domain));
    let reservedTeams = 0;
    const reserve = vi
      .spyOn(models.Domain, "findOneAndUpdate")
      .mockImplementation((filter, update) => {
        if (reservedTeams >= domain.maxTeams) return query(null);
        reservedTeams += update.$inc.reservedTeams;
        return query(Object.assign({}, domain, { reservedTeams }));
      });
    const createTeam = vi
      .spyOn(models.Team, "create")
      .mockImplementation(async (team) => team);
    vi.spyOn(models.Account, "insertMany").mockResolvedValue([]);

    listener = server.app.listen(0);
    await new Promise((resolve) => listener.once("listening", resolve));
    const { port } = listener.address();
    const register = (suffix) =>
      fetch(`http://127.0.0.1:${port}/api/v1/register/leader`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamName: "Team " + suffix,
          teamSize: 1,
          domainId: "dm_ai",
          name: "Team Leader",
          email: "leader-" + suffix + "@example.com",
          password: "A-long-test-password",
          phone: "9876543210",
          college: "KIOT",
          department: "IT",
          year: "1st year",
          section: "A",
          members: [],
        }),
      });

    const responses = await Promise.all([register("one"), register("two")]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201,
      409,
    ]);
    expect(reserve).toHaveBeenCalledTimes(2);
    expect(reserve.mock.calls[0][0].$expr).toEqual({
      $or: [
        { $eq: [{ $ifNull: ["$maxTeams", null] }, null] },
        { $lt: ["$reservedTeams", "$maxTeams"] },
      ],
    });
    expect(createTeam).toHaveBeenCalledTimes(1);
  });

  it("reports available team spots in public registration options", async () => {
    vi.spyOn(models.Club, "find").mockReturnValue(findQuery([]));
    vi.spyOn(models.Designation, "find").mockReturnValue(findQuery([]));
    vi.spyOn(models.Domain, "find").mockReturnValue(
      findQuery([
        {
          _id: "dm_ai",
          name: "AI",
          maxTeams: 3,
          reservedTeams: 2,
          reservationsInitialized: true,
        },
        {
          _id: "dm_full",
          name: "Full",
          maxTeams: 2,
          reservedTeams: 2,
          reservationsInitialized: true,
        },
      ]),
    );

    const response = await request("GET", "/public/options");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.domains[0]).toMatchObject({
      id: "dm_ai",
      maxTeams: 3,
      reservedTeams: 2,
      availableTeams: 1,
      isFull: false,
    });
    expect(body.domains[1]).toMatchObject({
      availableTeams: 0,
      isFull: true,
    });
  });
});
