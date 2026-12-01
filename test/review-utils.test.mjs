// Runtime validation coverage for private review scoring and repository reports.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  containsEvaluationResultLanguage,
  groqUpstreamFailure,
  normalizeRepoAnalysis,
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

  it("returns qualitative sections and rejects scores or rankings", () => {
    const report = normalizeRepoAnalysis({
      summary: "The public repository shows steady development activity.",
      strengths: ["Several contributors have committed recently.", "The repository has a clear primary language."],
      improvements: ["Add clearer project documentation.", "Publish a setup guide for reviewers."],
    });
    expect(report.strengths).toHaveLength(2);
    expect(() =>
      normalizeRepoAnalysis({
        summary: "The project scored 8 out of 10.",
        strengths: ["Strong teamwork.", "Good structure."],
        improvements: ["Write docs.", "Add tests."],
      }),
    ).toThrow(/invalid repository summary/i);
    expect(containsEvaluationResultLanguage("ranked first")).toBe(true);
    expect(containsEvaluationResultLanguage("score 8/10")).toBe(true);
  });
});
