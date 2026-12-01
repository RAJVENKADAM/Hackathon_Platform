"use strict";

function reviewScores(form, input, requireAll) {
  const failure = (message, fields) =>
    Object.assign(new Error(message), { status: 422, fields });
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw failure("Enter scores for the review criteria.", {
      scores: "Invalid scores.",
    });
  const scores = {};
  const errors = {};
  form.criteria.forEach((criterion) => {
    const raw = input[criterion.id];
    if (raw == null || raw === "") {
      if (requireAll) errors[criterion.id] = "Enter a score.";
      return;
    }
    const score = Number(raw);
    if (!Number.isInteger(score) || score < 0 || score > criterion.maxScore) {
      errors[criterion.id] =
        "Enter a whole number from 0 to " + criterion.maxScore + ".";
      return;
    }
    scores[criterion.id] = score;
  });
  if (Object.keys(errors).length)
    throw failure("Fix the review scores before continuing.", errors);
  return scores;
}

const containsEvaluationResultLanguage = (value) =>
  /\b(?:marks?|score(?:s|d|ing)?|points?|rank(?:s|ed|ing)?|ratings?|win(?:ner(?:s)?|ning)|placements?)\b|\b\d+\s*(?:\/|out of|of)\s*\d+\b|\b(?:first|second|third|\d+(?:st|nd|rd|th))\s+place\b/i.test(
    String(value || ""),
  );

function repoReviewSignals(data, currentTime) {
  const timestamp = currentTime == null ? Date.now() : currentTime;
  const ageDays = (date) => {
    const parsed = Date.parse(date || "");
    return Number.isFinite(parsed)
      ? Math.max(0, Math.floor((timestamp - parsed) / 864e5))
      : null;
  };
  const count = (value) =>
    Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
  const commits = data.commits || [];
  return {
    primaryLanguage: String(data.repo.language || "not reported").slice(0, 40),
    recentCommitCount: Math.min(commits.length, 30),
    activeContributorCount: new Set(
      commits.map((commit) => commit.author).filter(Boolean),
    ).size,
    daysSinceLastPush: ageDays(data.repo.pushedAt),
    repositoryAgeDays: ageDays(data.repo.createdAt),
    stars: count(data.repo.stars),
    forks: count(data.repo.forks),
    openIssues: count(data.repo.openIssues),
    repositorySizeKb: count(data.repo.sizeKb),
  };
}

function normalizeRepoAnalysis(value) {
  const failure = () =>
    Object.assign(new Error("Groq returned an invalid repository summary."), {
      status: 502,
    });
  const cleanText = (item, maxLength) => {
    if (typeof item !== "string") return "";
    const text = item.trim().slice(0, maxLength);
    return containsEvaluationResultLanguage(text) ? "" : text;
  };
  const cleanList = (items) =>
    Array.isArray(items)
      ? items
          .map((item) => cleanText(item, 400))
          .filter(Boolean)
          .slice(0, 4)
      : [];
  const report = {
    summary: cleanText(value && value.summary, 1000),
    strengths: cleanList(value && value.strengths),
    improvements: cleanList(value && value.improvements),
  };
  if (
    !report.summary ||
    report.strengths.length < 2 ||
    report.improvements.length < 2
  )
    throw failure();
  return report;
}

function groqUpstreamFailure(status) {
  const knownFailures = {
    400: {
      status: 502,
      message:
        "Groq rejected the request. Check GROQ_MODEL and request compatibility; server logs include a safe request ID.",
    },
    401: {
      status: 503,
      message:
        "Groq rejected the API key. Verify GROQ_API_KEY is active, then restart the server.",
    },
    403: {
      status: 503,
      message:
        "Groq denied access. Check the API key's project permissions and model access.",
    },
    404: {
      status: 503,
      message:
        "Groq could not find the configured model. Verify GROQ_MODEL against the available Groq model IDs.",
    },
  };
  return (
    knownFailures[status] || {
      status: 502,
      message:
        "Groq request failed with HTTP " +
        status +
        ". Check the server log for safe request diagnostics.",
    }
  );
}

module.exports = {
  containsEvaluationResultLanguage,
  groqUpstreamFailure,
  normalizeRepoAnalysis,
  repoReviewSignals,
  reviewScores,
};
