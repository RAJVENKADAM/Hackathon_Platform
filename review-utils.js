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
    return text;
  };
  const cleanList = (items) =>
    Array.isArray(items)
      ? items
          .map((item) => cleanText(item, 300))
          .filter(Boolean)
          .slice(0, 3)
      : [];
  const cleanSection = (section) => ({
    summary: cleanText(section && section.summary, 700),
    evidence: cleanList(section && section.evidence),
  });
  const report = {
    summary: cleanText(value && value.summary, 1000),
    consistency: cleanSection(value && value.consistency),
    plagiarism: cleanSection(value && value.plagiarism),
    systemDesign: cleanSection(value && value.systemDesign),
  };
  if (
    !report.summary ||
    !report.consistency.summary ||
    !report.plagiarism.summary ||
    !report.systemDesign.summary
  )
    throw failure();
  return report;
}

const sourceExtensions = new Set([
  ".c",
  ".cc",
  ".cpp",
  ".cs",
  ".go",
  ".h",
  ".hpp",
  ".java",
  ".js",
  ".jsx",
  ".kt",
  ".php",
  ".py",
  ".rb",
  ".rs",
  ".scala",
  ".swift",
  ".ts",
  ".tsx",
]);
const ignoredPathParts = new Set([
  ".git",
  "build",
  "coverage",
  "dist",
  "generated",
  "node_modules",
  "out",
  "target",
  "vendor",
]);

function codeFingerprints(tree) {
  if (!Array.isArray(tree)) return [];
  return tree
    .filter((entry) => {
      if (!entry || entry.type !== "blob" || typeof entry.sha !== "string")
        return false;
      const path = String(entry.path || "");
      const parts = path.split("/");
      const extension = path.includes(".")
        ? path.slice(path.lastIndexOf(".")).toLowerCase()
        : "";
      return (
        sourceExtensions.has(extension) &&
        !parts.some((part) => ignoredPathParts.has(part.toLowerCase())) &&
        Number(entry.size) >= 200 &&
        Number(entry.size) <= 200000
      );
    })
    .slice(0, 2000)
    .map((entry) => ({
      sha: entry.sha,
      path: String(entry.path).slice(0, 240),
    }));
}

function repositoryStructureSignals(repository, commits, tree) {
  const entries = Array.isArray(tree) ? tree : [];
  const files = entries.filter((entry) => entry && entry.type === "blob");
  const sourceFiles = files.filter((entry) => {
    const extension = String(entry.path || "").split(".").pop().toLowerCase();
    return sourceExtensions.has("." + extension);
  });
  const extensionCounts = {};
  sourceFiles.forEach((entry) => {
    const extension = "." + String(entry.path).split(".").pop().toLowerCase();
    extensionCounts[extension] = (extensionCounts[extension] || 0) + 1;
  });
  const pathSet = new Set(files.map((entry) => String(entry.path || "").toLowerCase()));
  const markerFiles = [
    "package.json",
    "pyproject.toml",
    "requirements.txt",
    "pom.xml",
    "build.gradle",
    "cargo.toml",
    "go.mod",
    "dockerfile",
    "docker-compose.yml",
    "readme.md",
    "tsconfig.json",
    ".prettierrc",
    ".eslintrc",
    ".github/workflows",
    "terraform",
  ].filter((marker) => [...pathSet].some((file) => file === marker || file.startsWith(marker + "/") || file.endsWith("/" + marker)));
  const architectureSignals = new Set();
  const recognizedDirectories = new Set([
    "api",
    "app",
    "client",
    "components",
    "controllers",
    "db",
    "infra",
    "models",
    "repository",
    "routes",
    "server",
    "services",
    "src",
    "tests",
  ]);
  files.forEach((entry) => {
    String(entry.path || "")
      .toLowerCase()
      .split("/")
      .forEach((part) => {
        if (recognizedDirectories.has(part)) architectureSignals.add(part);
      });
  });
  const safeLanguage = String((repository && repository.language) || "unknown")
    .replace(/[^a-zA-Z0-9+#.-]/g, "")
    .slice(0, 40);
  return {
    primaryLanguage: safeLanguage || "unknown",
    recentCommitCount: Array.isArray(commits) ? Math.min(commits.length, 30) : 0,
    contributorCount: Array.isArray(commits)
      ? new Set(commits.map((commit) => commit.author).filter(Boolean)).size
      : 0,
    sourceFileCount: sourceFiles.length,
    testFileCount: sourceFiles.filter((entry) =>
      /(^|\/)(__tests__|tests?|spec)(\/|\.|$)|\.(test|spec)\./i.test(entry.path),
    ).length,
    sourceExtensions: Object.entries(extensionCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([extension, count]) => ({ extension, count })),
    configurationMarkers: markerFiles.slice(0, 15),
    architectureSignals: [...architectureSignals].sort(),
    treeTruncated: false,
  };
}

function exactCodeMatches(targetFiles, comparisons) {
  const byHash = new Map();
  (Array.isArray(comparisons) ? comparisons : []).forEach((comparison) => {
    (comparison.fingerprints || []).forEach((file) => {
      if (!file || !file.sha) return;
      if (!byHash.has(file.sha)) byHash.set(file.sha, []);
      byHash.get(file.sha).push({
        teamId: comparison.teamId,
        teamName: comparison.teamName,
        path: file.path,
      });
    });
  });
  const matches = new Map();
  (Array.isArray(targetFiles) ? targetFiles : []).forEach((file) => {
    const otherFiles = byHash.get(file.sha) || [];
    otherFiles.forEach((other) => {
      if (!other.teamId) return;
      if (!matches.has(other.teamId)) {
        matches.set(other.teamId, {
          teamId: other.teamId,
          teamName: other.teamName,
          fileCount: 0,
          examples: [],
        });
      }
      const match = matches.get(other.teamId);
      match.fileCount += 1;
      if (match.examples.length < 5)
        match.examples.push({ targetPath: file.path, otherPath: other.path });
    });
  });
  return [...matches.values()]
    .sort((a, b) => b.fileCount - a.fileCount)
    .slice(0, 20);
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
  codeFingerprints,
  exactCodeMatches,
  groqUpstreamFailure,
  normalizeRepoAnalysis,
  repositoryStructureSignals,
  repoReviewSignals,
  reviewScores,
};
