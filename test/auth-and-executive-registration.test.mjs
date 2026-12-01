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
  Club: mongoose.model("Club"),
  Designation: mongoose.model("Designation"),
  Executive: mongoose.model("Executive"),
  Session: mongoose.model("Session"),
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

describe("session and executive registration", () => {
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

  it("accepts executive applications without creating password accounts", async () => {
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
    const createAccount = vi.spyOn(models.Account, "create");

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubId: "club-1",
      designationId: "designation-1",
      year: "III",
      section: "A",
      linkedinUrl: "https://www.linkedin.com/in/alex-example/",
      photo: { dataUrl: "data:image/jpeg;base64,ZmFrZQ==" },
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      status: "pending",
      name: "ALEX EXAMPLE",
    });
    expect(createExecutive).toHaveBeenCalledWith(
      expect.objectContaining({
        linkedinUrl: "https://www.linkedin.com/in/alex-example",
      }),
    );
    expect(createAccount).not.toHaveBeenCalled();
  });

  it("allows an executive application to omit the LinkedIn URL", async () => {
    vi.spyOn(models.Club, "findById").mockReturnValue(query({ _id: "club-1" }));
    vi.spyOn(models.Designation, "findById").mockReturnValue(
      query({ _id: "designation-1" }),
    );
    const createExecutive = vi
      .spyOn(models.Executive, "create")
      .mockImplementation(async (data) => data);

    const response = await request("POST", "/register/executive", {
      name: "Alex Example",
      email: "alex@example.com",
      clubId: "club-1",
      designationId: "designation-1",
      year: "III",
      section: "A",
      photo: { dataUrl: "data:image/jpeg;base64,ZmFrZQ==" },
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
      linkedinUrl: "https://example.com/alex",
      photo: { dataUrl: "data:image/jpeg;base64,ZmFrZQ==" },
    });
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.fields.linkedinUrl).toContain("LinkedIn profile URL");
    expect(createExecutive).not.toHaveBeenCalled();
  });

  it("saves LinkedIn URLs edited by an admin", async () => {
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
});
