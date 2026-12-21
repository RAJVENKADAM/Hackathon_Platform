"use strict";

const PUBLIC_SITEMAP_PATHS = [
  "/",
  "/about.html",
  "/faq.html",
  "/contact.html",
  "/register/",
];

function publicSiteOrigin(env = process.env) {
  const raw = String(
    env.PUBLIC_SITE_URL || env.RENDER_EXTERNAL_URL || "",
  ).trim();
  if (!raw) return "";

  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(
      "PUBLIC_SITE_URL must be an absolute HTTPS origin without a path.",
    );
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    (env.NODE_ENV === "production" && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "PUBLIC_SITE_URL must be an absolute HTTPS origin without a path.",
    );
  }
  return url.origin;
}

function renderSitemap(origin) {
  const urls = PUBLIC_SITEMAP_PATHS.map(
    (route) => {
      const priority =
        route === "/"
          ? "1.0"
          : route === "/about.html"
            ? "0.8"
            : "0.7";
      return [
        "  <url>",
        `    <loc>${origin}${route}</loc>`,
        "    <lastmod>2026-12-21</lastmod>",
        "    <changefreq>weekly</changefreq>",
        `    <priority>${priority}</priority>`,
        "  </url>",
      ].join("\n");
    },
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

module.exports = { PUBLIC_SITEMAP_PATHS, publicSiteOrigin, renderSitemap };
