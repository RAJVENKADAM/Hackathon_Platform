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
  "problem-statements.html",
  "timeline.html",
  "manage_portal_kquest",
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
  finalizeApiBaseUrls(output, apiBaseUrl(process.env));
  return output;
}

function apiBaseUrl(env) {
  const value = String(env.KQUEST_API_BASE_URL || "").trim();
  if (!value) return "";

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("KQUEST_API_BASE_URL must be an absolute HTTP(S) URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    (env.NODE_ENV === "production" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("KQUEST_API_BASE_URL must be an absolute HTTP(S) URL.");
  }
  const pathname = url.pathname.replace(/\/+$/, "");
  return url.origin + (pathname || "/api/v1");
}

function finalizeApiBaseUrls(directory, baseUrl) {
  if (!baseUrl) return;
  const content = baseUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      finalizeApiBaseUrls(file, baseUrl);
      continue;
    }
    if (!entry.name.endsWith(".html")) continue;

    const html = fs.readFileSync(file, "utf8");
    if (!/<head(?:\s[^>]*)?>/i.test(html))
      throw new Error("Frontend HTML is missing a <head> element: " + file);
    fs.writeFileSync(
      file,
      html.replace(
        /(<head(?:\s[^>]*)?>)/i,
        `$1\n<meta name="kquest-api-base" content="${content}">`,
      ),
    );
  }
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
      html = html
        .replace(
          /(<meta property="og:image" content=")(\/[^"]*)(")/,
          (_match, prefix, route, suffix) => prefix + origin + route + suffix,
        )
        .replace(
          /(<meta name="twitter:image" content=")(\/[^"]*)(")/,
          (_match, prefix, route, suffix) => prefix + origin + route + suffix,
        )
        .replace(
          /"url": "\/register\/leader\.html"/,
          `"url": "${origin}/register/leader.html"`,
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
