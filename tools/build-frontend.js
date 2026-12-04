"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { publicSiteOrigin } = require("../seo-config");

const root = path.resolve(__dirname, "..");
const frontendEntries = [
  "about.html",
  "contact.html",
  "faq.html",
  "index.html",
  "organisers.html",
  "our-team.html",
  "problem-statements.html",
  "timeline.html",
  "admin",
  "assets",
  "participant",
  "register",
];

function buildFrontend(outputDir = path.join(root, "dist")) {
  const output = path.resolve(outputDir);
  const relativeOutput = path.relative(root, output);
  if (
    !relativeOutput ||
    relativeOutput === ".." ||
    relativeOutput.startsWith(".." + path.sep) ||
    path.isAbsolute(relativeOutput)
  ) {
    throw new Error("Frontend output must be a child directory of the project.");
  }

  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  for (const entry of frontendEntries) {
    const source = path.join(root, entry);
    if (!fs.existsSync(source))
      throw new Error("Required frontend entry is missing: " + entry);
    fs.cpSync(source, path.join(output, entry), { recursive: true });
  }
  finalizeSeoUrls(output, publicSiteOrigin(process.env));
  return output;
}

function finalizeSeoUrls(directory, origin) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      finalizeSeoUrls(file, origin);
      continue;
    }
    if (!entry.name.endsWith(".html")) continue;

    let html = fs.readFileSync(file, "utf8");
    if (origin) {
      html = html
        .replace(
          /(<link rel="canonical" href=")(\/[^"]*)(")/,
          (_match, prefix, route, suffix) => prefix + origin + route + suffix,
        )
        .replace(
          /(<meta property="og:url" content=")(\/[^"]*)(")/,
          (_match, prefix, route, suffix) => prefix + origin + route + suffix,
        );
    } else {
      html = html.replace(
        /<meta property="og:url" content="\/[^"]*">\n?/g,
        "",
      );
    }
    fs.writeFileSync(file, html);
  }
}

if (require.main === module) {
  const output = buildFrontend();
  console.info("Frontend packaged at " + path.relative(root, output) + ".");
}

module.exports = buildFrontend;
