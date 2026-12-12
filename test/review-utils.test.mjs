// Runtime validation coverage for private review scoring and repository reports.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  containsEvaluationResultLanguage,
  codeFingerprints,
  exactCodeMatches,
  groqUpstreamFailure,
  normalizeRepoAnalysis,
  repositoryStructureSignals,
  repoReviewSignals,
  reviewScores,
} = require("../review-utils");

const form = {
  criteria: [
    { id: "problem", maxScore: 10 },
    { id: "teamwork", maxScore: 5 },
  ],
};
const thrown = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected the operation to fail.");
};

describe("private review scores", () => {
  it("accepts zero and numeric input values within each criterion limit", () => {
    expect(reviewScores(form, { problem: "0", teamwork: 5 }, true)).toEqual({
      problem: 0,
      teamwork: 5,
    });
  });

  it("allows partial scores for drafting but requires every criterion when requested", () => {
    expect(reviewScores(form, { problem: 7 }, false)).toEqual({ problem: 7 });
    const error = thrown(() => reviewScores(form, { problem: 7 }, true));
    expect(error.status).toBe(422);
    expect(error.fields).toEqual({ teamwork: "Enter a score." });
  });

  it("rejects fractional and out-of-range values", () => {
    expect(thrown(() => reviewScores(form, { problem: 10.5 }, false)).status).toBe(422);
    expect(thrown(() => reviewScores(form, { teamwork: 6 }, false)).status).toBe(422);
  });
});

describe("qualitative repository analysis", () => {
  it("reports actionable Groq configuration failures without exposing provider payloads", () => {
    expect(groqUpstreamFailure(401).message).toMatch(/GROQ_API_KEY/);
    expect(groqUpstreamFailure(403).message).toMatch(/permissions and model access/);
    expect(groqUpstreamFailure(404).message).toMatch(/GROQ_MODEL/);
    expect(groqUpstreamFailure(400).status).toBe(502);
  });

  it("sends only anonymized repository metrics, not identity or commit text", () => {
    const signals = repoReviewSignals(
      {
        repo: {
          language: "JavaScript",
          pushedAt: "2026-11-30T00:00:00Z",
          createdAt: "2026-11-20T00:00:00Z",
          stars: 4,
          forks: 2,
          openIssues: 1,
          sizeKb: 128,
        },
        commits: [
          { author: "leader-name", message: "private commit message" },
          { author: "member-name", message: "another private message" },
          { author: "leader-name", message: "more private text" },
        ],
      },
      Date.parse("2026-12-01T00:00:00Z"),
    );
    expect(signals).toEqual({
      primaryLanguage: "JavaScript",
      recentCommitCount: 3,
      activeContributorCount: 2,
      daysSinceLastPush: 1,
      repositoryAgeDays: 11,
      stars: 4,
      forks: 2,
      openIssues: 1,
      repositorySizeKb: 128,
    });
    expect(JSON.stringify(signals)).not.toContain("leader-name");
    expect(JSON.stringify(signals)).not.toContain("private commit message");
  });

  it("normalizes the three requested repository-review sections", () => {
    const report = normalizeRepoAnalysis({
      summary: "The repository has a clear, modular structure.",
      consistency: {
        summary: "The project has consistent source organization.",
        evidence: ["Source code is grouped under a common source directory."],
      },
      plagiarism: {
        summary: "No exact source-file matches were found in the scanned peers.",
        evidence: ["Comparison was limited to previously scanned team repositories."],
      },
      systemDesign: {
        summary: "The repository separates service and UI components.",
        evidence: ["API, services, and components are organized separately."],
      },
    });
    expect(report.consistency.evidence).toHaveLength(1);
    expect(() =>
      normalizeRepoAnalysis({
        summary: "Incomplete report.",
      }),
    ).toThrow(/invalid repository summary/i);
    expect(containsEvaluationResultLanguage("ranked first")).toBe(true);
    expect(containsEvaluationResultLanguage("score 8/10")).toBe(true);
  });

  it("filters source fingerprints and computes exact matches across scanned teams", () => {
    const files = codeFingerprints([
      { type: "blob", path: "src/app.ts", sha: "same", size: 400 },
      { type: "blob", path: "node_modules/pkg/index.js", sha: "ignored", size: 500 },
      { type: "blob", path: "src/tiny.js", sha: "small", size: 20 },
      { type: "blob", path: "README.md", sha: "docs", size: 500 },
    ]);
    expect(files).toEqual([{ sha: "same", path: "src/app.ts" }]);
    expect(
      exactCodeMatches(files, [
        {
          teamId: "team-2",
          teamName: "Other Team",
          fingerprints: [{ sha: "same", path: "app/app.ts" }],
        },
      ]),
    ).toEqual([
      {
        teamId: "team-2",
        teamName: "Other Team",
        fileCount: 1,
        examples: [{ targetPath: "src/app.ts", otherPath: "app/app.ts" }],
      },
    ]);
  });

  it("summarizes repository structure without including file contents or names", () => {
    const signals = repositoryStructureSignals(
      { language: "TypeScript" },
      [{ author: "alice" }, { author: "bob" }],
      [
        { type: "blob", path: "src/services/user.ts" },
        { type: "blob", path: "tests/user.test.ts" },
        { type: "blob", path: "package.json" },
        { type: "blob", path: "README.md" },
      ],
    );
    expect(signals).toMatchObject({
      primaryLanguage: "TypeScript",
      recentCommitCount: 2,
      contributorCount: 2,
      sourceFileCount: 2,
      testFileCount: 1,
      configurationMarkers: ["package.json", "readme.md"],
      architectureSignals: ["services", "src", "tests"],
    });
    expect(JSON.stringify(signals)).not.toContain("alice");
    expect(JSON.stringify(signals)).not.toContain("user.ts");
  });
});
