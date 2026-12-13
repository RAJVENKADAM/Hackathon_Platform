"use strict";

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const files = [
  "server.js",
  "production-config.js",
  "seo-config.js",
  "review-utils.js",
  "bidding-utils.js",
  ...collectJavaScript(path.join(root, "assets")),
  ...collectJavaScript(path.join(root, "tools")),
  ...collectJavaScript(path.join(root, "test")),
];

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}

function collectJavaScript(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return collectJavaScript(file);
    return /\.(?:js|mjs|cjs)$/.test(entry.name) ? [file] : [];
  });
}
