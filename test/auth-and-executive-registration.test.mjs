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
  Config: mongoose.model("Config"),
  Domain: mongoose.model("Domain"),
  Executive: mongoose.model("Executive"),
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
  const result = {
    lean: () => Promise.resolve(value),
    select: () => result,
  };
  return result;
}

async function request(method, path, body, cookie) {
  if (listener) {
    await new Promise((resolve) => listener.close(resolve));
    listener = null;
  }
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

describe("retired portals and team approval", () => {
  it("requires a payment screenshot for paid registrations", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Domain, "findById").mockReturnValue(
      query({ _id: "dm_ai", reservationsInitialized: true }),
    );

    const response = await request("POST", "/register/leader", {
      teamName: "Example Team",
      teamSize: 1,
      domainId: "dm_ai",
      name: "Team Leader",
      email: "leader@example.com",
      password: "123456",
      phone: "5551234567",
      college: "Example College",
      department: "Computer Science",
      year: "3rd year",
      members: [],
      payment: {
        payerName: "Team Leader",
        reference: "PAYMENT-350",
        amount: 350,
        date: "2026-12-15",
      },
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      fields: { payScreenshot: expect.stringContaining("payment screenshot") },
    });
  });

  it("accepts a six-character team leader password without requiring a section", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(
      query({
        value: {
          edition: {
            cfg: {
              registrationFee: 349,
              registrationWithFoodFee: 499,
              registrationWithoutFoodFee: 349,
            },
          },
        },
      }),
    );
    vi.spyOn(models.Domain, "findById").mockReturnValue(
      query({ _id: "dm_ai", reservationsInitialized: true }),
    );
    vi.spyOn(models.Domain, "findOneAndUpdate").mockReturnValue(
      query({ _id: "dm_ai", reservationsInitialized: true }),
    );
    vi.spyOn(models.Account, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Executive, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Team, "findOne").mockReturnValue(query(null));
    vi.spyOn(models.Team, "create").mockResolvedValue({
      id: "team-1",
      ref: "APP-ABC123",
      name: "Example Team",
      paymentStatus: "not_required",
      approvalStatus: "pending",
    });
    const accountInsert = vi
      .spyOn(models.Account, "insertMany")
      .mockResolvedValue([]);

    const response = await request("POST", "/register/leader", {
      teamName: "Example Team",
      teamSize: 1,
      domainId: "dm_ai",
      name: "Team Leader",
      email: "leader@example.com",
      password: "123456",
      phone: "5551234567",
      college: "Example College",
      department: "Computer Science",
      year: "3rd year",
      members: [],
      payment: {
        payerName: "Team Leader",
        reference: "PAYMENT-350",
        amount: 350,
        date: "2026-12-15",
      },
      paymentScreenshot: {
        name: "payment.jpg",
        size: 1024,
        type: "image/jpeg",
        dataUrl: "data:image/jpeg;base64,dGVzdA==",
      },
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ fee: 350 });
    expect(models.Team.create.mock.calls[0][0].payment).toMatchObject({
      amount: 350,
      screenshot: { name: "payment.jpg", type: "image/jpeg" },
    });
    expect(models.Team.create.mock.calls[0][0].members[0]).not.toHaveProperty(
      "section",
    );
    expect(accountInsert.mock.calls[0][0][0]).toMatchObject({
      email: "leader@example.com",
      role: "participant",
    });
  });

  it("rejects team leader passwords shorter than six characters", async () => {
    vi.spyOn(models.Config, "findOne").mockReturnValue(query(null));

    const response = await request("POST", "/register/leader", {
      teamName: "Example Team",
      teamSize: 1,
      domainId: "dm_ai",
      name: "Team Leader",
      email: "leader@example.com",
      password: "12345",
      phone: "5551234567",
      college: "Example College",
      department: "Computer Science",
      year: "3rd year",
      members: [],
    });

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      fields: { password: expect.stringContaining("6 characters") },
    });
  });

  it("returns not found for retired audit, edition, review, and executive routes", async () => {
    const retiredRoutes = [
      ["/admin/audit"],
      ["/admin/editions"],
      ["/admin/review-forms"],
      ["/admin/reviews"],
      ["/admin/executives"],
      ["/register/executive"],
      ["/executive/me"],
      ["/auth/session?role=executive"],
      ["/public/team"],
    ];

    for (const [path] of retiredRoutes) {
      const response = await request("GET", path);
      expect(response.status, path).toBe(404);
    }

    const executiveLogin = await request("POST", "/auth/login", {
      role: "executive",
    });
    expect(executiveLogin.status).toBe(404);
  });

  it("requires complete mentor details before approving a team", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Team, "findOne").mockResolvedValue({
      id: "team-1",
      approvalStatus: "pending",
      paymentStatus: "not_required",
    });
    const updateTeam = vi.spyOn(models.Team, "findOneAndUpdate");

    const response = await request(
      "POST",
      "/admin/teams/team-1/approval",
      { status: "approved" },
      "kquest_admin=valid-admin-session",
    );

    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      fields: {
        name: expect.any(String),
        phone: expect.any(String),
        email: expect.any(String),
      },
    });
    expect(updateTeam).not.toHaveBeenCalled();
  });

  it("stores the mentor details when approving a team without generating a team ID", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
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
      members: [
        {
          id: "leader-1",
          name: "Team Leader",
          email: "leader@example.com",
          role: "leader",
        },
      ],
    };
    vi.spyOn(models.Team, "findOne").mockResolvedValue(team);
    const updateTeam = vi.spyOn(models.Team, "findOneAndUpdate").mockReturnValue(
      query({
        ...team,
        approvalStatus: "approved",
        mentor: {
          name: "Jordan Mentor",
          phone: "+1 555 123 4567",
          email: "mentor@example.com",
        },
      }),
    );

    const response = await request(
      "POST",
      "/admin/teams/team-1/approval",
      {
        status: "approved",
        mentor: {
          name: "Jordan Mentor",
          phone: "+1 555 123 4567",
          email: "mentor@example.com",
        },
      },
      "kquest_admin=valid-admin-session",
    );

    expect(response.status).toBe(200);
    expect(updateTeam.mock.calls[0][1].$set).toEqual({
      approvalStatus: "approved",
      mentor: {
        name: "Jordan Mentor",
        phone: "+1 555 123 4567",
        email: "mentor@example.com",
      },
    });
    expect(team.teamId).toBeUndefined();
  });
});
