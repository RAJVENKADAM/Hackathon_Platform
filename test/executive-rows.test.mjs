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
  AuditEntry: mongoose.model("AuditEntry"),
  Club: mongoose.model("Club"),
  Designation: mongoose.model("Designation"),
  Executive: mongoose.model("Executive"),
  Resource: mongoose.model("Resource"),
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

function sortedQuery(value) {
  return { sort: () => query(value) };
}

async function request(method, path, body) {
  listener = server.app.listen(0);
  await new Promise((resolve) => listener.once("listening", resolve));
  const { port } = listener.address();
  return fetch(`http://127.0.0.1:${port}/api/v1${path}`, {
    method,
    headers: {
      Cookie: "kquest_admin=test-admin-session",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function stubAdminSession() {
  vi.spyOn(models.Session, "findOne").mockReturnValue(
    query({ email: "admin@example.com", role: "admin" }),
  );
}

describe("public executive rows", () => {
  it("combines faculty in the first named row and groups executives by assigned row", async () => {
    vi.spyOn(models.Executive, "find").mockReturnValue(
      sortedQuery([
        {
          id: "tt-1",
          name: "Tech member",
          rowId: "row_techtastic",
          order: 1,
          clubId: "club-tt",
          clubIds: ["club-tt", "club-ieee"],
          designationId: "designation-1",
          clubAssignments: [
            { clubId: "club-tt", designationId: "designation-1" },
            { clubId: "club-ieee", designationId: "designation-2" },
          ],
          linkedinUrl: "https://www.linkedin.com/in/tech-member",
        },
        {
          id: "ieee-1",
          name: "IEEE member",
          rowId: "row_ieee",
          order: 1,
          clubId: "club-ieee",
          designationId: "designation-1",
        },
      ]),
    );
    vi.spyOn(models.Designation, "find").mockReturnValue(
      query([
        { _id: "designation-1", name: "Member", priority: 1 },
        { _id: "designation-2", name: "Treasurer", priority: 2 },
      ]),
    );
    vi.spyOn(models.Club, "find").mockReturnValue(
      query([
        { _id: "club-tt", name: "TechTastic Club" },
        { _id: "club-ieee", name: "IEEE CIS Student Chapter" },
      ]),
    );
    vi.spyOn(models.Resource, "find").mockImplementation((filter) =>
      sortedQuery(
        filter.bucket === "faculty"
          ? [
              {
                id: "hod-1",
                data: {
                  name: "Head of Department",
                  designation: "HOD",
                  order: 1,
                  visible: true,
                },
              },
            ]
          : [
              {
                id: "row_hod_faculty",
                data: { name: "HOD & Faculty", order: 1 },
              },
              {
                id: "row_techtastic",
                data: { name: "TechTastic", order: 2 },
              },
              { id: "row_ieee", data: { name: "IEEE", order: 3 } },
            ],
      ),
    );

    const response = await request("GET", "/public/team");
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.rows.map((row) => row.name)).toEqual([
      "HOD & Faculty",
      "TechTastic",
      "IEEE",
    ]);
    expect(data.rows[0].members[0]).toMatchObject({
      name: "Head of Department",
      designation: "HOD",
    });
    expect(data.rows[1].members[0]).toMatchObject({
      name: "Tech member",
      club: "TechTastic Club, IEEE CIS Student Chapter",
      clubs: ["TechTastic Club", "IEEE CIS Student Chapter"],
      clubAssignments: [
        {
          clubId: "club-tt",
          club: "TechTastic Club",
          designationId: "designation-1",
          designation: "Member",
        },
        {
          clubId: "club-ieee",
          club: "IEEE CIS Student Chapter",
          designationId: "designation-2",
          designation: "Treasurer",
        },
      ],
      linkedinUrl: "https://www.linkedin.com/in/tech-member",
    });
    expect(data.rows[2].members[0]).toMatchObject({
      name: "IEEE member",
      club: "IEEE CIS Student Chapter",
    });
  });
});

describe("executive placement", () => {
  it("inserts into the requested place and shifts existing people down", async () => {
    stubAdminSession();
    vi.spyOn(models.AuditEntry, "create").mockResolvedValue({});
    vi.spyOn(models.Resource, "findOne").mockReturnValue(
      query({ id: "row-1" }),
    );
    vi.spyOn(models.Executive, "find").mockReturnValue(
      sortedQuery([
        { id: "exec-a", rowId: "row-1", order: 1 },
        { id: "exec-b", rowId: "row-1", order: 2 },
        { id: "exec-c", rowId: "row-1", order: 3 },
      ]),
    );
    vi.spyOn(models.Executive, "bulkWrite").mockResolvedValue({});
    vi.spyOn(models.Executive, "findOne").mockReturnValue(
      query({ id: "exec-c", rowId: "row-1", order: 2 }),
    );

    const response = await request("PUT", "/admin/executives/exec-c/placement", {
      rowId: "row-1",
      place: 2,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: "exec-c",
      rowId: "row-1",
      order: 2,
    });
    const operations = models.Executive.bulkWrite.mock.calls[0][0];
    const placements = Object.fromEntries(
      operations.map((operation) => [
        operation.updateOne.filter.id,
        operation.updateOne.update.$set,
      ]),
    );
    expect(placements).toEqual({
      "exec-a": { rowId: "row-1", order: 1 },
      "exec-c": { rowId: "row-1", order: 2 },
      "exec-b": { rowId: "row-1", order: 3 },
    });
  });

  it("rejects a place beyond the end of the destination row", async () => {
    stubAdminSession();
    vi.spyOn(models.Resource, "findOne").mockReturnValue(
      query({ id: "row-2" }),
    );
    vi.spyOn(models.Executive, "find").mockReturnValue(
      sortedQuery([{ id: "exec-a", rowId: "row-1", order: 1 }]),
    );
    const bulkWrite = vi.spyOn(models.Executive, "bulkWrite");

    const response = await request("PUT", "/admin/executives/exec-a/placement", {
      rowId: "row-2",
      place: 2,
    });

    expect(response.status).toBe(422);
    expect(bulkWrite).not.toHaveBeenCalled();
  });
});
