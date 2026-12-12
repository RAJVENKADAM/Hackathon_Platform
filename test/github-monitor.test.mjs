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
  RepositoryAnalysis: mongoose.model("RepositoryAnalysis"),
  Session: mongoose.model("Session"),
  Team: mongoose.model("Team"),
};
let listener;
const previousGroqApiKey = process.env.GROQ_API_KEY;

afterEach(async () => {
  if (listener) {
    await new Promise((resolve) => listener.close(resolve));
    listener = null;
  }
  if (previousGroqApiKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = previousGroqApiKey;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function query(value) {
  return { lean: () => Promise.resolve(value) };
}

function chainedQuery(value) {
  const result = {
    lean: () => Promise.resolve(value),
    limit: () => result,
    select: () => result,
    skip: () => result,
    sort: () => result,
  };
  return result;
}

async function request(method, path, body) {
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
      Cookie: "kquest_admin=valid-admin-session",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("admin GitHub monitor", () => {
  it("lists all teams, including teams without a connected repository", async () => {
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Team, "find").mockReturnValue(
      chainedQuery([
        {
          id: "team-1",
          name: "Team One",
          domainId: "domain-1",
          repoUrl: "https://github.com/example/team-one",
          approvalStatus: "approved",
        },
        {
          id: "team-2",
          name: "Team Two",
          domainId: "domain-2",
          repoUrl: "",
          approvalStatus: "pending",
        },
      ]),
    );
    vi.spyOn(models.Team, "countDocuments").mockResolvedValue(2);
    vi.spyOn(models.RepositoryAnalysis, "find").mockReturnValue(
      chainedQuery([
        {
          teamId: "team-1",
          repoUrl: "https://github.com/example/team-one",
          report: { summary: "Existing analysis." },
        },
      ]),
    );

    const response = await request("GET", "/admin/github-monitor");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      total: 2,
      teams: [
        {
          id: "team-1",
          name: "Team One",
          domainId: "domain-1",
          repoUrl: "https://github.com/example/team-one",
          approvalStatus: "approved",
          analysis: { summary: "Existing analysis." },
        },
        {
          id: "team-2",
          name: "Team Two",
          domainId: "domain-2",
          repoUrl: "",
          approvalStatus: "pending",
          analysis: null,
        },
      ],
    });
  });

  it("generates a structured AI report without sending repository contents or identities", async () => {
    process.env.GROQ_API_KEY = "test-key";
    vi.spyOn(models.Session, "findOne").mockReturnValue(
      query({ email: "admin@example.com", role: "admin" }),
    );
    vi.spyOn(models.Team, "findOne").mockReturnValue(
      query({
        id: "team-1",
        name: "Private Team Name",
        repoUrl: "https://github.com/example/project",
      }),
    );
    vi.spyOn(models.Team, "find").mockReturnValue(chainedQuery([]));
    vi.spyOn(models.RepositoryAnalysis, "find").mockReturnValue(
      chainedQuery([]),
    );
    const saveReport = vi
      .spyOn(models.RepositoryAnalysis, "findOneAndUpdate")
      .mockResolvedValue({});
    const aiReport = {
      summary: "The repository has a coherent structure.",
      consistency: {
        summary: "Source organization is consistent.",
        evidence: ["Source files share a common directory structure."],
      },
      plagiarism: {
        summary: "No exact matches were found in the scanned peers.",
        evidence: ["Only previously scanned repositories are included."],
      },
      systemDesign: {
        summary: "The layout suggests separation between application layers.",
        evidence: ["Service and test directories are present."],
      },
    };
    const groqRequests = [];
    const nodeFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, init) => {
        if (typeof url === "string" && url.startsWith("http://127.0.0.1:"))
          return nodeFetch(url, init);
        if (url === "https://api.groq.com/openai/v1/chat/completions") {
          groqRequests.push(JSON.parse(init.body));
          return jsonResponse({
            choices: [{ message: { content: JSON.stringify(aiReport) } }],
          });
        }
        if (url.endsWith("/commits?per_page=30")) {
          return jsonResponse([
            {
              sha: "commit-sha",
              commit: {
                message: "private commit message",
                author: { name: "private author", date: "2026-12-01T00:00:00Z" },
              },
              author: { login: "private-user" },
            },
          ]);
        }
        if (url.endsWith("/git/trees/main?recursive=1")) {
          return jsonResponse({
            truncated: false,
            tree: [
              {
                type: "blob",
                path: "src/app.ts",
                sha: "source-file-hash",
                size: 500,
              },
              {
                type: "blob",
                path: "tests/app.test.ts",
                sha: "test-file-hash",
                size: 300,
              },
              {
                type: "blob",
                path: "package.json",
                sha: "manifest-hash",
                size: 400,
              },
            ],
          });
        }
        if (url === "https://api.github.com/repos/example/project") {
          return jsonResponse({
            full_name: "example/project",
            html_url: "https://github.com/example/project",
            default_branch: "main",
            language: "TypeScript",
            created_at: "2026-11-01T00:00:00Z",
            pushed_at: "2026-12-01T00:00:00Z",
            stargazers_count: 0,
            forks_count: 0,
            open_issues_count: 0,
            size: 12,
          });
        }
        throw new Error("Unexpected upstream request: " + url);
      }),
    );

    const response = await request("POST", "/admin/github/team-1/analyze", {});

    expect(response.status).toBe(200);
    const report = await response.json();
    expect(report).toMatchObject({
      consistency: { summary: expect.any(String) },
      plagiarism: { summary: expect.any(String) },
      systemDesign: { summary: expect.any(String) },
      comparisonCoverage: {
        scannedRepositories: 0,
        connectedRepositories: 0,
        unscannedRepositories: 0,
      },
      limitations: expect.arrayContaining([
        expect.stringContaining("not sent"),
        expect.stringContaining("not proof"),
      ]),
    });
    expect(saveReport.mock.calls[0][1].$set.fingerprints).toEqual([
      { sha: "source-file-hash", path: "src/app.ts" },
      { sha: "test-file-hash", path: "tests/app.test.ts" },
    ]);
    const aiPayload = JSON.stringify(groqRequests[0]);
    expect(aiPayload).not.toContain("source-file-hash");
    expect(aiPayload).not.toContain("src/app.ts");
    expect(aiPayload).not.toContain("private commit message");
    expect(aiPayload).not.toContain("private author");
    expect(aiPayload).not.toContain("private-user");
    expect(aiPayload).not.toContain("Private Team Name");
  });
});
