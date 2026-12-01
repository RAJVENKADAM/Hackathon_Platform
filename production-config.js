"use strict";

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 200;
const MAX_PAGE_OFFSET = 10000;
const DEFAULT_JSON_LIMIT = "1mb";
const DEFAULT_FILE_SIZE = 5 * 1024 * 1024;
const DEFAULT_FILE_COUNT = 2;
const DEFAULT_API_REQUESTS_PER_MINUTE = 6000;
const DEFAULT_CONCURRENT_UPLOADS = 2;

function parseExactOrigins(value) {
  return Array.from(
    new Set(
      String(value || "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
        .map((origin) => origin.replace(/\/+$/, "")),
    ),
  );
}

function sameOrigin(req, origin) {
  if (!origin) return false;
  const host = req.headers.host;
  if (!host) return false;
  const protocol =
    req.headers["x-forwarded-proto"] ||
    req.protocol ||
    (req.socket && req.socket.encrypted ? "https" : "http");
  return origin === `${String(protocol).split(",")[0].trim()}://${host}`;
}

function allowedOriginMiddleware(env) {
  const exactOrigins = parseExactOrigins(env.CORS_ALLOWED_ORIGINS);
  return (req, res, next) => {
    const origin = String(req.headers.origin || "").replace(/\/+$/, "");
    if (!origin) return next();
    if (!sameOrigin(req, origin) && !exactOrigins.includes(origin)) {
      return res.status(403).json({ message: "Origin is not allowed." });
    }
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Access-Control-Allow-Credentials", "true");
    res.set(
      "Access-Control-Allow-Headers",
      "Accept, Content-Type, X-Requested-With",
    );
    res.set(
      "Access-Control-Allow-Methods",
      "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS",
    );
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  };
}

function securityHeaders(env) {
  return (req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (env.NODE_ENV === "production")
      res.set("Strict-Transport-Security", "max-age=31536000");
    next();
  };
}

function parsePagination(query) {
  const limitRaw = Number(query.limit);
  const offsetRaw = Number(query.offset);
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(Math.floor(limitRaw), MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;
  const offset =
    Number.isFinite(offsetRaw) && offsetRaw >= 0
      ? Math.min(Math.floor(offsetRaw), MAX_PAGE_OFFSET)
      : 0;
  return { limit, offset };
}

function sessionCookiePolicy(env) {
  const nodeEnv = env.NODE_ENV || "development";
  const requested = String(env.SESSION_SAMESITE || "lax").toLowerCase();
  if (!["lax", "strict", "none"].includes(requested)) {
    throw new Error("SESSION_SAMESITE must be lax, strict, or none.");
  }
  if (requested === "none" && nodeEnv !== "production") {
    throw new Error(
      "SESSION_SAMESITE=none is only valid in production with Secure cookies.",
    );
  }
  return {
    secure: nodeEnv === "production",
    sameSite:
      requested === "none" && nodeEnv === "production"
        ? "None"
        : requested === "strict"
          ? "Strict"
          : "Lax",
  };
}

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

module.exports = {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MAX_PAGE_OFFSET,
  DEFAULT_JSON_LIMIT,
  DEFAULT_FILE_SIZE,
  DEFAULT_FILE_COUNT,
  DEFAULT_API_REQUESTS_PER_MINUTE,
  DEFAULT_CONCURRENT_UPLOADS,
  parseExactOrigins,
  sameOrigin,
  allowedOriginMiddleware,
  securityHeaders,
  parsePagination,
  sessionCookiePolicy,
  positiveInteger,
};
