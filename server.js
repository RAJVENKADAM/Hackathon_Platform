"use strict";

require("dotenv").config();
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { promisify } = require("node:util");
const express = require("express");
const compression = require("compression");
const mongoose = require("mongoose");
const multer = require("multer");
const { rateLimit } = require("express-rate-limit");
const {
  allowedOriginMiddleware,
  parsePagination,
  sessionCookiePolicy,
  positiveInteger,
  DEFAULT_JSON_LIMIT,
  DEFAULT_FILE_SIZE,
  DEFAULT_FILE_COUNT,
  DEFAULT_API_REQUESTS_PER_MINUTE,
  DEFAULT_CONCURRENT_UPLOADS,
  securityHeaders,
  assertProductionConfig,
  publicSiteOrigin,
} = require("./production-config");
const { renderSitemap } = require("./seo-config");
const {
  codeFingerprints,
  exactCodeMatches,
  groqUpstreamFailure,
  normalizeRepoAnalysis,
  repositoryStructureSignals,
  reviewScores,
} = require("./review-utils");
const {
  OPERATORS,
  ROUND_SETS,
  newRound,
  chooseStartingNumber,
  applyMove,
  sumBiddingScores,
  roundAvailability,
  expireRound,
  shuffled,
  sortRankingRows,
  pendingSelectionQueue,
} = require("./bidding-utils");

const app = express();
const api = express.Router();
const scrypt = promisify(crypto.scrypt);
const REGISTRATION_FEE = 350;
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store, private");
  next();
});
const frontendRoot = path.resolve(
  __dirname,
  process.env.NODE_ENV === "production" ? "dist" : ".",
);
app.disable("x-powered-by");
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.use(securityHeaders(process.env));
app.use(allowedOriginMiddleware(process.env));
const port = Number(process.env.PORT) || 8321;
const shutdownTimeoutMs = positiveInteger(
  process.env.SHUTDOWN_TIMEOUT_MS,
  10000,
);
const githubTimeoutMs = positiveInteger(
  process.env.GITHUB_REQUEST_TIMEOUT_MS,
  10000,
);
sessionCookiePolicy(process.env);
const mongoUri =
  process.env.MONGO_URI || "mongodb://127.0.0.1:27017/knowledge_quest";
const concurrentUploadLimit = Math.min(
  positiveInteger(
    process.env.UPLOAD_CONCURRENCY_LIMIT,
    DEFAULT_CONCURRENT_UPLOADS,
  ),
  32,
);
let activeUploads = 0;
function createApiRateLimiter(env = process.env) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: Math.min(
      positiveInteger(
        env.API_REQUESTS_PER_MINUTE,
        DEFAULT_API_REQUESTS_PER_MINUTE,
      ),
      10000,
    ),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many API requests. Please retry shortly." },
  });
}
function createAuthRateLimiter(env = process.env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Math.min(positiveInteger(env.AUTH_LOGIN_ATTEMPTS, 30), 300),
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { message: "Too many sign-in attempts. Please retry later." },
  });
}
function createRegistrationRateLimiter(env = process.env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Math.min(positiveInteger(env.AUTH_REGISTER_ATTEMPTS, 20), 200),
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: "Too many registration requests. Please retry later." },
  });
}
api.use(createApiRateLimiter());
const authRateLimiter = createAuthRateLimiter();
const registrationRateLimiter = createRegistrationRateLimiter();
function limitConcurrentUploads(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  if (activeUploads >= concurrentUploadLimit) {
    res.set("Retry-After", "2");
    return res
      .status(503)
      .json({ message: "Upload capacity is busy. Please retry shortly." });
  }
  activeUploads += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeUploads -= 1;
  };
  res.once("finish", release);
  res.once("close", release);
  next();
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const now = () => new Date();
const randomId = (prefix) =>
  prefix + "_" + crypto.randomBytes(8).toString("hex");
const digest = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");
const fail = (status, message, fields) =>
  Object.assign(new Error(message), { status, fields });
const sameSecret = (candidate, actual) => {
  const a = Buffer.from(String(candidate || ""));
  const b = Buffer.from(String(actual || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const configSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, required: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { versionKey: false },
);
const domainSchema = new mongoose.Schema(
  {
    _id: String,
    name: String,
    slug: String,
    description: String,
    color: String,
    icon: String,
    order: Number,
    openInnovation: Boolean,
    maxTeams: { type: Number, min: 1, default: null },
    reservedTeams: { type: Number, min: 0, default: 0 },
    reservationsInitialized: { type: Boolean, default: false },
  },
  { versionKey: false },
);
const catalogSchema = new mongoose.Schema(
  { _id: String, name: String, priority: Number },
  { versionKey: false },
);
const memberSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: String,
    college: String,
    department: String,
    year: String,
    section: String,
    role: { type: String, enum: ["leader", "member"], required: true },
  },
  { _id: false },
);
const mentorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
  },
  { _id: false },
);
const teamSchema = new mongoose.Schema(
  {
    id: { type: String, unique: true, required: true },
    ref: { type: String, unique: true, required: true },
    teamId: { type: String, unique: true, sparse: true },
    name: { type: String, required: true, trim: true },
    nameCanonical: { type: String, required: true },
    size: { type: Number, required: true },
    registrationOption: { type: String, enum: ["with_food", "without_food"] },
    domainId: { type: String, required: true },
    mentor: { type: mentorSchema, default: null },
    repoUrl: { type: String, default: "" },
    problemId: { type: String, default: "" },
    customProblem: { type: mongoose.Schema.Types.Mixed, default: null },
    problemAssignment: { type: mongoose.Schema.Types.Mixed, default: null },
    submission: { type: mongoose.Schema.Types.Mixed, default: null },
    members: { type: [memberSchema], required: true },
    payment: { type: mongoose.Schema.Types.Mixed, default: null },
    paymentReferenceCanonical: { type: String, select: false },
    statusTokenHash: { type: String, select: false },
    paymentStatus: {
      type: String,
      enum: ["pending", "verified", "rejected", "not_required"],
      required: true,
    },
    approvalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected", "correction"],
      default: "pending",
    },
    rejectionReason: { type: String, default: "" },
    createdAt: { type: Date, default: now },
  },
  { timestamps: false },
);
teamSchema.index({ "members.email": 1 }, { unique: true });
teamSchema.index({ nameCanonical: 1 }, { unique: true, sparse: true });
teamSchema.index(
  { paymentReferenceCanonical: 1 },
  { unique: true, sparse: true },
);

const reviewCriterionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    label: { type: String, required: true, trim: true },
    maxScore: { type: Number, required: true, min: 1, max: 100 },
  },
  { _id: false },
);
const reviewFormSchema = new mongoose.Schema(
  {
    id: { type: String, unique: true, required: true },
    title: { type: String, required: true, trim: true },
    criteria: { type: [reviewCriterionSchema], required: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, default: now },
    updatedAt: { type: Date, default: now },
  },
  { versionKey: false },
);
const teamReviewSchema = new mongoose.Schema(
  {
    id: { type: String, unique: true, required: true },
    formId: { type: String, required: true },
    formTitle: { type: String, required: true },
    teamId: { type: String, required: true },
    scores: { type: mongoose.Schema.Types.Mixed, default: {} },
    reviewerNotes: { type: String, default: "" },
    updatedBy: { type: String, required: true },
    createdAt: { type: Date, default: now },
    updatedAt: { type: Date, default: now },
  },
  { versionKey: false },
);
teamReviewSchema.index({ formId: 1, teamId: 1 }, { unique: true });
const repositoryAnalysisSchema = new mongoose.Schema(
  {
    teamId: { type: String, unique: true, required: true },
    repoUrl: { type: String, required: true },
    report: { type: mongoose.Schema.Types.Mixed, required: true },
    fingerprints: { type: [mongoose.Schema.Types.Mixed], default: [] },
    updatedAt: { type: Date, default: now },
  },
  { versionKey: false },
);

const executiveSchema = new mongoose.Schema(
  {
    id: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    email: {
      type: String,
      unique: true,
      required: true,
      lowercase: true,
      trim: true,
    },
    statusTokenHash: { type: String, select: false },
    clubId: String,
    clubIds: { type: [String], default: undefined },
    clubAssignments: [
      {
        clubId: { type: String, required: true },
        designationId: { type: String, required: true },
      },
    ],
    designationId: String,
    year: String,
    section: String,
    linkedinUrl: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    visible: { type: Boolean, default: true },
    isMentor: { type: Boolean, default: false },
    rowId: String,
    order: { type: Number, default: 1 },
    createdAt: { type: Date, default: now },
  },
  { versionKey: false },
);
executiveSchema.index({ rowId: 1, order: 1, createdAt: 1 });
const executiveClubIds = (executive) => {
  const ids =
    Array.isArray(executive.clubIds) && executive.clubIds.length
      ? executive.clubIds
      : [executive.clubId];
  return [...new Set(ids.filter(Boolean).map(String))];
};
const executiveClubAssignments = (executive) => {
  const assignments = Array.isArray(executive.clubAssignments)
    ? executive.clubAssignments
    : [];
  if (assignments.length)
    return assignments.map((assignment) => ({
      clubId: String(assignment.clubId),
      designationId: String(
        assignment.designationId || executive.designationId || "",
      ),
    }));
  return executiveClubIds(executive).map((clubId) => ({
    clubId,
    designationId: String(executive.designationId || ""),
  }));
};
function validateExecutiveYear(value) {
  const year = String(value || "").trim();
  if (!year || year.length > 80)
    throw fail(422, "Enter a valid academic year or education.", {
      year: "Enter up to 80 characters.",
    });
  return year;
}
const otpSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: { type: String, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    sentAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
otpSchema.index({ email: 1, purpose: 1 }, { unique: true });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const verificationSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, unique: true, required: true },
    email: { type: String, required: true, lowercase: true },
    purpose: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
verificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const sessionSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, unique: true, required: true },
    role: {
      type: String,
      enum: ["admin", "participant", "executive"],
      required: true,
    },
    email: { type: String, required: true, lowercase: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const accountSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      unique: true,
      required: true,
      lowercase: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ["participant", "member", "executive"],
      required: true,
    },
    ownerId: { type: String, required: true },
    passwordSalt: String,
    passwordHash: String,
    loginFailures: { type: Number, default: 0 },
    lockedUntil: Date,
    createdAt: { type: Date, default: now },
  },
  { versionKey: false },
);
const siteVisitorSchema = new mongoose.Schema(
  {
    visitorKey: { type: String, unique: true, required: true },
    firstVisitAt: { type: Date, default: now, required: true },
  },
  { versionKey: false },
);

const Config = mongoose.model("Config", configSchema);
const Domain = mongoose.model("Domain", domainSchema);
const Club = mongoose.model("Club", catalogSchema);
const Designation = mongoose.model("Designation", catalogSchema);
const Team = mongoose.model("Team", teamSchema);

function canonicalPaymentReference(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

async function backfillPaymentReferenceCanonical() {
  const cursor = Team.collection.find(
    {
      "payment.reference": { $exists: true, $nin: [null, ""] },
    },
    {
      projection: {
        _id: 1,
        "payment.reference": 1,
        paymentReferenceCanonical: 1,
      },
    },
  );
  const seen = new Map();
  const updates = [];
  for await (const document of cursor) {
    const reference = canonicalPaymentReference(
      document.payment && document.payment.reference,
    );
    if (!reference) continue;
    if (seen.has(reference)) {
      throw new Error(
        "Cannot enforce unique payment references: duplicate transaction references exist in saved registrations. Resolve those records before restarting.",
      );
    }
    seen.set(reference, document._id);
    if (document.paymentReferenceCanonical !== reference) {
      updates.push({
        updateOne: {
          filter: { _id: document._id },
          update: { $set: { paymentReferenceCanonical: reference } },
        },
      });
    }
  }
  if (updates.length) await Team.collection.bulkWrite(updates);
}
const ReviewForm = mongoose.model("ReviewForm", reviewFormSchema);
const TeamReview = mongoose.model("TeamReview", teamReviewSchema);
const RepositoryAnalysis = mongoose.model(
  "RepositoryAnalysis",
  repositoryAnalysisSchema,
);
const Executive = mongoose.model("Executive", executiveSchema);
const Otp = mongoose.model("Otp", otpSchema);
const Verification = mongoose.model("Verification", verificationSchema);
const Session = mongoose.model("Session", sessionSchema);
const Account = mongoose.model("Account", accountSchema);
const SiteVisitor = mongoose.model("SiteVisitor", siteVisitorSchema);
const auditEntrySchema = new mongoose.Schema(
  {
    actor: { type: String, required: true },
    action: {
      type: String,
      enum: ["Created", "Updated", "Deleted"],
      required: true,
    },
    target: { type: String, required: true },
    detail: { type: String, required: true },
    at: { type: Date, default: now, required: true },
  },
  { versionKey: false },
);
auditEntrySchema.index({ at: -1 });
const AuditEntry = mongoose.model("AuditEntry", auditEntrySchema);
const resourceSchema = new mongoose.Schema(
  {
    bucket: { type: String, required: true },
    id: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { versionKey: false, timestamps: true },
);
resourceSchema.index({ bucket: 1, id: 1 }, { unique: true });
const Resource = mongoose.model("Resource", resourceSchema);
const biddingControlSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "main" },
    status: { type: String, enum: ["idle", "active"], default: "idle" },
    startedAt: { type: Date, default: null },
    startedBy: { type: String, default: "" },
    statementsReleasedAt: { type: Date, default: null },
    statementsReleasedBy: { type: String, default: "" },
    rankings: { type: mongoose.Schema.Types.Mixed, default: {} },
    allocationVersion: { type: Number, default: 0 },
    sessionGeneration: { type: Number, default: 0 },
  },
  { versionKey: false },
);
const biddingRoundSchema = new mongoose.Schema(
  {
    setIndex: { type: Number, required: true },
    numbers: { type: [Number], required: true },
    usedIndices: { type: [Number], default: [] },
    startIndex: { type: Number, default: null },
    currentResult: { type: Number, default: null },
    operations: { type: [mongoose.Schema.Types.Mixed], default: [] },
    operatorCounts: {
      add: { type: Number, default: 0 },
      subtract: { type: Number, default: 0 },
      multiply: { type: Number, default: 0 },
      divide: { type: Number, default: 0 },
    },
    startedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    finishReason: { type: String, default: "" },
    score: { type: Number, default: null },
  },
  { _id: false },
);
const biddingSessionSchema = new mongoose.Schema(
  {
    teamId: { type: String, unique: true, required: true },
    domainId: { type: String, required: true },
    sessionGeneration: { type: Number, default: 0 },
    roundOrder: { type: [Number], required: true },
    rounds: { type: [biddingRoundSchema], required: true },
    currentRound: { type: Number, default: 0 },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    finalScore: { type: Number, default: null },
    finalScoreAt: { type: Date, default: null },
    allocationStatus: {
      type: String,
      enum: ["pending", "assigned", "handled"],
      default: "pending",
    },
    assignmentProblemId: { type: String, default: "" },
    assignedAt: { type: Date, default: null },
    handledAt: { type: Date, default: null },
    version: { type: Number, default: 0 },
  },
  { versionKey: false },
);
const biddingAuditSchema = new mongoose.Schema(
  {
    actor: { type: String, required: true },
    action: { type: String, required: true },
    teamId: { type: String, default: "" },
    domainId: { type: String, default: "" },
    problemId: { type: String, default: "" },
    detail: { type: mongoose.Schema.Types.Mixed, default: {} },
    at: { type: Date, default: now, required: true },
  },
  { versionKey: false },
);
biddingAuditSchema.index({ at: -1 });
biddingAuditSchema.index({ domainId: 1, at: -1 });
const BiddingControl = mongoose.model("BiddingControl", biddingControlSchema);
const BiddingSession = mongoose.model("BiddingSession", biddingSessionSchema);
const BiddingAudit = mongoose.model("BiddingAudit", biddingAuditSchema);

async function removeRetiredFeatureData() {
  const migrationKey = "retired-features-removed-v1";
  if (await Config.exists({ key: migrationKey })) return;

  const executiveEmails = await Executive.distinct("email");
  await Team.collection.updateMany(
    { $or: [{ mentorExecId: { $exists: true } }, { mentor: { $exists: true } }] },
    { $unset: { mentorExecId: "", mentor: "" } },
  );
  await Promise.all([
    Executive.deleteMany({}),
    Account.deleteMany({ role: "executive" }),
    Session.deleteMany({ role: "executive" }),
    Otp.deleteMany({ email: { $in: executiveEmails } }),
    Verification.deleteMany({ email: { $in: executiveEmails } }),
    AuditEntry.deleteMany({}),
    ReviewForm.deleteMany({}),
    TeamReview.deleteMany({}),
    RepositoryAnalysis.deleteMany({}),
    Club.deleteMany({}),
    Designation.deleteMany({}),
    Resource.deleteMany({
      bucket: {
        $in: ["organisers", "faculty", "committees", "executive-rows"],
      },
    }),
  ]);

  for (const model of [
    Executive,
    AuditEntry,
    ReviewForm,
    TeamReview,
    RepositoryAnalysis,
    Club,
    Designation,
  ]) {
    try {
      await model.collection.drop();
    } catch (error) {
      if (error.code !== 26 && error.codeName !== "NamespaceNotFound")
        throw error;
    }
  }
  await Config.updateOne(
    { key: migrationKey },
    { $setOnInsert: { value: true } },
    { upsert: true },
  );
}

function asyncRoute(handler) {
  return (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);
}
function required(body, fields) {
  const missing = {};
  fields.forEach((field) => {
    if (body[field] == null || String(body[field]).trim() === "")
      missing[field] = "Required";
  });
  if (Object.keys(missing).length)
    throw fail(422, "Please complete the required fields.", missing);
}
function validateEmail(email) {
  if (!emailPattern.test(String(email || "")))
    throw fail(422, "Enter a valid email address.", {
      email: "Enter a valid email address.",
    });
}
function validateMentor(value) {
  const mentor = value && typeof value === "object" ? value : {};
  const name = String(mentor.name || "").trim();
  const phone = String(mentor.phone || "").trim();
  const email = String(mentor.email || "").trim().toLowerCase();
  const fields = {};
  if (!name || name.length > 120) fields.name = "Enter the mentor's name.";
  if (
    !/^\+?[0-9][0-9\s().-]{5,19}$/.test(phone) ||
    phone.replace(/\D/g, "").length < 7 ||
    phone.replace(/\D/g, "").length > 15
  )
    fields.phone = "Enter a valid mentor contact number.";
  if (!emailPattern.test(email))
    fields.email = "Enter a valid mentor email address.";
  if (Object.keys(fields).length)
    throw fail(422, "Enter complete mentor details before approval.", fields);
  return { name, phone, email };
}
async function findExistingPlatformEmail(emails) {
  const normalizedEmails = [
    ...new Set(
      emails
        .map((email) => String(email || "").trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  if (!normalizedEmails.length) return "";
  const configuredAdminEmail = String(process.env.ADMIN_EMAIL || "")
    .trim()
    .toLowerCase();
  if (configuredAdminEmail && normalizedEmails.includes(configuredAdminEmail))
    return configuredAdminEmail;

  const [account, team, executive] = await Promise.all([
    Account.findOne({ email: { $in: normalizedEmails } }, { email: 1 }).lean(),
    Team.findOne(
      { "members.email": { $in: normalizedEmails } },
      { "members.email": 1 },
    ).lean(),
    Executive.findOne(
      { email: { $in: normalizedEmails } },
      { email: 1 },
    ).lean(),
  ]);
  const existingEmails = new Set(
    [
      account && account.email,
      executive && executive.email,
      ...((team && team.members) || []).map((member) => member.email),
    ]
      .filter(Boolean)
      .map((email) => String(email).trim().toLowerCase()),
  );
  return normalizedEmails.find((email) => existingEmails.has(email)) || "";
}
function normalizeLinkedinUrl(value) {
  const input = String(value || "").trim();
  if (!input) return "";
  let url;
  try {
    url = new URL(input);
  } catch {
    url = null;
  }
  if (
    !url ||
    url.protocol !== "https:" ||
    !["linkedin.com", "www.linkedin.com"].includes(url.hostname.toLowerCase()) ||
    !/^\/in\/[A-Za-z0-9_%.-]+\/?$/i.test(url.pathname)
  )
    throw fail(422, "Enter a valid LinkedIn profile URL.", {
      linkedinUrl: "Use a LinkedIn profile URL such as https://www.linkedin.com/in/your-name.",
    });
  return "https://www.linkedin.com" + url.pathname.replace(/\/$/, "");
}
function reviewFormData(body, current) {
  const title = String(body.title || "").trim();
  if (!title || title.length > 120)
    throw fail(422, "Enter a review form title up to 120 characters.", {
      title: "A title is required (maximum 120 characters).",
    });
  if (!Array.isArray(body.criteria) || body.criteria.length < 3)
    throw fail(422, "Add at least three review criteria.", {
      criteria: "Add at least three criteria.",
    });
  if (body.criteria.length > 12)
    throw fail(422, "A review form can contain at most 12 criteria.", {
      criteria: "Use 12 criteria or fewer.",
    });
  const knownIds = new Set((current && current.criteria || []).map((item) => item.id));
  const criterionIds = new Set();
  const labels = new Set();
  const criteria = body.criteria.map((item, index) => {
    const label = String((item && item.label) || "").trim();
    const maxScore = Number(item && item.maxScore);
    const normalized = label.toLowerCase();
    if (!label || label.length > 100)
      throw fail(422, "Every criterion needs a name up to 100 characters.", {
        criteria: "Criterion " + (index + 1) + " needs a valid name.",
      });
    if (labels.has(normalized))
      throw fail(422, "Review criterion names must be unique.", {
        criteria: "Remove duplicate criterion names.",
      });
    labels.add(normalized);
    if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 100)
      throw fail(422, "Each criterion must have a maximum from 1 to 100.", {
        criteria: "Criterion " + (index + 1) + " needs a maximum from 1 to 100.",
      });
    const requestedId = String((item && item.id) || "");
    const id = knownIds.has(requestedId) ? requestedId : randomId("criterion");
    if (criterionIds.has(id))
      throw fail(422, "Review criterion IDs must be unique.", {
        criteria: "Remove duplicate criteria.",
      });
    criterionIds.add(id);
    return {
      id,
      label,
      maxScore,
    };
  });
  return { title, criteria };
}
function parsePayload(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  try {
    const body = JSON.parse(req.body.payload || "{}");
    (req.files || []).forEach((file) => {
      const field = file.fieldname
        .replace(/\[\d+\]/g, "")
        .split(".")
        .pop();
      body[field] = {
        name: file.originalname,
        size: file.size,
        type: file.mimetype,
        dataUrl:
          "data:" + file.mimetype + ";base64," + file.buffer.toString("base64"),
      };
    });
    req.body = body;
    next();
  } catch (error) {
    next(fail(400, "Invalid multipart request payload."));
  }
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DEFAULT_FILE_SIZE, files: DEFAULT_FILE_COUNT },
});
api.use(express.json({ limit: DEFAULT_JSON_LIMIT }));
api.use(limitConcurrentUploads);
api.use(upload.any());
api.use(parsePayload);
api.use((req, res, next) => {
  const path = req.path;
  const collection = path.split("/")[2];
  const retiredCollections = new Set([
    "clubs",
    "committees",
    "designations",
    "executive-rows",
    "executives",
    "faculty",
    "organisers",
  ]);
  const retired =
    path === "/admin/audit" ||
    path.startsWith("/admin/editions") ||
    path.startsWith("/admin/review-forms") ||
    path.startsWith("/admin/reviews") ||
    path.startsWith("/admin/review-sheets") ||
    path.startsWith("/admin/executives") ||
    path.startsWith("/admin/executive-rows") ||
    path.startsWith("/admin/committees") ||
    path.startsWith("/admin/mentors") ||
    path.endsWith("/mentor") && path.startsWith("/admin/teams/") ||
    path === "/register/executive" ||
    path.startsWith("/executive/") ||
    path === "/public/team" ||
    path === "/auth/login" && req.body.role === "executive" ||
    path === "/auth/session" && req.query.role === "executive" ||
    path === "/notifications" && req.query.scope === "executive" ||
    path.startsWith("/admin/") && retiredCollections.has(collection);
  if (retired) return res.status(404).json({ message: "Not found." });
  next();
});

async function siteConfig() {
  const doc = await Config.findOne({ key: "site" }).lean();
  return doc && doc.value;
}
async function siteValue() {
  const doc = await Config.findOne({ key: "site" }).lean();
  return (doc && doc.value) || {};
}
async function resourceRows(collection) {
  const rows = await Resource.find({ bucket: collection })
    .sort({ "data.order": 1, createdAt: 1 })
    .lean();
  return rows.map((row) => Object.assign({ id: row.id }, row.data));
}
const EXECUTIVE_ROW_SEED_KEY = "executive-rows-initialized";
const DEFAULT_EXECUTIVE_ROWS = [
  { id: "row_hod_faculty", name: "HOD & Faculty", order: 1 },
  { id: "row_techtastic", name: "TechTastic", order: 2 },
  { id: "row_ieee", name: "IEEE", order: 3 },
];
async function initializeExecutiveRows() {
  const marker = await Config.findOneAndUpdate(
    { key: EXECUTIVE_ROW_SEED_KEY },
    { $setOnInsert: { value: false } },
    { new: true, upsert: true },
  ).lean();
  if (!marker.value) {
    const count = await Resource.countDocuments({
      bucket: "executive-rows",
    });
    if (!count) {
      await Resource.insertMany(
        DEFAULT_EXECUTIVE_ROWS.map((row) => ({
          bucket: "executive-rows",
          id: row.id,
          data: { name: row.name, order: row.order },
        })),
      );
      httpServer.headersTimeout = positiveInteger(
        process.env.HEADERS_TIMEOUT_MS,
        10000,
      );
      httpServer.requestTimeout = positiveInteger(
        process.env.REQUEST_TIMEOUT_MS,
        120000,
      );
      httpServer.keepAliveTimeout = positiveInteger(
        process.env.KEEP_ALIVE_TIMEOUT_MS,
        5000,
      );
      httpServer.maxHeadersCount = 100;
    }
    await Config.updateOne(
      { key: EXECUTIVE_ROW_SEED_KEY },
      { $set: { value: true } },
    );
  }

  const [displayRows, clubs, executives] = await Promise.all([
    Resource.find({ bucket: "executive-rows" })
      .sort({ "data.order": 1, createdAt: 1 })
      .lean(),
    Club.find().lean(),
    Executive.find().sort({ createdAt: 1, order: 1 }).lean(),
  ]);
  if (!displayRows.length) return;

  const rowsById = new Map(displayRows.map((row) => [row.id, row]));
  const clubsById = new Map(clubs.map((club) => [club._id, club.name]));
  const positions = new Map();
  executives.forEach((executive) => {
    if (rowsById.has(executive.rowId)) {
      positions.set(
        executive.rowId,
        Math.max(positions.get(executive.rowId) || 0, executive.order || 0),
      );
    }
  });
  const updates = [];
  executives.forEach((executive) => {
    if (rowsById.has(executive.rowId)) return;
    const club = String(clubsById.get(executive.clubId) || "").toLowerCase();
    const matchingRow = displayRows.find((row) => {
      const name = String(row.data.name || "").toLowerCase();
      return (
        (club.includes("techtastic") && name.includes("techtastic")) ||
        (club.includes("ieee") && name.includes("ieee"))
      );
    });
    const row = matchingRow || displayRows[0];
    const order = (positions.get(row.id) || 0) + 1;
    positions.set(row.id, order);
    updates.push({
      updateOne: {
        filter: { id: executive.id },
        update: { $set: { rowId: row.id, order } },
      },
    });
  });
  if (updates.length) await Executive.bulkWrite(updates);
}
function executiveRowData(body) {
  const name = String(body.name || "").trim();
  const order = Number(body.order);
  if (!name || name.length > 80)
    throw fail(422, "Enter a display row name up to 80 characters.");
  if (!Number.isInteger(order) || order < 1)
    throw fail(422, "Display row order must be a positive whole number.");
  return { name, order };
}
async function problemStatementData(body, existing) {
  const data = Object.assign({}, (existing && existing.data) || {}, body);
  const title = String(data.title || "").trim();
  const domainId = String(data.domainId || "").trim();
  const description = String(data.description || "").trim();
  const status = String(data.status || "draft");
  const capacity = Number(data.capacity);
  if (!title || title.length > 180)
    throw fail(422, "Enter a Problem Statement title up to 180 characters.");
  if (!description || description.length > 10000)
    throw fail(422, "Enter a description up to 10,000 characters.");
  if (!(await Domain.exists({ _id: domainId })))
    throw fail(422, "Select a valid domain.");
  if (!["draft", "published"].includes(status))
    throw fail(422, "Choose a valid Problem Statement status.");
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 10000)
    throw fail(422, "Enter a whole-number capacity from 1 to 10,000.");
  const control = await biddingControl();
  const currentCapacity = existing && Number(existing.data.capacity);
  const claimed = existing
    ? await Team.countDocuments({ problemId: existing.id, approvalStatus: "approved" })
    : 0;
  if (existing && claimed && domainId !== existing.data.domainId)
    throw fail(409, "A Problem Statement with assigned teams cannot change domains.");
  if (existing && claimed && status !== "published")
    throw fail(409, "A Problem Statement with assigned teams cannot be unpublished.");
  const capacityUsed = existing && Number.isInteger(existing.data.remainingCapacity)
    ? Math.max(
        claimed,
        currentCapacity - existing.data.remainingCapacity,
      )
    : claimed;
  if (control.statementsReleasedAt && existing && capacity !== currentCapacity)
    throw fail(409, "Capacity cannot be changed after Problem Statements are released.");
  if (capacity < capacityUsed)
    throw fail(409, "Capacity cannot be lower than the number of teams already assigned.");
  const attachments = Array.isArray(data.attachments)
    ? data.attachments
        .slice(0, 20)
        .map((attachment) => ({
          label: String((attachment && attachment.label) || "").trim().slice(0, 120),
          url: String((attachment && attachment.url) || "").trim().slice(0, 2000),
        }))
    : [];
  return {
    title,
    domainId,
    description,
    outcome: String(data.outcome || "").trim().slice(0, 5000),
    constraints: String(data.constraints || "").trim().slice(0, 5000),
    status,
    releaseAt: data.releaseAt || null,
    attachments,
    capacity,
    remainingCapacity: capacity - capacityUsed,
  };
}
const resourceCollections = new Set([
  "problems",
  "timeline",
  "faqs",
  "sponsors",
]);
const catalogCollections = new Set();
function mapDomain(row) {
  const data = Object.assign({}, row);
  delete data.reservationsInitialized;
  const reservedTeams = Math.max(0, Number(data.reservedTeams) || 0);
  const maxTeams =
    Number.isInteger(data.maxTeams) && data.maxTeams > 0
      ? data.maxTeams
      : null;
  return Object.assign({ id: row._id }, data, {
    maxTeams,
    reservedTeams,
    availableTeams:
      maxTeams === null ? null : Math.max(0, maxTeams - reservedTeams),
    isFull: maxTeams !== null && reservedTeams >= maxTeams,
  });
}
function domainData(body) {
  const data = {};
  for (const key of [
    "name",
    "slug",
    "description",
    "color",
    "icon",
    "order",
    "openInnovation",
  ]) {
    if (Object.prototype.hasOwnProperty.call(body, key)) data[key] = body[key];
  }
  if (Object.prototype.hasOwnProperty.call(body, "maxTeams")) {
    const value = body.maxTeams;
    if (value == null || value === "") data.maxTeams = null;
    else {
      const maxTeams = Number(value);
      if (!Number.isSafeInteger(maxTeams) || maxTeams < 1)
        throw fail(422, "Maximum teams must be a positive whole number.", {
          maxTeams: "Enter a positive whole number or leave the limit blank.",
        });
      data.maxTeams = maxTeams;
    }
  }
  return data;
}
async function ensureDomainReservationsInitialized(domain) {
  if (!domain || domain.reservationsInitialized === true) return domain;
  // Backfill once. The guarded update prevents concurrent initializers from
  // overwriting reservations.
  const reservedTeams = await Team.countDocuments({
    domainId: domain._id,
    approvalStatus: { $ne: "rejected" },
  });
  const initialized = await Domain.findOneAndUpdate(
    { _id: domain._id, reservationsInitialized: { $ne: true } },
    { $set: { reservedTeams, reservationsInitialized: true } },
    { new: true },
  ).lean();
  return initialized || Domain.findById(domain._id).lean();
}
async function reserveDomainTeam(domainId) {
  const domain = await ensureDomainReservationsInitialized(
    await Domain.findById(domainId).lean(),
  );
  if (!domain) throw fail(422, "Select a valid domain.", { domainId: "Select a valid domain" });
  // Check and increment atomically so concurrent submissions cannot claim the
  // same final spot.
  const reserved = await Domain.findOneAndUpdate(
    {
      _id: domainId,
      reservationsInitialized: true,
      $expr: {
        $or: [
          { $eq: [{ $ifNull: ["$maxTeams", null] }, null] },
          { $lt: ["$reservedTeams", "$maxTeams"] },
        ],
      },
    },
    { $inc: { reservedTeams: 1 } },
    { new: true },
  ).lean();
  if (reserved) return reserved;
  const current = await Domain.findById(domainId).lean();
  if (!current) throw fail(422, "Select a valid domain.", { domainId: "Select a valid domain" });
  throw fail(409, "This domain has reached its team capacity. Choose another domain.", {
    domainId: "This domain is full. Choose another domain.",
  });
}
async function releaseDomainTeam(domainId) {
  await Domain.updateOne(
    {
      _id: domainId,
      reservationsInitialized: true,
      reservedTeams: { $gt: 0 },
    },
    { $inc: { reservedTeams: -1 } },
  );
}
async function useVerification(token, email, purpose) {
  const doc = await Verification.findOneAndDelete({
    tokenHash: digest(String(token || "")),
    email: String(email).toLowerCase(),
    purpose,
    expiresAt: { $gt: now() },
  });
  if (!doc)
    throw fail(
      403,
      "Email verification expired or missing. Verify your email again.",
    );
}
async function createOtp(email, purpose) {
  if (process.env.NODE_ENV === "production") {
    throw fail(
      503,
      "Email delivery is not configured. Configure an OTP mail provider before production use.",
    );
  }
  const previous = await Otp.findOne({ email, purpose }).lean();
  const wait = previous
    ? 30 - Math.floor((Date.now() - previous.sentAt.getTime()) / 1000)
    : 0;
  if (wait > 0)
    throw fail(429, "Please wait before requesting another code.", {
      resendAfter: wait,
    });
  const code = String(crypto.randomInt(100000, 1000000));
  const sentAt = now();
  await Otp.findOneAndUpdate(
    { email, purpose },
    {
      codeHash: digest(code),
      attempts: 0,
      sentAt,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  console.info("[local OTP]", email, code);
  return { sent: true, resendAfter: 30, devOtp: code };
}
async function issueSession(email, role) {
  const token = crypto.randomBytes(32).toString("base64url");
  await Session.create({
    tokenHash: digest(token),
    role,
    email,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  return token;
}
function sessionCookieName(role) {
  return role === "admin" ? "kquest_admin" : "kquest_participant";
}
function setSessionCookie(res, token, role) {
  const policy = sessionCookiePolicy(process.env);
  const flags = [
    "Path=/api/v1",
    "HttpOnly",
    `SameSite=${policy.sameSite}`,
  ];
  if (role !== "admin") flags.push("Max-Age=2592000");
  if (policy.secure) flags.push("Secure");
  res.append(
    "Set-Cookie",
    sessionCookieName(role) + "=" + token + "; " + flags.join("; "),
  );
}
function sessionToken(req, role) {
  const name = sessionCookieName(role);
  const cookie = (req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + "="));
  return cookie ? cookie.slice(name.length + 1) : "";
}
async function requireRole(req, role) {
  const token = sessionToken(req, role);
  const session = await Session.findOne({
    tokenHash: digest(token),
    role,
    expiresAt: { $gt: now() },
  }).lean();
  if (!session)
    throw fail(
      401,
      role === "admin" ? "Admin sign-in required." : "Sign in to continue.",
    );
  req.auth = session;
  return session;
}
async function requireBiddingTeam(req) {
  const session = await requireRole(req, "participant");
  const account = await Account.findOne({
    email: session.email,
    role: "participant",
  }).lean();
  const team =
    account &&
    (await Team.findOne({
      id: account.ownerId,
      approvalStatus: "approved",
    }));
  if (!team) throw fail(403, "Approved team access is required.");
  const member = team.members.find((item) => item.email === session.email);
  if (!member || member.role !== "leader")
    throw fail(403, "Only the approved team leader can use bidding.");
  const domain = await Domain.findById(team.domainId).lean();
  if (!domain) throw fail(403, "Your registered domain is unavailable.");
  return { team, domain, email: session.email };
}
async function biddingControl() {
  try {
    return await BiddingControl.findOneAndUpdate(
      { _id: "main" },
      { $setOnInsert: { status: "idle", rankings: {} } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return BiddingControl.findById("main").lean();
  }
}
function secureRandom() {
  return crypto.randomInt(0, 0x1000000) / 0x1000000;
}
async function createBiddingSession(
  team,
  sessionOptions = {},
  mongoSession = null,
) {
  const roundOrder = shuffled([0, 1, 2, 3, 4], secureRandom);
  const rounds = roundOrder.map((setIndex) =>
    Object.assign(
      { setIndex },
      newRound(ROUND_SETS[setIndex], secureRandom),
    ),
  );
  const [session] = await BiddingSession.create(
    [
    Object.assign(
      {
        teamId: team.id,
        domainId: team.domainId,
        roundOrder,
        rounds,
        currentRound: 0,
      },
      sessionOptions,
    ),
    ],
    mongoSession ? { session: mongoSession } : undefined,
  );
  return session;
}
async function getOrCreateBiddingSession(
  team,
  mongoSession = null,
  sessionGeneration = 0,
) {
  const query = BiddingSession.findOne({ teamId: team.id });
  if (mongoSession) query.session(mongoSession);
  let session = await query;
  if (
    session &&
    (session.sessionGeneration || 0) !== sessionGeneration
  ) {
    const staleFilter = {
      teamId: team.id,
      ...biddingGenerationFilter(
        "sessionGeneration",
        session.sessionGeneration || 0,
      ),
    };
    const deletion = BiddingSession.deleteOne(staleFilter);
    if (mongoSession) deletion.session(mongoSession);
    await deletion;
    const retry = BiddingSession.findOne({ teamId: team.id });
    if (mongoSession) retry.session(mongoSession);
    session = await retry;
  }
  if (session && (session.sessionGeneration || 0) !== sessionGeneration)
    throw fail(409, "Bidding was reset. Refresh and retry.");
  if (session) return session;
  try {
    return await createBiddingSession(
      team,
      { sessionGeneration },
      mongoSession,
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    const retry = BiddingSession.findOne({ teamId: team.id });
    if (mongoSession) retry.session(mongoSession);
    session = await retry;
    if (
      !session ||
      (session.sessionGeneration || 0) !== sessionGeneration
    )
      throw fail(409, "Bidding was reset. Refresh and retry.");
    return session;
  }
}
function sessionUpdateData(session) {
  const data = session.toObject ? session.toObject() : Object.assign({}, session);
  delete data._id;
  delete data.version;
  delete data.__v;
  return data;
}
async function saveBiddingSession(session, expectedVersion, mongoSession) {
  const sessionGeneration = session.sessionGeneration || 0;
  const query = BiddingSession.findOneAndUpdate(
    {
      teamId: session.teamId,
      version: expectedVersion,
      ...biddingGenerationFilter("sessionGeneration", sessionGeneration),
    },
    { $set: sessionUpdateData(session), $inc: { version: 1 } },
    { new: true, runValidators: true },
  );
  if (mongoSession) query.session(mongoSession);
  const updated = await query.lean();
  if (!updated)
    throw fail(409, "Your game changed on another request. Refresh and retry.");
  return updated;
}
function biddingGenerationFilter(field, generation) {
  const fieldValue = (value) => ({ [field]: value });
  if (generation !== 0) return fieldValue(generation);
  return {
    $or: [
      fieldValue(0),
      { [field]: { $exists: false } },
    ],
  };
}
function biddingSessionGenerationFilter(sessionGeneration) {
  return biddingGenerationFilter("sessionGeneration", sessionGeneration);
}
function finishBiddingRound(session, timestamp) {
  const index = session.currentRound;
  const round = session.rounds[index];
  if (round.score == null)
    round.score = Number.isFinite(round.currentResult)
      ? round.currentResult
      : 0;
  if (index >= 4) {
    session.currentRound = 5;
    session.completedAt = new Date(timestamp);
    session.finalScore = sumBiddingScores(
      session.rounds.map((item) => Number.isFinite(item.score) ? item.score : 0),
    );
    session.finalScoreAt = new Date(timestamp);
  } else {
    session.currentRound = index + 1;
  }
}
function expireCurrentBiddingRound(session, timestamp) {
  const index = session.currentRound;
  if (index >= 5) return false;
  const round = session.rounds[index];
  if (!expireRound(round, timestamp)) return false;
  finishBiddingRound(session, round.finishedAt || timestamp);
  return true;
}
function roundForClient(round) {
  if (!round) return null;
  const value = round.toObject ? round.toObject() : round;
  return {
    setIndex: value.setIndex,
    numbers: value.numbers,
    usedIndices: value.usedIndices,
    startIndex: value.startIndex,
    currentResult: value.currentResult,
    operations: value.operations,
    operatorCounts: value.operatorCounts,
    startedAt: value.startedAt,
    expiresAt: value.expiresAt,
    finishedAt: value.finishedAt,
    finishReason: value.finishReason,
    score: value.score,
  };
}
function biddingSessionForClient(session) {
  if (!session) return null;
  const value = session.toObject ? session.toObject() : session;
  return {
    teamId: value.teamId,
    status:
      value.currentRound >= 5
        ? "completed"
        : value.startedAt
          ? "active"
          : "not_started",
    rounds: value.rounds.map(roundForClient),
    currentRound: value.currentRound,
    startedAt: value.startedAt,
    completedAt: value.completedAt,
    finalScore: value.finalScore,
    finalScoreAt: value.finalScoreAt,
    allocationStatus: value.allocationStatus || "pending",
    assignmentProblemId: value.assignmentProblemId || "",
    version: value.version || 0,
  };
}
function currentRoundAvailability(session) {
  if (!session || session.currentRound >= 5) return null;
  return roundAvailability(session.rounds[session.currentRound]);
}
function sessionBits(session) {
  if (!session) return 0;
  const rounds = session.rounds || [];
  return sumBiddingScores(
    rounds.map((round) => Number.isFinite(round.score) ? round.score : 0),
  );
}
async function rankedBiddingTeams(domainId, snapshot, sessionGeneration = 0) {
  const teams = await Team.find({
    domainId,
    approvalStatus: "approved",
  })
    .select({ id: 1, name: 1, domainId: 1, problemId: 1 })
    .sort({ name: 1 })
    .lean();
  const sessions = teams.length
    ? await BiddingSession.find({
        teamId: { $in: teams.map((team) => team.id) },
      }).lean()
    : [];
  const byId = new Map(
    sessions
      .filter(
        (item) => (item.sessionGeneration || 0) === sessionGeneration,
      )
      .map((item) => [item.teamId, item]),
  );
  const frozen = snapshot && snapshot[domainId];
  const ranks = new Map(
    Array.isArray(frozen)
      ? frozen.map((item, index) => [item.teamId, { ...item, rank: index + 1 }])
      : [],
  );
  const rows = teams.map((team) => {
    const session = byId.get(team.id);
    const rank = ranks.get(team.id);
    return {
      id: team.id,
      name: team.name,
      domainId,
      started: !!(rank ? rank.started : session && session.startedAt),
      totalBits: rank ? rank.totalBits : sessionBits(session),
      completed: rank ? rank.completed : !!(session && session.currentRound >= 5),
      achievedAt: rank
        ? rank.achievedAt
        : session && (session.finalScoreAt || session.startedAt),
      allocationStatus: session
        ? session.allocationStatus || "pending"
        : "pending",
      problemId: team.problemId || "",
      sessionVersion: session ? session.version || 0 : 0,
    };
  });
  if (!Array.isArray(frozen)) {
    rows.splice(0, rows.length, ...sortRankingRows(rows));
  } else {
    rows.sort((a, b) => {
      const aRank = ranks.get(a.id);
      const bRank = ranks.get(b.id);
      return (aRank ? aRank.rank : Infinity) - (bRank ? bRank.rank : Infinity);
    });
  }
  return rows;
}
async function recordBiddingAudit(entry, mongoSession) {
  const options = mongoSession ? { session: mongoSession } : undefined;
  await BiddingAudit.create([Object.assign({ at: now() }, entry)], options);
}
async function withBiddingTransaction(work) {
  const mongoSession = await mongoose.startSession();
  try {
    let result;
    await mongoSession.withTransaction(async () => {
      result = await work(mongoSession);
    });
    return result;
  } catch (error) {
    if (
      error.code === 20 ||
      (error.codeName === "IllegalOperation" &&
        /transaction numbers are only allowed/i.test(error.message || ""))
    )
      throw fail(
        503,
        "Problem allocation requires a MongoDB replica set with transaction support.",
      );
    throw error;
  } finally {
    await mongoSession.endSession();
  }
}
async function hashPassword(password, salt) {
  return (await scrypt(password, salt, 64)).toString("hex");
}
function validatePassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 6 ||
    password.length > 128
  ) {
    throw fail(422, "Use a password between 6 and 128 characters.", {
      password: "Use at least 6 characters (maximum 128).",
    });
  }
}
async function verifyAccountPassword(account, password) {
  if (account.lockedUntil && account.lockedUntil > now())
    throw fail(429, "Too many sign-in attempts. Try again later.");
  if (
    typeof password !== "string" ||
    password.length > 128 ||
    !sameSecret(
      await hashPassword(password, account.passwordSalt),
      account.passwordHash,
    )
  ) {
    account.loginFailures = (account.loginFailures || 0) + 1;
    if (account.loginFailures >= 8) {
      account.loginFailures = 0;
      account.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    await account.save();
    throw fail(
      account.lockedUntil && account.lockedUntil > now() ? 429 : 401,
      account.lockedUntil && account.lockedUntil > now()
        ? "Too many sign-in attempts. Try again later."
        : "Email or password is incorrect.",
    );
  }
  account.loginFailures = 0;
  account.lockedUntil = null;
  await account.save();
}
async function requireExecutive(req) {
  const session = await requireRole(req, "executive");
  const account = await Account.findOne({
    email: session.email,
    role: "executive",
  }).lean();
  const executive =
    account &&
    (await Executive.findOne({
      id: account.ownerId,
      email: session.email,
      status: "approved",
    }).lean());
  if (!executive) throw fail(403, "Approved executive access is required.");
  return executive;
}
async function requireApprovedWorkspace(req) {
  const session = await Session.findOne({
    tokenHash: digest(sessionToken(req, "participant")),
    role: { $in: ["participant", "executive"] },
    expiresAt: { $gt: now() },
  }).lean();
  if (!session) throw fail(401, "Sign in to continue.");
  req.auth = session;
  if (session.role === "executive") {
    const account = await Account.findOne({
      email: session.email,
      role: "executive",
    }).lean();
    const executive =
      account &&
      (await Executive.findOne({
        id: account.ownerId,
        email: session.email,
        status: "approved",
      }).lean());
    if (!executive) throw fail(403, "Approved executive access is required.");
    return session;
  }
  const account = await Account.findOne({
    email: session.email,
    role: "participant",
  }).lean();
  const team =
    account &&
    (await Team.findOne({
      id: account.ownerId,
      approvalStatus: "approved",
    }).lean());
  if (!team) throw fail(403, "Approved team access is required.");
  return session;
}
function committeeData(body, existing) {
  const data = Object.assign({}, existing || {}, body);
  if (body.name !== undefined || body.description !== undefined || !existing) {
    const name = String(data.name || "").trim();
    const description = String(data.description || "").trim();
    const responsibilities = String(data.responsibilities || "").trim();
    if (!name || !description || !responsibilities)
      throw fail(422, "Enter a committee name, description, and its work.", {
        ...(!name ? { name: "Committee name is required." } : {}),
        ...(!description
          ? { description: "Committee description is required." }
          : {}),
        ...(!responsibilities
          ? { responsibilities: "Committee work is required." }
          : {}),
      });
    if (
      name.length > 100 ||
      description.length > 2000 ||
      responsibilities.length > 4000
    )
      throw fail(422, "Committee details are too long.");
    data.name = name;
    data.description = description;
    data.responsibilities = responsibilities;
  }
  return data;
}
function globalChallenge(config) {
  const startValue = config.challengeOpensAt || config.eventDate;
  const start = startValue ? new Date(startValue).getTime() : NaN;
  if (!Number.isFinite(start)) return { state: "not_started", challenge: null };
  const endsAt = start + 24 * 60 * 60 * 1000,
    time = Date.now();
  return {
    state: time < start ? "not_started" : time < endsAt ? "running" : "ended",
    challenge: { startedAt: start, endsAt, extensions: [] },
  };
}
function canonicalEdition(edition) {
  if (!edition) return null;
  const cfg = Object.assign({}, edition.cfg || {});
  cfg.eventName = "KQuest";
  cfg.eventShortName = "KQuest";
  cfg.edition = String(cfg.edition || "2027");
  cfg.registrationFee = REGISTRATION_FEE;
  delete cfg.registrationWithFoodFee;
  delete cfg.registrationWithoutFoodFee;
  delete cfg.tagline;
  delete cfg.eventLogo;
  delete cfg.heroHeadline;
  delete cfg.heroCTA;
  delete cfg.secondaryCTA;
  return Object.assign({}, edition, { cfg });
}
function githubCoordinates(value) {
  const match =
    /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(
      String(value || "").trim(),
    );
  if (!match)
    throw fail(422, "Enter a public GitHub repository URL.", {
      url: "Use https://github.com/owner/repository.",
    });
  return { owner: match[1], repo: match[2] };
}
async function githubData(url) {
  const { owner, repo } = githubCoordinates(url);
  const base =
    "https://api.github.com/repos/" +
    encodeURIComponent(owner) +
    "/" +
    encodeURIComponent(repo);
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "KQuest-2027",
  };
  const upstream = new AbortController();
  const timeout = setTimeout(() => upstream.abort(), githubTimeoutMs);
  let repoResponse;
  let commitResponse;
  try {
    [repoResponse, commitResponse] = await Promise.all([
      fetch(base, { headers, signal: upstream.signal }),
      fetch(base + "/commits?per_page=30", {
        headers,
        signal: upstream.signal,
      }),
    ]);
  } catch (error) {
    if (upstream.signal.aborted) {
      throw fail(504, "GitHub did not respond before the configured timeout.");
    }
    throw fail(502, "GitHub could not provide repository details right now.");
  } finally {
    clearTimeout(timeout);
  }
  if (repoResponse.status === 404)
    throw fail(
      422,
      "Repository not found or private. Connect a public repository.",
    );
  if (!repoResponse.ok || !commitResponse.ok)
    throw fail(502, "GitHub could not provide repository details right now.");
  const info = await repoResponse.json(),
    commits = await commitResponse.json();
  return {
    repo: {
      fullName: info.full_name,
      url: info.html_url,
      defaultBranch: info.default_branch,
      language: info.language,
      createdAt: info.created_at,
      pushedAt: info.pushed_at,
      stars: info.stargazers_count,
      forks: info.forks_count,
      openIssues: info.open_issues_count,
      sizeKb: info.size,
    },
    commits: commits.map((item) => ({
      sha: item.sha,
      message: (item.commit.message || "").split("\n")[0],
      author:
        (item.author && item.author.login) ||
        (item.commit.author && item.commit.author.name) ||
        "Unknown",
      date: item.commit.author && item.commit.author.date,
      url: item.html_url,
    })),
    branches: [],
    pushes: [],
    latestFiles: [],
  };
}
async function githubTree(url, branch) {
  const { owner, repo } = githubCoordinates(url);
  if (!branch) return { tree: [], truncated: false };
  const endpoint =
    "https://api.github.com/repos/" +
    encodeURIComponent(owner) +
    "/" +
    encodeURIComponent(repo) +
    "/git/trees/" +
    encodeURIComponent(branch) +
    "?recursive=1";
  const upstream = new AbortController();
  const timeout = setTimeout(() => upstream.abort(), githubTimeoutMs);
  let response;
  try {
    response = await fetch(endpoint, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "KQuest-2027",
      },
      signal: upstream.signal,
    });
  } catch (error) {
    if (upstream.signal.aborted)
      throw fail(504, "GitHub did not respond before the configured timeout.");
    throw fail(502, "GitHub could not provide the repository file tree.");
  } finally {
    clearTimeout(timeout);
  }
  if (response.status === 404)
    throw fail(422, "The repository's default branch or file tree was not found.");
  if (!response.ok)
    throw fail(502, "GitHub could not provide the repository file tree.");
  const payload = await response.json();
  return {
    tree: Array.isArray(payload.tree) ? payload.tree : [],
    truncated: payload.truncated === true,
  };
}
async function groqRepositoryAnalysis(evidence) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey)
    throw fail(503, "Groq analysis is unavailable: GROQ_API_KEY is not configured.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  let response;
  try {
    response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        temperature: 0.15,
        max_tokens: 1200,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Act as a neutral hackathon repository monitor. The input contains only anonymized aggregate repository structure, activity counts, and exact file-hash match counts. Source code, README contents, team names, usernames, and commit messages are not supplied. Return JSON with string summary and objects consistency, plagiarism, and systemDesign, each containing string summary and string[] evidence. Discuss consistency using only structural/activity signals. For plagiarism, describe exact-file matches only as leads for human review, never as proof; state when comparisons are incomplete. Do not claim to detect AI-generated code because that cannot be reliably determined from these signals. Discuss system design only as tentative inferences from file organization and configuration markers. Do not score, rate, rank, compare overall quality, recommend a winner, or mention marks or placements.",
          },
          {
            role: "user",
            content: JSON.stringify(evidence),
          },
        ],
      }),
    });
  } catch (error) {
    if (error.name === "AbortError")
      throw fail(504, "Groq analysis timed out. Try again.");
    throw fail(502, "Could not reach the Groq AI service.");
  } finally {
    clearTimeout(timeout);
  }
  if (response.status === 429)
    throw fail(503, "Groq is temporarily rate-limited. Try again shortly.");
  if (!response.ok) {
    let providerCode;
    try {
      const body = await response.json();
      const code = body.error && body.error.code;
      if (typeof code === "string")
        providerCode = code.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 64);
    } catch (error) {
      providerCode = undefined;
    }
    console.error("Groq repository analysis request failed", {
      status: response.status,
      code: providerCode,
      requestId: response.headers.get("x-request-id") || undefined,
    });
    const failure = groqUpstreamFailure(response.status);
    throw fail(failure.status, failure.message);
  }
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw fail(502, "Groq returned an unreadable response.");
  }
  let parsed;
  try {
    parsed = JSON.parse(result.choices[0].message.content);
  } catch (error) {
    throw fail(502, "Groq returned a summary in an invalid format.");
  }
  return normalizeRepoAnalysis(parsed);
}
function publicTeam(team) {
  const members = team.members.map((member) => ({
    id: member.id,
    name: member.name,
    email: member.email,
    phone: member.phone,
    college: member.college,
    department: member.department,
    year: member.year,
    section: member.section,
    role: member.role,
  }));
  const fee = team.size * REGISTRATION_FEE;
  return Object.assign(team.toObject ? team.toObject() : team, {
    members,
    fee,
    domainName: team.domainId,
    challengeState: "not_started",
  });
}

api.get("/health/live", (req, res) =>
  res.status(200).json({ ok: true, database: "not_checked" }),
);
api.get("/health/ready", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready, database: ready ? "ready" : "unavailable" });
});
api.get("/health", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready, database: ready ? "ready" : "unavailable" });
});
api.post(
  "/public/visit",
  asyncRoute(async (req, res) => {
    const visitorId = req.body && req.body.visitorId;
    if (typeof visitorId !== "string" || !/^[a-f0-9]{64}$/.test(visitorId))
      throw fail(422, "A valid visitor ID is required.");
    const visitorKey = digest(visitorId);
    let recorded = true;
    try {
      await SiteVisitor.create({ visitorKey });
    } catch (error) {
      if (error.code !== 11000) throw error;
      recorded = false;
    }
    res.status(200).json({ recorded });
  }),
);
api.get(
  "/public/site",
  asyncRoute(async (req, res) => {
    const [site, domains, problems] = await Promise.all([
      siteValue(),
      Domain.find().sort({ order: 1 }).lean(),
      resourceRows("problems"),
    ]);
    const edition = canonicalEdition(site.edition);
    res.json({
      serverTime: Date.now(),
      edition,
      organisers: await resourceRows("organisers"),
      sponsors: await resourceRows("sponsors"),
      content: site.content || { footer: {}, social: {} },
      counts: {
        domains: domains.length,
        problems: problems.filter((item) => item.status === "published").length,
      },
      mock: false,
    });
  }),
);
api.get(
  "/public/domains",
  asyncRoute(async (req, res) => {
    const [domainRows, problems] = await Promise.all([
      Domain.find().sort({ order: 1 }).lean(),
      resourceRows("problems"),
    ]);
    const domains = await Promise.all(
      domainRows.map(ensureDomainReservationsInitialized),
    );
    const currentTime = Date.now();
    res.json(
      domains.map((domain) =>
        Object.assign(mapDomain(domain), {
          problemCount: problems.filter(
            (problem) =>
              problem.domainId === domain._id &&
              problem.status === "published" &&
              (!problem.releaseAt ||
                Date.parse(problem.releaseAt) <= currentTime),
          ).length,
        }),
      ),
    );
  }),
);
api.get(
  "/public/problems",
  asyncRoute(async (req, res) => {
    await requireApprovedWorkspace(req);
    const currentTime = Date.now();
    const [problems, site] = await Promise.all([
      resourceRows("problems"),
      siteValue(),
    ]);
    res.json(
      problems
        .filter(
          (problem) =>
            problem.status === "published" &&
            (!problem.releaseAt ||
              Date.parse(problem.releaseAt) <= currentTime),
        )
        .map((problem) =>
          Object.assign(problem, {
            selectedBy: "available",
            locked: !!(site.edition && site.edition.cfg.problemSelectionLocked),
          }),
        ),
    );
  }),
);
api.get(
  "/public/timeline",
  asyncRoute(async (req, res) => {
    await requireApprovedWorkspace(req);
    const rows = await resourceRows("timeline");
    res.json(
      rows
        .filter((item) => item.published)
        .sort((a, b) =>
          (a.date + (a.startTime || "")).localeCompare(
            b.date + (b.startTime || ""),
          ),
        ),
    );
  }),
);
api.get(
  "/public/faqs",
  asyncRoute(async (req, res) => {
    const rows = await resourceRows("faqs");
    res.json(
      rows
        .filter((item) => item.published !== false)
        .sort((a, b) => (a.order || 0) - (b.order || 0)),
    );
  }),
);
api.get(
  "/public/options",
  asyncRoute(async (req, res) => {
    const domainRows = await Domain.find().sort({ order: 1 }).lean();
    const domains = await Promise.all(
      domainRows.map(ensureDomainReservationsInitialized),
    );
    res.json({
      domains: domains.map(mapDomain),
    });
  }),
);
api.get(
  "/public/team",
  asyncRoute(async (req, res) => {
    const [applications, designations, clubs, faculty, displayRows] =
      await Promise.all([
      Executive.find({ status: "approved", visible: { $ne: false } })
        .sort({ rowId: 1, order: 1 })
        .lean(),
      Designation.find().lean(),
      Club.find().lean(),
      resourceRows("faculty"),
      Resource.find({ bucket: "executive-rows" })
        .sort({ "data.order": 1, createdAt: 1 })
        .lean(),
    ]);
    const roles = new Map(designations.map((item) => [item._id, item]));
    const clubNames = new Map(clubs.map((item) => [item._id, item.name]));
    const executives = applications.map((item) => {
      const clubAssignments = executiveClubAssignments(item).map(
        ({ clubId, designationId }) => ({
          clubId,
          club: clubNames.get(clubId) || "",
          designationId,
          designation: (roles.get(designationId) || {}).name || "Executive",
        }),
      );
      const executiveClubs = clubAssignments
        .map((assignment) => assignment.club)
        .filter(Boolean);
      return {
        id: item.id,
        name: item.name,
        linkedinUrl: item.linkedinUrl || "",
        clubs: executiveClubs,
        club: executiveClubs.join(", "),
        clubAssignments,
        designation:
          (clubAssignments[0] && clubAssignments[0].designation) ||
          "Executive",
        rowId: item.rowId,
        order: item.order,
      };
    });
    const visibleFaculty = faculty
      .filter((item) => item.visible !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((item) => {
        const member = Object.assign({}, item);
        delete member.photo;
        return Object.assign(member, {
          club: item.club || "",
          designation: item.designation || "Faculty",
        });
      });
    const rows = displayRows
      .map((row) => {
        const members = executives
          .filter((item) => item.rowId === row.id)
          .sort((a, b) => a.order - b.order);
        if (row.id === "row_hod_faculty")
          members.unshift(...visibleFaculty);
        return {
          id: row.id,
          name: row.data.name,
          order: row.data.order,
          members,
        };
      })
      .filter((row) => row.members.length);
    res.json({
      executives,
      faculty: visibleFaculty,
      rows,
    });
  }),
);
api.get(
  "/notifications",
  asyncRoute(async (req, res) => {
    const scope = String(req.query.scope || "public");
    if (!["public", "participant", "admin"].includes(scope))
      throw fail(400, "Choose a valid notification scope.");
    const items = [];
    const add = (id, type, title, body, at, level) =>
      items.push({ id, type, title, body, at, level: level || "info" });
    try {
      const cfgDoc = await Config.findOne({ key: "site" }).lean();
      const cfg =
        (cfgDoc &&
          cfgDoc.value &&
          cfgDoc.value.edition &&
          cfgDoc.value.edition.cfg) ||
        {};
      const t = Date.now();
      if (cfg.registrationStatus === "open" && cfg.registrationDeadline) {
        const d = Date.parse(cfg.registrationDeadline);
        if (d > t && d - t < 7 * 864e5)
          add(
            "reg-dl",
            "deadline",
            "Registration closes soon",
            "Registration closes " +
              new Date(d).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              }) +
              " IST.",
            d - 7 * 864e5,
            "warn",
          );
        else if (d > t)
          add(
            "reg-open",
            "registration",
            "Registration is open",
            "Teams can register until " +
              new Date(d).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              }) +
              " IST.",
            t - 36e5,
          );
      }
      const timeline = (await resourceRows("timeline")).filter(
        (e) => e.published && e.status !== "cancelled" && e.notify,
      );
      timeline.forEach((e) => {
        const s = e.date
          ? Date.parse(e.date + "T" + (e.startTime || "00:00") + ":00+05:30")
          : NaN;
        if (!Number.isFinite(s)) return;
        if (s > t && s - t < 2 * 864e5)
          add(
            "tl-" + e.id,
            "timeline",
            e.activity + " starts soon",
            new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) +
              " IST" +
              (e.venue ? " · " + e.venue : ""),
            s - 2 * 864e5,
          );
        if (e.status === "rescheduled")
          add(
            "tl-r-" + e.id,
            "timeline",
            e.activity + " rescheduled",
            "New time: " +
              new Date(s).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              }) +
              " IST",
            s - 3 * 864e5,
            "warn",
          );
      });
      (await resourceRows("problems"))
        .filter((p) => p.status === "published" && p.releaseAt)
        .forEach((p) => {
          const r = Date.parse(p.releaseAt);
          if (Number.isFinite(r) && r <= t && t - r < 3 * 864e5)
            add(
              "pr-" + p.id,
              "problem",
              "Problem statement released",
              p.title,
              r,
            );
        });
      /* Participant approval and payment updates belong only to participant shells. */
      const token = scope === "participant" ? sessionToken(req, "participant") : "";
      if (token) {
        const session = await Session.findOne({
          tokenHash: digest(token),
          role: "participant",
          expiresAt: { $gt: now() },
        }).lean();
        if (session) {
          const account = await Account.findOne({
            email: session.email,
            role: "participant",
          }).lean();
          if (account) {
            const team = await Team.findOne({ id: account.ownerId }).lean();
            if (team) {
              add(
                "pay-" + team.id,
                "payment",
                "Payment " + team.paymentStatus,
                team.paymentStatus === "verified"
                  ? "Your payment has been verified."
                  : team.paymentStatus === "rejected"
                    ? "Check the organisers' note in your workspace."
                    : "",
                team.createdAt,
                team.paymentStatus === "rejected" ? "err" : "info",
              );
              add(
                "app-" + team.id,
                "approval",
                "Application " + team.approvalStatus,
                team.approvalStatus === "approved"
                  ? "Your team is approved. Sign in to open the workspace."
                  : "Your team application is " + team.approvalStatus + ".",
                team.createdAt,
                team.approvalStatus === "rejected"
                  ? "err"
                  : team.approvalStatus === "pending"
                    ? "warn"
                    : "info",
              );
            }
          }
        }
      }
    } catch (e) {
      /* notifications are best-effort; never break the shell */
    }
    const adminToken = scope === "admin" ? sessionToken(req, "admin") : "";
    if (adminToken) {
      const session = await Session.findOne({
        tokenHash: digest(adminToken),
        role: "admin",
        expiresAt: { $gt: now() },
      }).lean();
      if (session) {
        const pendingTeams = await Team.find({ approvalStatus: "pending" })
          .select({ createdAt: 1 })
          .sort({ createdAt: -1 })
          .limit(1)
          .lean();
        if (pendingTeams.length) {
          const at = pendingTeams[0].createdAt || now();
          add(
            "admin-teams-" + new Date(at).getTime(),
            "approval",
            "Team applications need review",
            "There are pending team applications in Registrations.",
            at,
            "warn",
          );
        }
      }
    }
    res.json(items.sort((a, b) => b.at - a.at).slice(0, 40));
  }),
);

api.post(
  "/otp/send",
  registrationRateLimiter,
  asyncRoute(async (req, res) => {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    validateEmail(email);
    res.json(await createOtp(email, "register"));
  }),
);
api.post(
  "/otp/verify",
  registrationRateLimiter,
  asyncRoute(async (req, res) => {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const purpose = String(req.body.purpose || "register");
    const otp = await Otp.findOne({ email, purpose });
    if (!otp || otp.expiresAt <= now())
      throw fail(400, "Code expired. Request a new one.");
    otp.attempts += 1;
    if (otp.attempts > 5) {
      await otp.deleteOne();
      throw fail(429, "Too many attempts. Request a new code.");
    }
    if (digest(String(req.body.code || "").trim()) !== otp.codeHash) {
      await otp.save();
      throw fail(400, "Incorrect code.");
    }
    await otp.deleteOne();
    const token = crypto.randomBytes(32).toString("base64url");
    await Verification.create({
      tokenHash: digest(token),
      email,
      purpose,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    res.json({ verified: true, verificationToken: token });
  }),
);

api.post(
  "/register/leader",
  registrationRateLimiter,
  asyncRoute(async (req, res) => {
    const body = req.body;
    const cfg = await siteConfig();
    const event = (cfg && cfg.edition && cfg.edition.cfg) || {};
    if (event.registrationStatus && event.registrationStatus !== "open")
      throw fail(403, "Registration is closed.");
    if (
      event.registrationDeadline &&
      Date.parse(event.registrationDeadline) <= Date.now()
    )
      throw fail(403, "Registration is closed.");
    required(body, [
      "teamName",
      "teamSize",
      "domainId",
      "name",
      "email",
      "password",
      "phone",
      "college",
      "department",
      "year",
    ]);
    validatePassword(body.password);
    const email = String(body.email).trim().toLowerCase();
    validateEmail(email);
    const size = Number(body.teamSize);
    const min = Number(event.teamSizeMin) || 1;
    const max = Number(event.teamSizeMax) || 4;
    if (!Number.isInteger(size) || size < min || size > max)
      throw fail(422, "Choose a valid team size.", {
        teamSize: "Team size must be " + min + "–" + max,
      });
    const domain = await Domain.findById(body.domainId).lean();
    if (!domain)
      throw fail(422, "Select a valid domain.", {
        domainId: "Select a valid domain",
      });
    const roster = Array.isArray(body.members) ? body.members : [];
    if (roster.length !== size - 1)
      throw fail(422, "Provide details for " + (size - 1) + " member(s).", {
        members: "The roster does not match the selected team size.",
      });
    const people = [
      {
        id: randomId("pt"),
        name: String(body.name).trim(),
        email,
        phone: body.phone,
        college: body.college,
        department: body.department,
        year: body.year,
        role: "leader",
      },
    ];
    roster.forEach((member) => {
      const memberEmail = String(member.email || "")
        .trim()
        .toLowerCase();
      validateEmail(memberEmail);
      if (
        !String(member.name || "").trim() ||
        !String(member.phone || "").trim()
      )
        throw fail(422, "Each roster member needs a name, email and phone.", {
          members: "Complete every team member.",
        });
      people.push({
        id: randomId("pt"),
        name: String(member.name).trim(),
        email: memberEmail,
        phone: member.phone,
        role: "member",
      });
    });
    if (new Set(people.map((person) => person.email)).size !== people.length)
      throw fail(409, "Every team member must use a different email address.");
    const total = size * REGISTRATION_FEE;
    if (total > 0) {
      required(body.payment || {}, [
        "payerName",
        "reference",
        "amount",
        "date",
      ]);
      const screenshot = body.paymentScreenshot;
      if (
        !screenshot ||
        !screenshot.dataUrl ||
        !["image/jpeg", "image/png", "image/webp"].includes(screenshot.type)
      )
        throw fail(422, "Upload a screenshot of your payment.", {
          payScreenshot: "Upload a JPG, PNG or WebP payment screenshot.",
        });
      if (Number(body.payment.amount) !== total)
        throw fail(422, "Amount must equal the calculated fee.", {
          payAmount: "Amount must equal " + total,
        });
    }
    const paymentReference =
      total > 0 ? String(body.payment.reference).trim() : "";
    const paymentReferenceCanonical =
      total > 0 ? canonicalPaymentReference(paymentReference) : undefined;
    let payment = null;
    if (total > 0) {
      if (!paymentReferenceCanonical || paymentReference.length > 120)
        throw fail(422, "Enter a valid transaction / UTR reference.", {
          payRef: "Enter a transaction reference of up to 120 characters.",
        });
      const existingPayment = await Team.findOne({
        paymentReferenceCanonical,
      })
        .select("_id")
        .lean();
      if (existingPayment)
        throw fail(
          409,
          "This transaction / UTR reference has already been used.",
          { payRef: "This transaction reference is already associated with a registration." },
        );
      payment = Object.assign({}, body.payment, {
        payerName: String(body.payment.payerName).trim(),
        reference: paymentReference,
        screenshot: body.paymentScreenshot,
      });
    }
    const existingEmail = await findExistingPlatformEmail(
      people.map((person) => person.email),
    );
    if (existingEmail)
      throw fail(409, "One or more emails in this application are already in use.");
    const salt = crypto.randomBytes(16).toString("hex");
    const statusToken = crypto.randomBytes(32).toString("base64url");
    let team;
    let reservationHeld = false;
    try {
      await reserveDomainTeam(domain._id);
      reservationHeld = true;
      team = await Team.create({
        id: randomId("tm"),
        ref: "APP-" + crypto.randomBytes(3).toString("hex").toUpperCase(),
        name: String(body.teamName).trim(),
        nameCanonical: String(body.teamName).trim().toLowerCase(),
        size,
        domainId: domain._id,
        members: people,
        payment,
        paymentReferenceCanonical,
        statusTokenHash: digest(statusToken),
        paymentStatus: total > 0 ? "pending" : "not_required",
        approvalStatus: "pending",
      });
      const passwordHash = await hashPassword(body.password, salt);
      await Account.insertMany(
        people.map((person) =>
          person.role === "leader"
            ? {
                email: person.email,
                role: "participant",
                ownerId: team.id,
                passwordSalt: salt,
                passwordHash,
              }
            : { email: person.email, role: "member", ownerId: team.id },
        ),
      );
      res.status(201).json({
        ref: team.ref,
        teamName: team.name,
        fee: total,
        paymentStatus: team.paymentStatus,
        approvalStatus: team.approvalStatus,
        statusToken,
      });
    } catch (error) {
      if (team) {
        await Promise.all([
          Team.deleteOne({ id: team.id }),
          Account.deleteMany({ ownerId: team.id }),
        ]);
      }
      if (reservationHeld) await releaseDomainTeam(domain._id);
      if (error.code === 11000) {
        if (error.keyPattern && error.keyPattern.paymentReferenceCanonical)
          throw fail(
            409,
            "This transaction / UTR reference has already been used.",
            {
              payRef:
                "This transaction reference is already associated with a registration.",
            },
          );
        throw fail(
          409,
          error.keyPattern && error.keyPattern.nameCanonical
            ? "That team name is already in use."
            : "An email in this roster is already registered to another team.",
        );
      }
      throw error;
    }
  }),
);

api.post(
  "/register/executive",
  registrationRateLimiter,
  asyncRoute(async (req, res) => {
    const body = req.body;
    if (body.photo !== undefined)
      throw fail(422, "Executive registration does not collect profile photos.");
    required(body, [
      "name",
      "email",
      "year",
      "password",
    ]);
    const year = validateExecutiveYear(body.year);
    const section = String(body.section || "").trim();
    if (section.length > 6)
      throw fail(422, "Enter a valid section.", {
        section: "Enter a section of up to 6 characters.",
      });
    const usesAssignments = body.clubAssignments !== undefined;
    let clubAssignments;
    if (usesAssignments) {
      if (
        !Array.isArray(body.clubAssignments) ||
        !body.clubAssignments.length ||
        body.clubAssignments.some(
          (assignment) =>
            !assignment ||
            typeof assignment.clubId !== "string" ||
            !assignment.clubId.trim() ||
            typeof assignment.designationId !== "string" ||
            !assignment.designationId.trim(),
        )
      )
        throw fail(422, "Choose a designation for each selected club.", {
          clubAssignments: "Select a club and its designation.",
        });
      clubAssignments = body.clubAssignments.map((assignment) => ({
        clubId: assignment.clubId.trim(),
        designationId: assignment.designationId.trim(),
      }));
      if (
        new Set(clubAssignments.map((assignment) => assignment.clubId)).size !==
        clubAssignments.length
      )
        throw fail(422, "Assign each club only once.", {
          clubAssignments: "Remove duplicate club assignments.",
        });
    } else {
      const submittedClubIds =
        body.clubIds === undefined ? [body.clubId] : body.clubIds;
      if (
        !Array.isArray(submittedClubIds) ||
        !submittedClubIds.length ||
        submittedClubIds.some(
          (id) => typeof id !== "string" || !id.trim(),
        )
      )
        throw fail(422, "Select at least one valid club.", {
          clubIds: "Choose one or more clubs.",
        });
      const designationId = String(body.designationId || "").trim();
      if (!designationId)
        throw fail(422, "Select a designation.", {
          designationId: "Select a valid designation.",
        });
      clubAssignments = [
        ...new Set(submittedClubIds.map((id) => id.trim())),
      ].map((clubId) => ({ clubId, designationId }));
    }
    const clubIds = clubAssignments.map((assignment) => assignment.clubId);
    const designationIds = [
      ...new Set(
        clubAssignments.map((assignment) => assignment.designationId),
      ),
    ];
    validatePassword(body.password);
    const email = String(body.email).trim().toLowerCase();
    validateEmail(email);
    const [clubs, designations] = await Promise.all([
      Promise.all(clubIds.map((id) => Club.findById(id).lean())),
      Promise.all(
        designationIds.map((id) => Designation.findById(id).lean()),
      ),
    ]);
    if (clubs.some((club) => !club) || designations.some((item) => !item)) {
      const fields = {};
      if (clubs.some((club) => !club))
        fields[usesAssignments ? "clubAssignments" : "clubIds"] =
          "Choose only valid clubs.";
      if (designations.some((item) => !item))
        fields[usesAssignments ? "clubAssignments" : "designationId"] =
          "Select a valid designation for each club.";
      throw fail(422, "Select valid clubs and designations.", fields);
    }
    const linkedinUrl = normalizeLinkedinUrl(body.linkedinUrl);
    const existingEmail = await findExistingPlatformEmail([email]);
    if (existingEmail)
      throw fail(409, "An email in this application is already in use.");
    const statusToken = crypto.randomBytes(32).toString("base64url");
    let application;
    try {
      application = await Executive.create({
        id: randomId("ex"),
        name: String(body.name).trim().toUpperCase(),
        email,
        statusTokenHash: digest(statusToken),
        clubId: clubIds[0],
        clubIds,
        clubAssignments,
        designationId: clubAssignments[0].designationId,
        year,
        section,
        linkedinUrl,
        status: "pending",
      });
      const passwordSalt = crypto.randomBytes(16).toString("hex");
      await Account.create({
        email,
        role: "executive",
        ownerId: application.id,
        passwordSalt,
        passwordHash: await hashPassword(body.password, passwordSalt),
      });
      res
        .status(201)
        .json({
          status: application.status,
          name: application.name,
          statusToken,
        });
    } catch (error) {
      if (application) await Executive.deleteOne({ id: application.id });
      if (error.code === 11000)
        throw fail(409, "An application already exists for this email.");
      throw error;
    }
  }),
);

api.post(
  "/auth/login",
  authRateLimiter,
  asyncRoute(async (req, res) => {
    const expectedRole = String(req.body.role || "");
    if (!["admin", "participant", "executive"].includes(expectedRole))
      throw fail(400, "Choose the correct sign-in page for your account.");
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    validateEmail(email);
    const configuredEmail = String(process.env.ADMIN_EMAIL || "")
      .trim()
      .toLowerCase();
    if (configuredEmail && email === configuredEmail) {
      const configuredPassword = process.env.ADMIN_PASSWORD;
      if (!configuredPassword)
        throw fail(
          503,
          "Set ADMIN_PASSWORD in the server .env file.",
        );
      if (!sameSecret(req.body.password, configuredPassword))
        throw fail(401, "Email or password is incorrect.");
      if (expectedRole !== "admin")
        throw fail(
          403,
          "These credentials belong to a different account type. Use its sign-in page.",
        );
      setSessionCookie(
        res,
        await issueSession(configuredEmail, "admin"),
        "admin",
      );
      return res.json({ authenticated: true, role: "admin" });
    }

    const account = await Account.findOne({ email });
    if (account && account.role === "member") {
      const team = await Team.findOne({ "members.email": email }).lean();
      throw fail(
        403,
        team && team.approvalStatus !== "approved"
          ? "This team is " +
              team.approvalStatus +
              ". Only the team leader can sign in."
          : "Only the team leader can sign in.",
      );
    }
    if (!account)
      throw fail(401, "Email or password is incorrect.");
    await verifyAccountPassword(account, req.body.password);

    if (account.role === "executive") {
      if (expectedRole !== "executive")
        throw fail(
          403,
          "These credentials belong to a different account type. Use its sign-in page.",
        );
      const executive = await Executive.findOne({
        id: account.ownerId,
        email,
      }).lean();
      if (!executive)
        throw fail(403, "The executive application is unavailable.");
      if (executive.status !== "approved")
        throw fail(
          403,
          "Your executive application is " + executive.status + ".",
        );
      setSessionCookie(
        res,
        await issueSession(email, "executive"),
        "executive",
      );
      return res.json({ authenticated: true, role: "executive" });
    }

    if (expectedRole !== "participant")
      throw fail(
        403,
        "These credentials belong to a different account type. Use its sign-in page.",
      );
    const team = await Team.findOne({ id: account.ownerId }).lean();
    if (!team) throw fail(403, "The team application is unavailable.");
    if (team.approvalStatus === "pending")
      return res.json({
        pending: true,
        role: "participant",
        status: team.approvalStatus,
        teamName: team.name,
      });
    if (team.approvalStatus !== "approved")
      throw fail(403, "Your team application is " + team.approvalStatus + ".");
    setSessionCookie(
      res,
      await issueSession(email, "participant"),
      "participant",
    );
    res.json({ authenticated: true, role: "participant" });
  }),
);

api.post(
  "/auth/admin/login",
  authRateLimiter,
  asyncRoute(async (req, res) => {
    const configuredEmail = process.env.ADMIN_EMAIL;
    const configuredPassword = process.env.ADMIN_PASSWORD;
    if (!configuredEmail || !configuredPassword)
      throw fail(
        503,
        "Set ADMIN_EMAIL and ADMIN_PASSWORD in the server .env file.",
      );
    const valid =
      sameSecret(
        String(req.body.username || "")
          .trim()
          .toLowerCase(),
        configuredEmail.trim().toLowerCase(),
      ) && sameSecret(req.body.password, configuredPassword);
    if (!valid) throw fail(401, "Invalid administrator credentials.");
    setSessionCookie(
      res,
      await issueSession(configuredEmail, "admin"),
      "admin",
    );
    res.json({ authenticated: true });
  }),
);
api.post(
  "/auth/registration-status",
  registrationRateLimiter,
  asyncRoute(async (req, res) => {
    const token = req.body.statusToken;
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token))
      return res.json({ registered: false, checkable: false });
    const tokenHash = digest(token);
    const [team, executive] = await Promise.all([
      Team.findOne({ statusTokenHash: tokenHash }).lean(),
      Executive.findOne({ statusTokenHash: tokenHash }).lean(),
    ]);
    if (team)
      return res.json({
        registered: true,
        role: "participant",
        status: team.approvalStatus,
        paymentStatus: team.paymentStatus,
      });
    if (executive)
      return res.json({
        registered: true,
        role: "executive",
        status: executive.status,
      });
    res.json({ registered: false, checkable: false });
  }),
);
api.post(
  "/auth/participant/login",
  authRateLimiter,
  asyncRoute(async (req, res) => {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    validateEmail(email);
    const account = await Account.findOne({ email, role: "participant" });
    if (!account) {
      const team = await Team.findOne({ "members.email": email }).lean();
      if (team)
        throw fail(
          403,
          team.approvalStatus === "approved"
            ? "Only the team leader can sign in."
            : "This team is " +
                team.approvalStatus +
                ". Only the team leader can sign in.",
        );
      throw fail(401, "Email or password is incorrect.");
    }
    const password = req.body.password;
    if (account.lockedUntil && account.lockedUntil > now())
      throw fail(429, "Too many sign-in attempts. Try again later.");
    if (
      typeof password !== "string" ||
      password.length > 128 ||
      !sameSecret(
        await hashPassword(password, account.passwordSalt),
        account.passwordHash,
      )
    ) {
      account.loginFailures = (account.loginFailures || 0) + 1;
      if (account.loginFailures >= 8) {
        account.loginFailures = 0;
        account.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await account.save();
      throw fail(
        account.lockedUntil && account.lockedUntil > now() ? 429 : 401,
        account.lockedUntil && account.lockedUntil > now()
          ? "Too many sign-in attempts. Try again later."
          : "Email or password is incorrect.",
      );
    }
    account.loginFailures = 0;
    account.lockedUntil = null;
    await account.save();
    const team = await Team.findOne({ id: account.ownerId });
    if (!team) throw fail(403, "The team application is unavailable.");
    if (team.approvalStatus !== "approved")
      throw fail(403, "Your team application is " + team.approvalStatus + ".");
    setSessionCookie(
      res,
      await issueSession(email, "participant"),
      "participant",
    );
    res.json({
      authenticated: true,
      teamApproved: true,
      name: team.members.find((member) => member.role === "leader").name,
    });
  }),
);
api.post(
  "/auth/logout",
  asyncRoute(async (req, res) => {
    const policy = sessionCookiePolicy(process.env);
    const tokens = ["admin", "participant"]
      .map((role) => sessionToken(req, role))
      .filter(Boolean);
    if (tokens.length)
      await Session.deleteMany({ tokenHash: { $in: tokens.map(digest) } });
    ["admin", "participant"].forEach((role) =>
      res.append(
        "Set-Cookie",
        sessionCookieName(role) +
          `=; Path=/api/v1; HttpOnly; SameSite=${policy.sameSite}; Max-Age=0` +
          (policy.secure ? "; Secure" : ""),
      ),
    );
    res.json({});
  }),
);
api.get(
  "/auth/session",
  asyncRoute(async (req, res) => {
    const role = String(req.query.role || "");
    if (!["admin", "participant", "executive"].includes(role))
      throw fail(400, "Choose a valid session role.");
    await requireRole(req, role);
    res.json({ authenticated: true, role });
  }),
);

api.get(
  "/participant/me",
  asyncRoute(async (req, res) => {
    const session = await requireRole(req, "participant");
    const account = await Account.findOne({
      email: session.email,
      role: "participant",
    }).lean();
    const team =
      account &&
      (await Team.findOne({
        id: account.ownerId,
        approvalStatus: "approved",
      }).lean());
    if (!team) throw fail(403, "Your team has not been approved yet.");
    const member = team.members.find((item) => item.email === session.email);
    const cfgDoc = await Config.findOne({ key: "site" }).lean();
    const cfg =
      (cfgDoc && cfgDoc.value.edition && cfgDoc.value.edition.cfg) || {};
    const challenge = globalChallenge(cfg);
    const [domain, problems, problem, bidding] = await Promise.all([
      Domain.findById(team.domainId).lean(),
      resourceRows("problems"),
      team.problemId
        ? Resource.findOne({ bucket: "problems", id: team.problemId }).lean()
        : Promise.resolve(null),
      biddingControl(),
    ]);
    const currentTime = Date.now();
    const assigned = Boolean(
      team.problemId &&
        team.problemAssignment &&
        team.problemAssignment.status === "assigned",
    );
    res.json({
      serverTime: Date.now(),
      participant: {
        id: member.id,
        name: member.name,
        email: member.email,
        role: member.role,
      },
      team: Object.assign({}, team, {
        fee: team.size * REGISTRATION_FEE,
        challenge: challenge.challenge,
        challengeState: challenge.state,
      }),
      mentor: team.mentor || null,
      domain,
      problem:
        problem &&
        (assigned ||
          (problem.data.status === "published" &&
            (!problem.data.releaseAt ||
              Date.parse(problem.data.releaseAt) <= currentTime)))
          ? Object.assign({ id: problem.id }, problem.data)
          : null,
      assignmentStatus: assigned
        ? "assigned"
        : team.customProblem
          ? "submitted"
          : "unassigned",
      problemSubmissionLocked: Boolean(bidding.statementsReleasedAt),
      edition: { id: "ed_1", cfg },
      problems: problems.filter(
        (item) =>
          item.status === "published" &&
          (!item.releaseAt || Date.parse(item.releaseAt) <= currentTime),
      ),
      announcements: [],
      deadlines: [],
    });
  }),
);
api.put(
  "/participant/problem",
  asyncRoute(async (req, res) => {
    const { team, domain } = await requireBiddingTeam(req);
    if (!domain.openInnovation)
      throw fail(
        403,
        "Problem statements for this domain are assigned after bidding.",
      );
    const control = await biddingControl();
    if (control.statementsReleasedAt)
      throw fail(409, "Your problem statement is locked after release.");
    if (
      Object.keys(req.body || {}).some(
        (key) => !["customTitle", "customDescription"].includes(key),
      )
    )
      throw fail(422, "Only an Open Innovation problem statement can be saved.");
    required(req.body, ["customTitle", "customDescription"]);
    const title = String(req.body.customTitle).trim();
    const description = String(req.body.customDescription).trim();
    if (title.length > 160 || description.length > 5000)
      throw fail(422, "Use a title up to 160 characters and description up to 5,000 characters.");
    team.problemId = "";
    team.problemAssignment = {
      status: "custom",
      submittedAt: now(),
    };
    team.customProblem = { title, description };
    await team.save();
    res.json({
      problemId: "",
      customProblem: team.customProblem,
      assignmentStatus: "submitted",
    });
  }),
);
api.get(
  "/participant/bidding",
  asyncRoute(async (req, res) => {
    const { team, domain } = await requireBiddingTeam(req);
    if (domain.openInnovation)
      throw fail(403, "Open Innovation teams submit their own problem statement instead.");
    const control = await biddingControl();
    const sessionGeneration = control.sessionGeneration || 0;
    let session = await BiddingSession.findOne({ teamId: team.id });
    if (session && (session.sessionGeneration || 0) !== sessionGeneration)
      session = null;
    if (!session && control.status === "active" && !control.statementsReleasedAt)
      session = await getOrCreateBiddingSession(
        team,
        null,
        sessionGeneration,
      );
    let changed = false;
    if (
      session &&
      control.status === "active" &&
      !control.statementsReleasedAt &&
      expireCurrentBiddingRound(session, Date.now())
    ) {
      session = await saveBiddingSession(session, session.version || 0);
      changed = true;
    }
    const ranking = await rankedBiddingTeams(
      team.domainId,
      control.rankings,
      sessionGeneration,
    );
    const problems = control.statementsReleasedAt
      ? (await resourceRows("problems"))
          .filter(
            (problem) =>
              problem.domainId === team.domainId &&
              problem.status === "published",
          )
          .map((problem) => ({
            id: problem.id,
            title: problem.title,
            description: problem.description || "",
            outcome: problem.outcome || "",
            constraints: problem.constraints || "",
            attachments: Array.isArray(problem.attachments)
              ? problem.attachments
              : [],
            capacity: Number.isInteger(problem.capacity)
              ? problem.capacity
              : null,
            remainingCapacity: Number.isInteger(problem.remainingCapacity)
              ? problem.remainingCapacity
              : null,
          }))
      : [];
    const pendingQueue = pendingSelectionQueue(ranking);
    const myQueueRank = pendingQueue.findIndex((entry) => entry.id === team.id);
    res.json({
      serverTime: Date.now(),
      domain: { id: domain._id, name: domain.name },
      control: {
        status: control.status,
        startedAt: control.startedAt,
        statementsReleasedAt: control.statementsReleasedAt,
      },
      session: biddingSessionForClient(session),
      roundAvailability: currentRoundAvailability(session),
      leaderboard: ranking.map((entry, index) => ({
        rank: index + 1,
        name: entry.name,
        started: entry.started,
        completed: entry.completed,
        totalBits: entry.totalBits,
        allocationStatus: entry.allocationStatus,
      })),
      queue: {
        rank: myQueueRank < 0 ? null : myQueueRank + 1,
        isNext: pendingQueue.length > 0 && pendingQueue[0].id === team.id,
        nextTeamName: pendingQueue.length ? pendingQueue[0].name : "",
        pendingTeams: pendingQueue.map((entry, index) => ({
          id: entry.id,
          name: entry.name,
          rank: index + 1,
          started: entry.started,
          completed: entry.completed,
          totalBits: entry.totalBits,
        })),
      },
      problems,
      changed,
    });
  }),
);
api.post(
  "/participant/bidding/round/start",
  asyncRoute(async (req, res) => {
    const { team, domain } = await requireBiddingTeam(req);
    if (domain.openInnovation)
      throw fail(403, "Open Innovation teams do not play the mathematical game.");
    const control = await biddingControl();
    if (control.status !== "active" || control.statementsReleasedAt)
      throw fail(409, "Bidding is not currently open.");
    let session = await getOrCreateBiddingSession(
      team,
      null,
      control.sessionGeneration || 0,
    );
    const expectedVersion = session.version || 0;
    const timestamp = Date.now();
    if (expireCurrentBiddingRound(session, timestamp)) {
      session = await saveBiddingSession(session, expectedVersion);
      return res.json({
        serverTime: Date.now(),
        session: biddingSessionForClient(session),
        roundAvailability: currentRoundAvailability(session),
      });
    }
    if (session.currentRound >= 5)
      throw fail(409, "All five rounds are complete.");
    const round = session.rounds[session.currentRound];
    if (round.startedAt)
      throw fail(409, "This round is already in progress.");
    const numberIndex = req.body.numberIndex;
    try {
      chooseStartingNumber(round, numberIndex, timestamp);
    } catch (error) {
      throw fail(422, error.message);
    }
    if (!session.startedAt) session.startedAt = new Date(timestamp);
    session = await saveBiddingSession(session, expectedVersion);
    res.json({
      serverTime: Date.now(),
      session: biddingSessionForClient(session),
      roundAvailability: currentRoundAvailability(session),
    });
  }),
);
api.post(
  "/participant/bidding/round/finish",
  asyncRoute(async (req, res) => {
    const { team, domain } = await requireBiddingTeam(req);
    if (domain.openInnovation)
      throw fail(403, "Open Innovation teams do not play the mathematical game.");
    const control = await biddingControl();
    if (control.status !== "active" || control.statementsReleasedAt)
      throw fail(409, "Bidding is not currently open.");
    const session = await BiddingSession.findOne({ teamId: team.id });
    if (
      !session ||
      (session.sessionGeneration || 0) !== (control.sessionGeneration || 0) ||
      session.currentRound >= 5
    )
      throw fail(409, "No active round is available to finish.");
    const expectedVersion = session.version || 0;
    const timestamp = Date.now();
    const round = session.rounds[session.currentRound];
    if (!round.startedAt || round.finishedAt)
      throw fail(409, "This round is not in progress.");
    if (expireRound(round, timestamp)) {
      finishBiddingRound(session, round.finishedAt || timestamp);
      const saved = await saveBiddingSession(session, expectedVersion);
      return res.json({
        serverTime: Date.now(),
        session: biddingSessionForClient(saved),
        roundAvailability: currentRoundAvailability(saved),
      });
    }
    if (!roundAvailability(round).canFinishEarly)
      throw fail(409, "At least one valid number and operator move remains.");
    round.finishedAt = new Date(timestamp);
    round.finishReason = "no-valid-moves";
    round.score = round.currentResult;
    finishBiddingRound(session, timestamp);
    const saved = await saveBiddingSession(session, expectedVersion);
    res.json({
      serverTime: Date.now(),
      session: biddingSessionForClient(saved),
      roundAvailability: currentRoundAvailability(saved),
    });
  }),
);
api.post(
  "/participant/bidding/move",
  asyncRoute(async (req, res) => {
    const { team, domain } = await requireBiddingTeam(req);
    if (domain.openInnovation)
      throw fail(403, "Open Innovation teams do not play the mathematical game.");
    const control = await biddingControl();
    if (control.status !== "active" || control.statementsReleasedAt)
      throw fail(409, "Bidding is not currently open.");
    let session = await BiddingSession.findOne({ teamId: team.id });
    if (
      !session ||
      (session.sessionGeneration || 0) !== (control.sessionGeneration || 0)
    )
      throw fail(409, "Start the current round before submitting a move.");
    const expectedVersion = session.version || 0;
    const timestamp = Date.now();
    if (expireCurrentBiddingRound(session, timestamp)) {
      await saveBiddingSession(session, expectedVersion);
      throw fail(409, "The round timer expired. Refresh to continue.");
    }
    if (session.currentRound >= 5)
      throw fail(409, "All five rounds are complete.");
    const round = session.rounds[session.currentRound];
    if (!round.startedAt)
      throw fail(409, "Choose a starting number before making a move.");
    try {
      applyMove(round, String(req.body.operator || ""), req.body.numberIndex, timestamp);
    } catch (error) {
      throw fail(422, error.message);
    }
    if (round.finishedAt) finishBiddingRound(session, timestamp);
    session = await saveBiddingSession(session, expectedVersion);
    res.json({
      serverTime: Date.now(),
      session: biddingSessionForClient(session),
      roundAvailability: currentRoundAvailability(session),
    });
  }),
);
api.post(
  "/participant/bidding/assign",
  asyncRoute(async (req, res) => {
    const { team, domain, email } = await requireBiddingTeam(req);
    if (domain.openInnovation)
      throw fail(403, "Open Innovation teams do not use problem allocation.");
    const control = await biddingControl();
    if (!control.statementsReleasedAt)
      throw fail(409, "Problem Statements have not been released.");
    const ranking = await rankedBiddingTeams(
      team.domainId,
      control.rankings,
      control.sessionGeneration || 0,
    );
    const pending = ranking.filter(
      (entry) => entry.allocationStatus === "pending" && !entry.problemId,
    );
    if (!pending.length || pending[0].id !== team.id)
      throw fail(409, "Wait until the team ahead of you completes its selection.");
    const problemId = String(req.body.problemId || "");
    if (!problemId) throw fail(422, "Choose a Problem Statement.");
    const assignedProblem = await withBiddingTransaction(async (mongoSession) => {
        const allocationControl = await BiddingControl.findOneAndUpdate(
          {
            _id: "main",
            status: "active",
            statementsReleasedAt: control.statementsReleasedAt,
            ...biddingGenerationFilter(
              "sessionGeneration",
              control.sessionGeneration || 0,
            ),
          },
          { $inc: { allocationVersion: 1 } },
          { new: true, session: mongoSession },
        ).lean();
        if (!allocationControl)
          throw fail(409, "Problem allocation changed. Refresh and retry.");
        const problem = await Resource.findOneAndUpdate(
          {
            bucket: "problems",
            id: problemId,
            "data.domainId": team.domainId,
            "data.status": "published",
            "data.remainingCapacity": { $gt: 0 },
          },
          { $inc: { "data.remainingCapacity": -1 } },
          { new: true, session: mongoSession },
        ).lean();
        if (!problem)
          throw fail(409, "That statement has no remaining capacity or is unavailable.");
        const assignedAt = now();
        const updatedTeam = await Team.findOneAndUpdate(
          {
            id: team.id,
            approvalStatus: "approved",
            domainId: team.domainId,
            problemId: { $in: ["", null] },
          },
          {
            $set: {
              problemId,
              customProblem: null,
              problemAssignment: { status: "assigned", assignedAt },
            },
          },
          { new: true, session: mongoSession },
        ).lean();
        if (!updatedTeam)
          throw fail(409, "Your team already has a saved problem assignment.");
        let session = await BiddingSession.findOne({ teamId: team.id }).session(
          mongoSession,
        );
        if (
          !session ||
          (session.sessionGeneration || 0) !==
            (control.sessionGeneration || 0)
        )
          session = await getOrCreateBiddingSession(
            team,
            mongoSession,
            control.sessionGeneration || 0,
          );
        const assignedSession = await BiddingSession.findOneAndUpdate(
          {
            teamId: team.id,
            allocationStatus: "pending",
            version: session.version || 0,
            ...biddingSessionGenerationFilter(
              control.sessionGeneration || 0,
            ),
          },
          {
            $set: {
              allocationStatus: "assigned",
              assignmentProblemId: problemId,
              assignedAt,
            },
            $inc: { version: 1 },
          },
          { new: true, session: mongoSession },
        ).lean();
        if (!assignedSession)
          throw fail(409, "Your assignment changed. Refresh and retry.");
        await recordBiddingAudit(
          {
            actor: email,
            action: "team-assigned-problem",
            teamId: team.id,
            domainId: team.domainId,
            problemId,
            detail: { title: problem.data.title },
          },
          mongoSession,
        );
        return {
          id: problem.id,
          title: problem.data.title,
          remainingCapacity: problem.data.remainingCapacity,
        };
    });
    res.json({ assigned: true, problem: assignedProblem });
  }),
);
api.put(
  "/participant/repo",
  asyncRoute(async (req, res) => {
    const session = await requireRole(req, "participant");
    const account = await Account.findOne({
      email: session.email,
      role: "participant",
    }).lean();
    const team =
      account &&
      (await Team.findOne({ id: account.ownerId, approvalStatus: "approved" }));
    if (!team)
      throw fail(403, "Only an approved team leader can connect a repository.");
    const { owner, repo } = githubCoordinates(req.body.url);
    const url = "https://github.com/" + owner + "/" + repo;
    await githubData(url);
    team.repoUrl = url;
    await team.save();
    res.json({ repoUrl: url });
  }),
);
api.get(
  "/participant/github",
  asyncRoute(async (req, res) => {
    const session = await requireRole(req, "participant");
    const account = await Account.findOne({
      email: session.email,
      role: "participant",
    }).lean();
    const team =
      account &&
      (await Team.findOne({
        id: account.ownerId,
        approvalStatus: "approved",
      }).lean());
    if (!team) throw fail(403, "Your team is not approved.");
    if (!team.repoUrl) return res.json({ connected: false });
    res.json(
      Object.assign(
        { connected: true, url: team.repoUrl },
        await githubData(team.repoUrl),
      ),
    );
  }),
);

api.get(
  "/executive/me",
  asyncRoute(async (req, res) => {
    const executive = await requireExecutive(req);
    const storedAssignments = executiveClubAssignments(executive);
    const designationIds = [
      ...new Set(
        storedAssignments
          .map((assignment) => assignment.designationId)
          .filter(Boolean),
      ),
    ];
    const [clubs, designations, committees, teams] = await Promise.all([
      Club.find({ _id: { $in: executiveClubIds(executive) } }).lean(),
      Promise.all(
        designationIds.map((id) => Designation.findById(id).lean()),
      ),
      Resource.find({
        bucket: "committees",
        "data.members.execId": executive.id,
      }).lean(),
      executive.isMentor
        ? Team.find({
            mentorExecId: executive.id,
            approvalStatus: "approved",
          })
            .sort({ name: 1 })
            .lean()
        : Promise.resolve([]),
    ]);
    const domains = await Domain.find({
      _id: { $in: [...new Set(teams.map((team) => team.domainId))] },
    }).lean();
    const domainNames = new Map(
      domains.map((domain) => [domain._id, domain.name]),
    );
    const problemIds = teams.map((team) => team.problemId).filter(Boolean);
    const problems = problemIds.length
      ? await Resource.find({
          bucket: "problems",
          id: { $in: problemIds },
        }).lean()
      : [];
    const problemTitles = new Map(
      problems.map((problem) => [problem.id, problem.data.title]),
    );
    const clubNames = new Map(clubs.map((club) => [club._id, club.name]));
    const designationNames = new Map(
      designations.filter(Boolean).map((designation) => [
        designation._id,
        designation.name,
      ]),
    );
    const clubAssignments = storedAssignments.map((assignment) => ({
      ...assignment,
      club: clubNames.get(assignment.clubId) || "",
      designation: designationNames.get(assignment.designationId) || "",
    }));
    const executiveClubs = clubAssignments
      .map((assignment) => assignment.club)
      .filter(Boolean);
    const firstAssignment = clubAssignments[0];
    res.json({
      executive: {
        id: executive.id,
        name: executive.name,
        email: executive.email,
        year: executive.year,
        section: executive.section,
        clubIds: executiveClubIds(executive),
        clubAssignments,
        designationId:
          (firstAssignment && firstAssignment.designationId) ||
          executive.designationId ||
          "",
        clubs: executiveClubs,
        club: executiveClubs.join(", "),
        designation:
          (firstAssignment && firstAssignment.designation) || "",
        linkedinUrl: executive.linkedinUrl || "",
      },
      committees: committees.map((row) => {
        const committee = row.data || {};
        const membership = (committee.members || []).find(
          (member) => member.execId === executive.id,
        );
        return {
          id: row.id,
          name: committee.name || "",
          description: committee.description || "",
          responsibilities: committee.responsibilities || "",
          role: (membership && membership.role) || "Executive Member",
        };
      }),
      teams: teams.map((team) => ({
        id: team.id,
        teamId: team.teamId || "",
        name: team.name,
        domain: domainNames.get(team.domainId) || "",
        problem:
          (team.problemId && problemTitles.get(team.problemId)) ||
          (team.customProblem && team.customProblem.title) ||
          "",
        repoUrl: team.repoUrl || "",
        members: (team.members || []).map((member) => ({
          name: member.name,
          email: member.email,
          phone: member.phone || "",
          college: member.college || "",
          department: member.department || "",
          year: member.year || "",
          role: member.role,
        })),
      })),
    });
  }),
);
api.put(
  "/executive/profile",
  asyncRoute(async (req, res) => {
    const executive = await requireExecutive(req);
    if (req.body.photo !== undefined)
      throw fail(422, "Executive profile photos are no longer supported.");
    const update = {};
    if (req.body.year !== undefined) {
      update.year = validateExecutiveYear(req.body.year);
    }
    if (req.body.clubAssignments !== undefined) {
      const submittedAssignments = req.body.clubAssignments;
      if (
        !Array.isArray(submittedAssignments) ||
        !submittedAssignments.length ||
        submittedAssignments.some(
          (assignment) =>
            !assignment ||
            typeof assignment.clubId !== "string" ||
            !assignment.clubId.trim() ||
            typeof assignment.designationId !== "string" ||
            !assignment.designationId.trim(),
        )
      )
        throw fail(422, "Choose a designation for each selected club.", {
          clubAssignments: "Select a club and its designation.",
        });
      const clubAssignments = submittedAssignments.map((assignment) => ({
        clubId: assignment.clubId.trim(),
        designationId: assignment.designationId.trim(),
      }));
      const clubIds = clubAssignments.map((assignment) => assignment.clubId);
      if (new Set(clubIds).size !== clubIds.length)
        throw fail(422, "Assign each club only once.", {
          clubAssignments: "Remove duplicate club assignments.",
        });
      const designationIds = [
        ...new Set(
          clubAssignments.map((assignment) => assignment.designationId),
        ),
      ];
      const [clubs, designations] = await Promise.all([
        Club.find({ _id: { $in: clubIds } }).lean(),
        Promise.all(
          designationIds.map((id) => Designation.findById(id).lean()),
        ),
      ]);
      if (clubs.length !== clubIds.length)
        throw fail(422, "Choose only valid clubs.", {
          clubAssignments: "One or more selected clubs no longer exist.",
        });
      if (designations.some((designation) => !designation))
        throw fail(422, "Choose a designation for each selected club.", {
          clubAssignments: "Select an available designation for each club.",
        });
      update.clubAssignments = clubAssignments;
      update.clubIds = clubIds;
      update.clubId = clubIds[0];
      update.designationId = clubAssignments[0].designationId;
    } else if (req.body.clubIds !== undefined) {
      if (
        !Array.isArray(req.body.clubIds) ||
        req.body.clubIds.length < 1 ||
        req.body.clubIds.some(
          (id) => typeof id !== "string" || !id.trim(),
        )
      )
        throw fail(422, "Choose one or more valid clubs.", {
          clubIds: "Select at least one valid club.",
        });
      const clubIds = [
        ...new Set(req.body.clubIds.map((id) => id.trim())),
      ];
      const clubs = await Club.find({ _id: { $in: clubIds } }).lean();
      if (clubs.length !== clubIds.length)
        throw fail(422, "Choose only valid clubs.", {
          clubIds: "One or more selected clubs no longer exist.",
        });
      update.clubIds = clubIds;
      update.clubId = clubIds[0];
    }
    if (
      req.body.clubAssignments === undefined &&
      req.body.designationId !== undefined
    ) {
      const designationId = String(req.body.designationId || "").trim();
      if (!designationId)
        throw fail(422, "Choose a valid designation.", {
          designationId: "Select an available designation.",
        });
      const designation = await Designation.findById(designationId).lean();
      if (!designation)
        throw fail(422, "Choose a valid designation.", {
          designationId: "Select an available designation.",
        });
      update.designationId = designationId;
    }
    if (
      req.body.clubAssignments === undefined &&
      (req.body.clubIds !== undefined || req.body.designationId !== undefined)
    ) {
      const clubIds = update.clubIds || executiveClubIds(executive);
      const designationId =
        update.designationId || executive.designationId || "";
      update.clubAssignments = clubIds.map((clubId) => ({
        clubId,
        designationId,
      }));
    }
    if (!Object.keys(update).length)
      throw fail(422, "Choose a profile update to save.");
    const updated = await Executive.findOneAndUpdate(
      { id: executive.id, status: "approved" },
      { $set: update },
      { new: true },
    ).lean();
    if (!updated) throw fail(404, "Executive profile not found.");
    res.json({
      year: updated.year,
      clubIds: executiveClubIds(updated),
      clubAssignments: executiveClubAssignments(updated),
      designationId:
        (executiveClubAssignments(updated)[0] || {}).designationId ||
        updated.designationId ||
        "",
    });
  }),
);
api.get(
  "/executive/github/:id",
  asyncRoute(async (req, res) => {
    const executive = await requireExecutive(req);
    if (!executive.isMentor) throw fail(403, "Mentor access is not enabled.");
    const team = await Team.findOne({
      id: req.params.id,
      mentorExecId: executive.id,
      approvalStatus: "approved",
    }).lean();
    if (!team) throw fail(404, "Mentored team not found.");
    if (!team.repoUrl) return res.json({ connected: false });
    res.json(
      Object.assign(
        { connected: true, url: team.repoUrl },
        await githubData(team.repoUrl),
      ),
    );
  }),
);

api.get(
  "/admin/stats",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const site = await siteValue();
    const edition = canonicalEdition(site.edition);
    const challenge = globalChallenge((edition && edition.cfg) || {});
    const [applications, pendingApproval, approved] = await Promise.all([
      Team.countDocuments(),
      Team.countDocuments({ approvalStatus: "pending" }),
      Team.countDocuments({ approvalStatus: "approved" }),
    ]);
    res.json({
      applications,
      pendingApproval,
      approved,
      pendingPayment: await Team.countDocuments({ paymentStatus: "pending" }),
      visitors: await SiteVisitor.countDocuments(),
      participants: (await Team.aggregate([
        { $unwind: "$members" },
        { $count: "count" },
      ]))[0]?.count || 0,
      activeChallenges: challenge.state === "running" ? approved : 0,
    });
  }),
);
api.get(
  "/admin/teams",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const cfgDoc = await Config.findOne({ key: "site" }).lean();
    const cfg =
      (cfgDoc && cfgDoc.value.edition && cfgDoc.value.edition.cfg) || {};
    const { limit, offset } = parsePagination(req.query);
    const [teams, total] = await Promise.all([
      Team.find().sort({ createdAt: -1 }).skip(offset).limit(limit).lean(),
      Team.countDocuments(),
    ]);
    const domainIds = [...new Set(teams.map((team) => team.domainId).filter(Boolean))];
    const domains = domainIds.length
      ? await Domain.find({ _id: { $in: domainIds } })
          .select("_id name")
          .lean()
      : [];
    const domainNames = new Map(
      domains.map((domain) => [domain._id, domain.name]),
    );
    res.set("X-Total-Count", String(total));
    res.set("X-Pagination-Limit", String(limit));
    res.set("X-Pagination-Offset", String(offset));
    const challenge = globalChallenge(cfg);
    res.json(
      teams.map((team) => {
        const payment =
          team.payment && team.payment.screenshot
            ? Object.assign({}, team.payment, {
                screenshot: {
                  name: team.payment.screenshot.name,
                  size: team.payment.screenshot.size,
                  type: team.payment.screenshot.type,
                },
              })
            : team.payment;
        return Object.assign({}, team, {
          payment,
          fee: team.size * REGISTRATION_FEE,
          domainName: domainNames.get(team.domainId) || "Domain unavailable",
          challengeState: challenge.state,
        });
      }),
    );
  }),
);
api.get(
  "/admin/teams/:id/payment-proof",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const team = await Team.findOne({ id: req.params.id })
      .select("payment.screenshot")
      .lean();
    const screenshot = team && team.payment && team.payment.screenshot;
    if (!screenshot || !screenshot.dataUrl)
      throw fail(404, "Payment screenshot not found.");
    res.json({
      dataUrl: screenshot.dataUrl,
      name: screenshot.name,
      type: screenshot.type,
    });
  }),
);
api.post(
  "/admin/teams/:id/payment",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const team = await Team.findOne({ id: req.params.id });
    if (!team) throw fail(404, "Team not found.");
    if (!["verified", "rejected", "pending"].includes(req.body.status))
      throw fail(400, "Invalid payment status.");
    team.paymentStatus = req.body.status;
    await team.save();
    res.json(team);
  }),
);
api.post(
  "/admin/teams/:id/approval",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const team = await Team.findOne({ id: req.params.id });
    if (!team) throw fail(404, "Team not found.");
    const status = req.body.status;
    if (!["approved", "rejected", "correction", "pending"].includes(status))
      throw fail(400, "Invalid approval status.");
    if (
      ["rejected", "correction"].includes(status) &&
      !String(req.body.reason || "").trim()
    )
      throw fail(422, "A reason is required.");
    const mentor = status === "approved" ? validateMentor(req.body.mentor) : null;
    const previousStatus = team.approvalStatus;
    const wasRejected = previousStatus === "rejected";
    const cfgDoc = await Config.findOne({ key: "site" }).lean();
    const settings = (cfgDoc && cfgDoc.value) || {};
    const cfg = (settings.edition && settings.edition.cfg) || {};
    if (status === "approved") {
      const registration =
        (settings.content && settings.content.registration) ||
        settings.registration ||
        {};
      const mustVerifyPayment =
        registration.requirePaymentBeforeApproval !== false;
      if (
        mustVerifyPayment &&
        !["verified", "not_required"].includes(team.paymentStatus)
      )
        throw fail(409, "Verify the payment before approving this team.");
    }
    let reservationHeld = false;
    if (wasRejected && status !== "rejected") {
      await reserveDomainTeam(team.domainId);
      reservationHeld = true;
    } else if (!wasRejected && status === "rejected") {
      await ensureDomainReservationsInitialized(
        await Domain.findById(team.domainId).lean(),
      );
    }
    const update = { approvalStatus: status };
    if (mentor) update.mentor = mentor;
    if (status === "rejected") update.rejectionReason = req.body.reason;
    if (team.teamId) update.teamId = team.teamId;
    const filter = Object.assign(
      { id: team.id },
      previousStatus == null || previousStatus === "pending"
        ? {
            $or: [
              { approvalStatus: "pending" },
              { approvalStatus: { $exists: false } },
              { approvalStatus: null },
            ],
          }
        : { approvalStatus: previousStatus },
    );
    const updatedTeam = await Team.findOneAndUpdate(
      filter,
      { $set: update },
      { new: true, runValidators: true },
    ).lean();
    if (!updatedTeam) {
      if (reservationHeld) await releaseDomainTeam(team.domainId);
      throw fail(409, "The team status changed. Refresh and try again.");
    }
    if (!wasRejected && status === "rejected")
      await releaseDomainTeam(team.domainId);
    res.json(publicTeam(updatedTeam));
  }),
);
api.delete(
  "/admin/teams/:id",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const existing = await Team.findOne({ id: req.params.id }).lean();
    if (!existing) throw fail(404, "Team not found.");
    if (existing.domainId && existing.approvalStatus !== "rejected")
      await ensureDomainReservationsInitialized(
        await Domain.findById(existing.domainId).lean(),
      );
    const team = await Team.findOneAndDelete({ id: req.params.id }).lean();
    if (!team) throw fail(404, "Team not found.");
    const emails = [
      ...new Set(
        (team.members || [])
          .map((member) => String(member.email || "").toLowerCase())
          .filter(Boolean),
      ),
    ];
    await Promise.all([
      Account.deleteMany({
        $or: [{ ownerId: team.id }, { email: { $in: emails } }],
      }),
      Session.deleteMany({ email: { $in: emails } }),
      Otp.deleteMany({ email: { $in: emails } }),
      Verification.deleteMany({ email: { $in: emails } }),
      TeamReview.deleteMany({ teamId: team.id }),
      RepositoryAnalysis.deleteMany({ teamId: team.id }),
    ]);
    if (team.domainId && team.approvalStatus !== "rejected")
      await releaseDomainTeam(team.domainId);
    res.json({ deleted: true });
  }),
);
api.get(
  "/admin/executives",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const { limit, offset } = parsePagination(req.query);
    const [items, total] = await Promise.all([
      Executive.find().sort({ createdAt: -1 }).skip(offset).limit(limit).lean(),
      Executive.countDocuments(),
    ]);
    res.set("X-Total-Count", String(total));
    res.set("X-Pagination-Limit", String(limit));
    res.set("X-Pagination-Offset", String(offset));
    res.json(items);
  }),
);
api.put(
  "/admin/executives/:id/placement",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const rowId = String(req.body.rowId || "");
    const place = Number(req.body.place);
    if (!rowId || !Number.isInteger(place) || place < 1)
      throw fail(422, "Choose a display row and a positive whole-number place.");
    const [row, executives] = await Promise.all([
      Resource.findOne({ bucket: "executive-rows", id: rowId }).lean(),
      Executive.find().sort({ rowId: 1, order: 1, createdAt: 1 }).lean(),
    ]);
    if (!row) throw fail(404, "Display row not found.");
    const current = executives.find((item) => item.id === req.params.id);
    if (!current) throw fail(404, "Executive application not found.");

    const sourceRowId = current.rowId;
    const source = executives.filter(
      (item) => item.rowId === sourceRowId && item.id !== current.id,
    );
    const destination =
      sourceRowId === rowId
        ? source
        : executives.filter((item) => item.rowId === rowId);
    if (place > destination.length + 1)
      throw fail(
        422,
        "Choose a place from 1 to " + (destination.length + 1) + ".",
      );
    destination.splice(place - 1, 0, current);
    const updates = new Map();
    if (sourceRowId && sourceRowId !== rowId) {
      source.forEach((item, index) =>
        updates.set(item.id, { rowId: sourceRowId, order: index + 1 }),
      );
    }
    destination.forEach((item, index) =>
      updates.set(item.id, { rowId, order: index + 1 }),
    );
    await Executive.bulkWrite(
      Array.from(updates, ([id, placement]) => ({
        updateOne: {
          filter: { id },
          update: { $set: placement },
        },
      })),
    );
    res.json(await Executive.findOne({ id: current.id }).lean());
  }),
);
api.put(
  "/admin/executives/:id",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    if (req.body.photo !== undefined)
      throw fail(422, "Executive profile photos are no longer supported.");
    const current = await Executive.findOne({ id: req.params.id }).lean();
    if (!current) throw fail(404, "Executive application not found.");
    if (req.body.status === "approved" && !current.rowId)
      throw fail(
        409,
        "Assign this executive a public display row and place before approving.",
      );
    const update = {};
    if (req.body.name !== undefined) {
      const name = String(req.body.name || "").trim();
      if (!name)
        throw fail(422, "Enter the executive's name.", {
          name: "Required",
        });
      update.name = name.toUpperCase();
    }
    if (req.body.email !== undefined) {
      const email = String(req.body.email || "").trim().toLowerCase();
      validateEmail(email);
      update.email = email;
    }
    if (req.body.year !== undefined) {
      update.year = validateExecutiveYear(req.body.year);
    }
    if (req.body.section !== undefined) {
      const section = String(req.body.section || "").trim();
      if (section.length > 6)
        throw fail(422, "Enter a valid section.", {
          section: "Enter a section of up to 6 characters.",
        });
      update.section = section;
    }
    if (req.body.clubAssignments !== undefined) {
      const submittedAssignments = req.body.clubAssignments;
      if (
        !Array.isArray(submittedAssignments) ||
        !submittedAssignments.length ||
        submittedAssignments.some(
          (assignment) =>
            !assignment ||
            typeof assignment.clubId !== "string" ||
            !assignment.clubId.trim() ||
            typeof assignment.designationId !== "string" ||
            !assignment.designationId.trim(),
        )
      )
        throw fail(422, "Choose a designation for each selected club.", {
          clubAssignments: "Select a club and its designation.",
        });
      const clubAssignments = submittedAssignments.map((assignment) => ({
        clubId: assignment.clubId.trim(),
        designationId: assignment.designationId.trim(),
      }));
      const clubIds = clubAssignments.map((assignment) => assignment.clubId);
      if (new Set(clubIds).size !== clubIds.length)
        throw fail(422, "Assign each club only once.", {
          clubAssignments: "Remove duplicate club assignments.",
        });
      const designationIds = [
        ...new Set(
          clubAssignments.map((assignment) => assignment.designationId),
        ),
      ];
      const [clubs, designations] = await Promise.all([
        Club.find({ _id: { $in: clubIds } }).lean(),
        Promise.all(
          designationIds.map((id) => Designation.findById(id).lean()),
        ),
      ]);
      if (clubs.length !== clubIds.length)
        throw fail(422, "Choose only valid clubs.", {
          clubAssignments: "One or more selected clubs no longer exist.",
        });
      if (designations.some((designation) => !designation))
        throw fail(422, "Choose a designation for each club.", {
          clubAssignments: "Select an available designation for each club.",
        });
      update.clubAssignments = clubAssignments;
      update.clubIds = clubIds;
      update.clubId = clubIds[0];
      update.designationId = clubAssignments[0].designationId;
    } else if (
      req.body.clubIds !== undefined ||
      req.body.clubId !== undefined ||
      req.body.designationId !== undefined
    ) {
      const submittedClubIds =
        req.body.clubIds !== undefined
          ? req.body.clubIds
          : req.body.clubId !== undefined
            ? [req.body.clubId]
            : executiveClubIds(current);
      if (
        !Array.isArray(submittedClubIds) ||
        !submittedClubIds.length ||
        submittedClubIds.some(
          (id) => typeof id !== "string" || !id.trim(),
        )
      )
        throw fail(422, "Choose one or more valid clubs.", {
          clubId: "Select at least one valid club.",
        });
      const clubIds = [...new Set(submittedClubIds.map((id) => id.trim()))];
      const designationId = String(
        req.body.designationId ||
          (executiveClubAssignments(current)[0] || {}).designationId ||
          "",
      ).trim();
      if (!designationId)
        throw fail(422, "Choose a valid designation.", {
          designationId: "Select an available designation.",
        });
      const [clubs, designation] = await Promise.all([
        Club.find({ _id: { $in: clubIds } }).lean(),
        Designation.findById(designationId).lean(),
      ]);
      if (clubs.length !== clubIds.length || !designation) {
        const fields = {};
        if (clubs.length !== clubIds.length)
          fields.clubId = "One or more selected clubs no longer exist.";
        if (!designation)
          fields.designationId = "Select an available designation.";
        throw fail(422, "Choose valid clubs and a designation.", fields);
      }
      update.clubAssignments = clubIds.map((clubId) => ({
        clubId,
        designationId,
      }));
      update.clubIds = clubIds;
      update.clubId = clubIds[0];
      update.designationId = designationId;
    }
    if (req.body.status !== undefined) {
      if (!["pending", "approved", "rejected"].includes(req.body.status))
        throw fail(422, "Choose a valid application status.");
      update.status = req.body.status;
    }
    ["visible", "isMentor"].forEach((key) => {
      if (req.body[key] !== undefined) {
        if (typeof req.body[key] !== "boolean")
          throw fail(422, "Choose a valid value for " + key + ".");
        update[key] = req.body[key];
      }
    });
    if (req.body.order !== undefined) {
      const order = Number(req.body.order);
      if (!Number.isInteger(order) || order < 1)
        throw fail(422, "Choose a positive whole-number order.");
      update.order = order;
    }
    if (req.body.linkedinUrl !== undefined)
      update.linkedinUrl = normalizeLinkedinUrl(req.body.linkedinUrl);
    if (!Object.keys(update).length)
      throw fail(422, "Choose an executive value to update.");

    const emailChanged =
      update.email !== undefined && update.email !== current.email;
    if (emailChanged) {
      const [existingExecutive, existingAccount, ownedAccount] =
        await Promise.all([
          Executive.findOne({
            email: update.email,
            id: { $ne: current.id },
          }).lean(),
          Account.findOne({ email: update.email }).lean(),
          Account.findOne({
            ownerId: current.id,
            role: "executive",
          }).lean(),
        ]);
      if (
        existingExecutive ||
        (existingAccount && existingAccount.ownerId !== current.id)
      )
        throw fail(409, "That email address is already in use.", {
          email: "Choose another email address.",
        });
      if (!ownedAccount)
        throw fail(409, "The executive account could not be found.");
      try {
        const accountUpdate = await Account.updateOne(
          { ownerId: current.id, role: "executive" },
          { $set: { email: update.email } },
        );
        if (!accountUpdate.matchedCount)
          throw fail(409, "The executive account could not be found.");
      } catch (error) {
        if (error.status) throw error;
        if (error.code === 11000)
          throw fail(409, "That email address is already in use.", {
            email: "Choose another email address.",
          });
        throw error;
      }
    }

    let executive;
    try {
      executive = await Executive.findOneAndUpdate(
        { id: req.params.id },
        { $set: update },
        { new: true },
      ).lean();
    } catch (error) {
      if (emailChanged)
        await Account.updateOne(
          { ownerId: current.id, role: "executive" },
          { $set: { email: current.email } },
        );
      if (error.code === 11000)
        throw fail(409, "That email address is already in use.", {
          email: "Choose another email address.",
        });
      throw error;
    }
    if (!executive) {
      if (emailChanged)
        await Account.updateOne(
          { ownerId: current.id, role: "executive" },
          { $set: { email: current.email } },
        );
      throw fail(404, "Executive application not found.");
    }
    if (emailChanged)
      await Session.updateMany(
        { email: current.email, role: "executive" },
        { $set: { email: update.email } },
      );
    res.json(executive);
  }),
);
api.delete(
  "/admin/executives/:id",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const executive = await Executive.findOne({ id: req.params.id }).lean();
    if (!executive) throw fail(404, "Executive application not found.");
    const email = String(executive.email || "").toLowerCase();
    await Promise.all([
      Account.deleteMany({
        $or: [
          { ownerId: executive.id },
          { email },
        ],
      }),
      Session.deleteMany({ email }),
      Otp.deleteMany({ email }),
      Verification.deleteMany({ email }),
      Team.collection.updateMany(
        { mentorExecId: executive.id },
        { $unset: { mentorExecId: "" } },
      ),
      Resource.collection.updateMany(
        { bucket: "committees" },
        { $pull: { "data.members": { execId: executive.id } } },
      ),
    ]);
    await Executive.deleteOne({ id: executive.id });
    res.json({ deleted: true });
  }),
);
api.get(
  "/admin/github-monitor",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const { limit, offset } = parsePagination(req.query);
    const [teams, total] = await Promise.all([
      Team.find()
        .select({
          id: 1,
          name: 1,
          domainId: 1,
          repoUrl: 1,
          approvalStatus: 1,
          createdAt: 1,
        })
        .sort({ createdAt: -1 })
        .skip(offset)
        .limit(limit)
        .lean(),
      Team.countDocuments(),
    ]);
    const teamIds = teams.map((team) => team.id);
    const analyses = teamIds.length
      ? await RepositoryAnalysis.find({ teamId: { $in: teamIds } })
          .select({ teamId: 1, repoUrl: 1, report: 1, updatedAt: 1 })
          .lean()
      : [];
    const analysisByTeam = new Map(
      analyses.map((analysis) => [analysis.teamId, analysis]),
    );
    res.json({
      total,
      teams: teams.map((team) => {
        const analysis = analysisByTeam.get(team.id);
        return {
          id: team.id,
          name: team.name,
          domainId: team.domainId,
          repoUrl: team.repoUrl || "",
          approvalStatus: team.approvalStatus,
          analysis:
            analysis && analysis.repoUrl === team.repoUrl
              ? analysis.report
              : null,
        };
      }),
    });
  }),
);
api.get(
  "/admin/github/:id",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const team = await Team.findOne({ id: req.params.id }).lean();
    if (!team) throw fail(404, "Team not found.");
    if (!team.repoUrl) return res.json({ connected: false, analysis: null });
    const [repository, savedAnalysis] = await Promise.all([
      githubData(team.repoUrl),
      RepositoryAnalysis.findOne({
        teamId: team.id,
        repoUrl: team.repoUrl,
      }).lean(),
    ]);
    res.json(
      Object.assign(
        {
          connected: true,
          url: team.repoUrl,
          analysis: savedAnalysis ? savedAnalysis.report : null,
        },
        repository,
      ),
    );
  }),
);
api.post(
  "/admin/github/:id/analyze",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const team = await Team.findOne({ id: req.params.id }).lean();
    if (!team) throw fail(404, "Team not found.");
    if (!team.repoUrl)
      throw fail(409, "Connect a public GitHub repository before analysis.");
    const repository = await githubData(team.repoUrl);
    const treeData = await githubTree(
      team.repoUrl,
      repository.repo.defaultBranch,
    );
    const fingerprints = codeFingerprints(treeData.tree);
    const [connectedTeams, storedAnalyses] = await Promise.all([
      Team.find({
        id: { $ne: team.id },
        repoUrl: { $type: "string", $ne: "" },
      })
        .select({ id: 1, name: 1, repoUrl: 1 })
        .limit(200)
        .lean(),
      RepositoryAnalysis.find({ teamId: { $ne: team.id } })
        .select({ teamId: 1, repoUrl: 1, fingerprints: 1 })
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean(),
    ]);
    const connectedById = new Map(
      connectedTeams.map((item) => [item.id, item]),
    );
    const comparisons = storedAnalyses
      .filter(
        (analysis) =>
          connectedById.has(analysis.teamId) &&
          connectedById.get(analysis.teamId).repoUrl === analysis.repoUrl,
      )
      .map((analysis) => ({
        teamId: analysis.teamId,
        teamName: connectedById.get(analysis.teamId).name,
        fingerprints: analysis.fingerprints || [],
      }));
    const exactMatches = exactCodeMatches(fingerprints, comparisons);
    const evidence = {
      repository: Object.assign(
        repositoryStructureSignals(
          repository.repo,
          repository.commits,
          treeData.tree,
        ),
        { treeTruncated: treeData.truncated },
      ),
      comparison: {
        scannedRepositoryCount: comparisons.length,
        connectedRepositoryCount: connectedTeams.length,
        exactMatchTeamCount: exactMatches.length,
        exactMatchFileCount: exactMatches.reduce(
          (total, match) => total + match.fileCount,
          0,
        ),
      },
    };
    const report = Object.assign(await groqRepositoryAnalysis(evidence), {
      analyzedAt: now(),
      comparisonCoverage: {
        scannedRepositories: comparisons.length,
        connectedRepositories: connectedTeams.length,
        unscannedRepositories: Math.max(
          0,
          connectedTeams.length - comparisons.length,
        ),
      },
      exactMatches,
      limitations: [
        "The AI receives repository structure and aggregate activity signals only; source code, README contents, team names, usernames, and commit messages are not sent.",
        "Exact matching source-file hashes are only review leads, not proof of plagiarism. AI-generated code authorship cannot be reliably determined.",
        "Cross-team matching covers only other repositories that have already been analyzed and whose repository URL has not changed.",
        treeData.truncated
          ? "GitHub truncated the repository file tree, so some files may be missing from the structural and exact-match analysis."
          : "Repository tree and commit metadata do not establish software quality, functionality, or individual contribution.",
      ],
    });
    await RepositoryAnalysis.findOneAndUpdate(
      { teamId: team.id },
      {
        $set: {
          repoUrl: team.repoUrl,
          report,
          fingerprints,
          updatedAt: report.analyzedAt,
        },
      },
      { upsert: true, new: true, runValidators: true },
    );
    res.json(report);
  }),
);
api.get(
  "/admin/review-forms",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const { limit, offset } = parsePagination(req.query);
    const [forms, formTotal, teamCount, reviewCounts] = await Promise.all([
      ReviewForm.find()
        .sort({ createdAt: -1 })
        .skip(offset)
        .limit(limit)
        .lean(),
      ReviewForm.countDocuments(),
      Team.countDocuments({ approvalStatus: "approved" }),
      TeamReview.aggregate([
        {
          $group: {
            _id: "$formId",
            reviewCount: { $sum: 1 },
          },
        },
      ]),
    ]);
    res.set("X-Total-Count", String(formTotal));
    res.set("X-Pagination-Limit", String(limit));
    res.set("X-Pagination-Offset", String(offset));
    const counts = new Map(reviewCounts.map((item) => [item._id, item]));
    res.json(
      forms.map((form) =>
        Object.assign({}, form, {
          teamCount,
          reviewCount: (counts.get(form.id) || {}).reviewCount || 0,
        }),
      ),
    );
  }),
);
api.post(
  "/admin/review-forms",
  asyncRoute(async (req, res) => {
    const session = await requireRole(req, "admin");
    const data = reviewFormData(req.body, null);
    const form = await ReviewForm.create(
      Object.assign({ id: randomId("reviewform"), createdBy: session.email }, data),
    );
    res.status(201).json(form);
  }),
);
api.put(
  "/admin/review-forms/:id",
  asyncRoute(async (req, res) => {
    const session = await requireRole(req, "admin");
    const form = await ReviewForm.findOne({ id: req.params.id });
    if (!form) throw fail(404, "Review form not found.");
    const data = reviewFormData(req.body, form);
    const reviewExists = await TeamReview.exists({ formId: form.id });
    if (
      reviewExists &&
      JSON.stringify(
        form.criteria.map(({ id, label, maxScore }) => ({ id, label, maxScore })),
      ) !== JSON.stringify(data.criteria)
    )
      throw fail(
        409,
        "Criteria cannot be changed after reviews have started. Create a new review form instead.",
      );
    form.title = data.title;
    form.criteria = data.criteria;
    form.updatedAt = now();
    form.createdBy = form.createdBy || session.email;
    await form.save();
    res.json(form);
  }),
);
api.get(
  "/admin/review-forms/:id/teams",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const form = await ReviewForm.findOne({ id: req.params.id }).lean();
    if (!form) throw fail(404, "Review form not found.");
    const { limit, offset } = parsePagination(req.query);
    const [teams, teamTotal, reviews] = await Promise.all([
      Team.find({ approvalStatus: "approved" })
        .sort({ name: 1 })
        .skip(offset)
        .limit(limit)
        .lean(),
      Team.countDocuments({ approvalStatus: "approved" }),
      TeamReview.find({ formId: form.id }).lean(),
    ]);
    res.set("X-Total-Count", String(teamTotal));
    res.set("X-Pagination-Limit", String(limit));
    res.set("X-Pagination-Offset", String(offset));
    const reviewsByTeam = new Map(reviews.map((review) => [review.teamId, review]));
    res.json({
      form,
      teams: teams.map((team) => {
        const leader = team.members.find((member) => member.role === "leader") || {};
        return {
          id: team.id,
          name: team.name,
          teamId: team.teamId,
          repoUrl: team.repoUrl,
          leader: { name: leader.name || "", email: leader.email || "" },
          review: reviewsByTeam.get(team.id) || null,
        };
      }),
    });
  }),
);
api.put(
  "/admin/review-forms/:id/teams/:teamId",
  asyncRoute(async (req, res) => {
    const session = await requireRole(req, "admin");
    const [form, team] = await Promise.all([
      ReviewForm.findOne({ id: req.params.id }).lean(),
      Team.findOne({ id: req.params.teamId, approvalStatus: "approved" }).lean(),
    ]);
    if (!form) throw fail(404, "Review form not found.");
    if (!team) throw fail(404, "Approved team not found.");
    const scores = reviewScores(form, req.body.scores, false);
    const reviewerNotes = String(req.body.reviewerNotes || "").trim();
    if (reviewerNotes.length > 3000)
      throw fail(422, "Reviewer notes must be 3,000 characters or fewer.");
    const timestamp = now();
    const review = await TeamReview.findOneAndUpdate(
      { formId: form.id, teamId: team.id },
      {
        $set: {
          formTitle: form.title,
          scores,
          reviewerNotes,
          updatedBy: session.email,
          updatedAt: timestamp,
        },
        $setOnInsert: {
          id: randomId("review"),
          createdAt: timestamp,
        },
      },
      { new: true, upsert: true, runValidators: true },
    ).lean();
    res.json(review);
  }),
);
api.get(
  "/admin/audit",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const { limit, offset } = parsePagination(req.query);
    const [entries, total] = await Promise.all([
      AuditEntry.find()
        .sort({ at: -1 })
        .skip(offset)
        .limit(limit)
        .lean(),
      AuditEntry.countDocuments(),
    ]);
    res.set("X-Total-Count", String(total));
    res.set("X-Pagination-Limit", String(limit));
    res.set("X-Pagination-Offset", String(offset));
    res.json(entries);
  }),
);
api.get(
  "/admin/event",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const site = await siteValue(),
      edition = canonicalEdition(site.edition);
    if (!edition) throw fail(503, "Event settings are not configured.");
    res.json(edition);
  }),
);
api.put(
  "/admin/event",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const site = await siteValue();
    if (!site.edition)
      throw fail(503, "Event settings are not configured.");
    site.edition.cfg = Object.assign({}, site.edition.cfg, req.body.cfg || {});
    const year = Number(site.edition.cfg.edition);
    if (!Number.isInteger(year) || year < 2027 || year > 9999)
      throw fail(422, "Enter a valid KQuest edition year.", {
        edition: "Enter a year from 2027 onwards.",
      });
    site.edition.cfg.eventName = "KQuest";
    site.edition.cfg.eventShortName = "KQuest";
    site.edition.cfg.edition = String(year);
    site.edition.cfg.registrationFee = REGISTRATION_FEE;
    delete site.edition.cfg.registrationWithFoodFee;
    delete site.edition.cfg.registrationWithoutFoodFee;
    delete site.edition.cfg.tagline;
    delete site.edition.cfg.eventLogo;
    delete site.edition.cfg.heroHeadline;
    delete site.edition.cfg.heroCTA;
    delete site.edition.cfg.secondaryCTA;
    await Config.updateOne({ key: "site" }, { $set: { value: site } });
    res.json(site.edition);
  }),
);
api.get(
  "/admin/bidding",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const control = await biddingControl();
    const [domains, teams, sessions, problems, audit] = await Promise.all([
      Domain.find().sort({ order: 1 }).lean(),
      Team.find({ approvalStatus: "approved" })
        .select({ id: 1, name: 1, domainId: 1, problemId: 1, problemAssignment: 1 })
        .sort({ name: 1 })
        .lean(),
      BiddingSession.find({
        ...biddingSessionGenerationFilter(control.sessionGeneration || 0),
      }).lean(),
      resourceRows("problems"),
      BiddingAudit.find().sort({ at: -1 }).limit(50).lean(),
    ]);
    const sessionByTeam = new Map(sessions.map((session) => [session.teamId, session]));
    const domainRows = await Promise.all(
      domains.map(async (domain) => {
        const ranking = domain.openInnovation
          ? []
          : await rankedBiddingTeams(
              domain._id,
              control.rankings,
              control.sessionGeneration || 0,
            );
        const ordered = new Map(ranking.map((team, index) => [team.id, index + 1]));
        return {
          id: domain._id,
          name: domain.name,
          openInnovation: !!domain.openInnovation,
          teams: teams
            .filter((team) => team.domainId === domain._id)
            .map((team) => {
              const session = sessionByTeam.get(team.id);
              return {
                id: team.id,
                name: team.name,
                rank: ordered.get(team.id) || null,
                started: !!(session && session.startedAt),
                currentRound: session ? Math.min((session.currentRound || 0) + 1, 5) : 1,
                completedRounds: session
                  ? session.rounds.filter((round) => round.score !== null).length
                  : 0,
                totalBits: session ? sessionBits(session) : null,
                finalScore: session ? session.finalScore : null,
                completed: !!(session && session.currentRound >= 5),
                allocationStatus: session
                  ? session.allocationStatus || "pending"
                  : "pending",
                problemId: team.problemId || "",
              };
            }),
        };
      }),
    );
    res.json({
      control: {
        status: control.status,
        startedAt: control.startedAt,
        startedBy: control.startedBy,
        statementsReleasedAt: control.statementsReleasedAt,
        statementsReleasedBy: control.statementsReleasedBy,
      },
      domains: domainRows,
      problems: problems.map((problem) => ({
        id: problem.id,
        title: problem.title,
        domainId: problem.domainId,
        status: problem.status,
        capacity: Number.isInteger(problem.capacity) ? problem.capacity : null,
        remainingCapacity: Number.isInteger(problem.remainingCapacity)
          ? problem.remainingCapacity
          : null,
      })),
      audit,
    });
  }),
);
api.post(
  "/admin/bidding/reset",
  asyncRoute(async (req, res) => {
    const admin = await requireRole(req, "admin");
    await biddingControl();
    const timestamp = now();
    const result = await withBiddingTransaction(async (mongoSession) => {
      const current = await BiddingControl.findById("main")
        .session(mongoSession)
        .lean();
      if (!current || (current.status !== "active" && !current.statementsReleasedAt))
        throw fail(409, "There is no active bidding session to reset.");

      const assignedTeams = await Team.find({
        approvalStatus: "approved",
        "problemAssignment.status": "assigned",
      })
        .select({ id: 1, problemId: 1 })
        .session(mongoSession)
        .lean();
      const problemIds = [
        ...new Set(assignedTeams.map((team) => team.problemId).filter(Boolean)),
      ];
      for (const problemId of problemIds) {
        const problem = await Resource.findOne({
          bucket: "problems",
          id: problemId,
        })
          .session(mongoSession)
          .lean();
        if (
          !problem ||
          !problem.data ||
          !Number.isSafeInteger(problem.data.capacity)
        )
          throw fail(409, "Cannot reset because an assigned Problem Statement or its capacity is unavailable.");
        const otherAssignments = await Team.countDocuments({
          approvalStatus: "approved",
          problemId,
          "problemAssignment.status": { $ne: "assigned" },
        }).session(mongoSession);
        if (otherAssignments > problem.data.capacity)
          throw fail(409, "Cannot reset because remaining Problem Statement capacity is inconsistent.");
        const remainingCapacity = problem.data.capacity - otherAssignments;
        await Resource.updateOne(
          { bucket: "problems", id: problemId },
          { $set: { "data.remainingCapacity": remainingCapacity } },
          { session: mongoSession },
        );
      }

      if (assignedTeams.length) {
        await Team.updateMany(
          {
            id: { $in: assignedTeams.map((team) => team.id) },
            "problemAssignment.status": "assigned",
          },
          {
            $set: {
              problemId: "",
              customProblem: null,
              problemAssignment: null,
            },
          },
          { session: mongoSession },
        );
      }
      const deletedSessions = await BiddingSession.deleteMany(
        {},
        { session: mongoSession },
      );
      const updatedControl = await BiddingControl.findOneAndUpdate(
        {
          _id: "main",
          status: current.status,
          startedAt: current.startedAt,
          statementsReleasedAt: current.statementsReleasedAt,
          ...biddingGenerationFilter(
            "sessionGeneration",
            current.sessionGeneration || 0,
          ),
        },
        {
          $set: {
            status: "idle",
            startedAt: null,
            startedBy: "",
            statementsReleasedAt: null,
            statementsReleasedBy: "",
            rankings: {},
            allocationVersion: (current.allocationVersion || 0) + 1,
            sessionGeneration: (current.sessionGeneration || 0) + 1,
          },
        },
        { new: true, session: mongoSession },
      ).lean();
      if (!updatedControl)
        throw fail(409, "Bidding state changed while resetting. Refresh and retry.");

      await recordBiddingAudit(
        {
          actor: admin.email,
          action: "bidding-reset",
          detail: {
            resetAt: timestamp,
            progressCleared: true,
            sessionsDeleted: deletedSessions.deletedCount,
            assignmentsRemoved: assignedTeams.length,
            capacitiesRestored: problemIds.length,
          },
        },
        mongoSession,
      );
      return {
        sessionsDeleted: deletedSessions.deletedCount,
        assignmentsRemoved: assignedTeams.length,
        capacitiesRestored: problemIds.length,
      };
    });
    res.json(result);
  }),
);
api.post(
  "/admin/bidding/start",
  asyncRoute(async (req, res) => {
    const admin = await requireRole(req, "admin");
    const current = await biddingControl();
    if (current.status !== "idle" || current.statementsReleasedAt)
      throw fail(409, "Bidding has already started or is released.");
    const timestamp = now();
    const control = await withBiddingTransaction(async (mongoSession) => {
      const updated = await BiddingControl.findOneAndUpdate(
        { _id: "main", status: "idle", statementsReleasedAt: null },
        {
          $set: {
            status: "active",
            startedAt: timestamp,
            startedBy: admin.email,
          },
        },
        { new: true, session: mongoSession },
      ).lean();
      if (!updated)
        throw fail(409, "Bidding has already started or is released.");
      await recordBiddingAudit(
        {
          actor: admin.email,
          action: "bidding-started",
          detail: { startedAt: timestamp },
        },
        mongoSession,
      );
      return updated;
    });
    res.json({
      status: control.status,
      startedAt: control.startedAt,
      startedBy: control.startedBy,
    });
  }),
);
api.post(
  "/admin/bidding/reopen",
  asyncRoute(async (req, res) => {
    const admin = await requireRole(req, "admin");
    const timestamp = now();
    const control = await withBiddingTransaction(async (mongoSession) => {
      const updated = await BiddingControl.findOneAndUpdate(
        { _id: "main", startedAt: { $ne: null } },
        {
          $set: {
            status: "active",
            statementsReleasedAt: null,
            statementsReleasedBy: "",
            rankings: {},
          },
        },
        { new: true, session: mongoSession },
      ).lean();
      if (!updated)
        throw fail(409, "Start bidding before reopening the session.");
      await recordBiddingAudit(
        {
          actor: admin.email,
          action: "bidding-reopened",
          detail: { reopenedAt: timestamp, progressPreserved: true },
        },
        mongoSession,
      );
      return updated;
    });
    res.json({
      status: control.status,
      statementsReleasedAt: control.statementsReleasedAt,
    });
  }),
);
api.post(
  "/admin/bidding/skip/:teamId",
  asyncRoute(async (req, res) => {
    const admin = await requireRole(req, "admin");
    const team = await Team.findOne({
      id: req.params.teamId,
      approvalStatus: "approved",
    });
    if (!team) throw fail(404, "Approved team not found.");
    const domain = await Domain.findById(team.domainId).lean();
    if (!domain || domain.openInnovation)
      throw fail(422, "Only a mathematical-game team can be skipped.");
    const control = await biddingControl();
    if (control.status !== "active" || control.statementsReleasedAt)
      throw fail(409, "Bidding must be active to skip a round.");
    let session = await getOrCreateBiddingSession(
      team,
      null,
      control.sessionGeneration || 0,
    );
    if (session.currentRound >= 5)
      throw fail(409, "The team has completed all five rounds.");
    const expectedVersion = session.version || 0;
    const skippedRound = session.currentRound + 1;
    const timestamp = Date.now();
    if (expireCurrentBiddingRound(session, timestamp)) {
      await saveBiddingSession(session, expectedVersion);
      throw fail(409, "The round timer expired; refresh the team progress.");
    }
    const round = session.rounds[session.currentRound];
    if (!round.finishedAt) {
      round.finishedAt = new Date(timestamp);
      round.finishReason = "admin-skip";
      round.score = Number.isFinite(round.currentResult)
        ? round.currentResult
        : 0;
      finishBiddingRound(session, timestamp);
    }
    const updatedSession = await withBiddingTransaction(async (mongoSession) => {
      const saved = await saveBiddingSession(
        session,
        expectedVersion,
        mongoSession,
      );
      await recordBiddingAudit(
        {
          actor: admin.email,
          action: "round-skipped",
          teamId: team.id,
          domainId: team.domainId,
          detail: { round: skippedRound, skippedAt: timestamp },
        },
        mongoSession,
      );
      return saved;
    });
    res.json({ skipped: true, session: biddingSessionForClient(updatedSession) });
  }),
);
api.post(
  "/admin/bidding/release",
  asyncRoute(async (req, res) => {
    const admin = await requireRole(req, "admin");
    const current = await biddingControl();
    if (current.status !== "active")
      throw fail(409, "Start bidding before releasing Problem Statements.");
    if (current.statementsReleasedAt)
      throw fail(409, "Problem Statements have already been released.");
    const [domains, published] = await Promise.all([
      Domain.find({ openInnovation: { $ne: true } }).lean(),
      Resource.find({ bucket: "problems", "data.status": "published" }).lean(),
    ]);
    const domainIds = new Set(domains.map((domain) => domain._id));
    const eligibleProblems = published.filter((problem) =>
      domainIds.has(problem.data.domainId),
    );
    if (!eligibleProblems.length)
      throw fail(409, "Publish at least one Problem Statement for a game domain.");
    const invalidCapacity = eligibleProblems.filter(
      (problem) =>
        !Number.isInteger(problem.data.capacity) ||
        problem.data.capacity < 1 ||
        (Number.isInteger(problem.data.remainingCapacity) &&
          (problem.data.remainingCapacity < 0 ||
            problem.data.remainingCapacity > problem.data.capacity)),
    );
    if (invalidCapacity.length)
      throw fail(
        409,
        "Set a positive capacity for every published game-domain Problem Statement before release.",
        { problemIds: invalidCapacity.map((problem) => problem.id) },
      );
    const assignedCounts = await Promise.all(
      eligibleProblems.map(async (problem) => ({
        problemId: problem.id,
        assigned: await Team.countDocuments({
          problemId: problem.id,
          approvalStatus: "approved",
        }),
        capacity: problem.data.capacity,
      })),
    );
    const overAllocated = assignedCounts.filter(
      (item) => item.assigned > item.capacity,
    );
    if (overAllocated.length)
      throw fail(
        409,
        "Some Problem Statements already exceed their configured capacity. Correct those assignments before release.",
        { problemIds: overAllocated.map((item) => item.problemId) },
      );
    await Promise.all(
      eligibleProblems
        .filter((problem) => !Number.isInteger(problem.data.remainingCapacity))
        .map(async (problem) => {
          const alreadyAssigned = await Team.countDocuments({
            problemId: problem.id,
            approvalStatus: "approved",
          });
          await Resource.updateOne(
            { bucket: "problems", id: problem.id },
            {
              $set: {
                "data.remainingCapacity": Math.max(
                  0,
                  problem.data.capacity - alreadyAssigned,
                ),
              },
            },
          );
        }),
    );
    const rankings = {};
    for (const domain of domains) {
      const ranked = await rankedBiddingTeams(
        domain._id,
        null,
        current.sessionGeneration || 0,
      );
      rankings[domain._id] = ranked.map((team) => ({
        teamId: team.id,
        started: team.started,
        totalBits: team.totalBits,
        completed: team.completed,
        achievedAt: team.achievedAt,
      }));
    }
    const timestamp = now();
    const control = await withBiddingTransaction(async (mongoSession) => {
      const updated = await BiddingControl.findOneAndUpdate(
        {
          _id: "main",
          status: "active",
          statementsReleasedAt: null,
          ...biddingGenerationFilter(
            "sessionGeneration",
            current.sessionGeneration || 0,
          ),
        },
        {
          $set: {
            statementsReleasedAt: timestamp,
            statementsReleasedBy: admin.email,
            rankings,
          },
        },
        { new: true, session: mongoSession },
      ).lean();
      if (!updated)
        throw fail(409, "Bidding release changed concurrently. Refresh and retry.");
      await recordBiddingAudit(
        {
          actor: admin.email,
          action: "problem-statements-released",
          detail: {
            releasedAt: timestamp,
            domains: Object.keys(rankings).length,
            incompleteTeamsAllowed: true,
          },
        },
        mongoSession,
      );
      return updated;
    });
    res.json({
      statementsReleasedAt: control.statementsReleasedAt,
      domains: Object.keys(rankings).length,
    });
  }),
);
api.post(
  "/admin/bidding/handle/:teamId",
  asyncRoute(async (req, res) => {
    const admin = await requireRole(req, "admin");
    const team = await Team.findOne({
      id: req.params.teamId,
      approvalStatus: "approved",
    });
    if (!team) throw fail(404, "Approved team not found.");
    const domain = await Domain.findById(team.domainId).lean();
    if (!domain || domain.openInnovation)
      throw fail(422, "Open Innovation teams do not use the allocation queue.");
    const control = await biddingControl();
    if (!control.statementsReleasedAt)
      throw fail(409, "Release Problem Statements before handling the queue.");
    const ranking = await rankedBiddingTeams(
      team.domainId,
      control.rankings,
      control.sessionGeneration || 0,
    );
    const pending = ranking.filter(
      (entry) => entry.allocationStatus === "pending" && !entry.problemId,
    );
    if (!pending.length || pending[0].id !== team.id)
      throw fail(409, "Only the first pending team can be handled.");
    const session = await getOrCreateBiddingSession(
      team,
      null,
      control.sessionGeneration || 0,
    );
    const handledAt = now();
    await withBiddingTransaction(async (mongoSession) => {
      const updated = await BiddingSession.findOneAndUpdate(
        {
          teamId: team.id,
          allocationStatus: "pending",
          version: session.version || 0,
          ...biddingSessionGenerationFilter(
            control.sessionGeneration || 0,
          ),
        },
        {
          $set: { allocationStatus: "handled", handledAt },
          $inc: { version: 1 },
        },
        { new: true, session: mongoSession },
      ).lean();
      if (!updated)
        throw fail(409, "Team progress changed. Refresh and retry.");
      await recordBiddingAudit(
        {
          actor: admin.email,
          action: "allocation-handled-by-admin",
          teamId: team.id,
          domainId: team.domainId,
          detail: {
            handledAt,
            reason: String(req.body.reason || "").slice(0, 500),
          },
        },
        mongoSession,
      );
    });
    res.json({ handled: true, teamId: team.id });
  }),
);
api.get(
  "/admin/content",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const site = await siteValue();
    res.json(
      site.content || {
        footer: {},
        social: {},
        registration: { requirePaymentBeforeApproval: true },
      },
    );
  }),
);
api.put(
  "/admin/content",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const site = await siteValue();
    site.content = Object.assign({}, site.content || {}, req.body);
    await Config.updateOne(
      { key: "site" },
      { $set: { value: site } },
      { upsert: true },
    );
    res.json(site.content);
  }),
);
api.put(
  "/admin/executive-rows/:id/position",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const position = Number(req.body.position);
    const rows = await Resource.find({ bucket: "executive-rows" })
      .sort({ "data.order": 1, createdAt: 1 })
      .lean();
    const currentIndex = rows.findIndex((row) => row.id === req.params.id);
    if (currentIndex < 0) throw fail(404, "Display row not found.");
    if (!Number.isInteger(position) || position < 1 || position > rows.length)
      throw fail(422, "Choose a valid display row position.");
    const [current] = rows.splice(currentIndex, 1);
    rows.splice(position - 1, 0, current);
    await Resource.bulkWrite(
      rows.map((row, index) => ({
        updateOne: {
          filter: { bucket: "executive-rows", id: row.id },
          update: { $set: { "data.order": index + 1 } },
        },
      })),
    );
    res.json({ id: current.id, order: position });
  }),
);
api.get(
  "/admin/:res",
  asyncRoute(async (req, res, next) => {
    await requireRole(req, "admin");
    const collection = req.params.res;
    if (collection === "domains") {
      const [domainRows, problems] = await Promise.all([
        Domain.find().sort({ order: 1 }).lean(),
        resourceRows("problems"),
      ]);
      const domains = await Promise.all(
        domainRows.map(ensureDomainReservationsInitialized),
      );
      return res.json(
        domains.map((domain) =>
          Object.assign(mapDomain(domain), {
            problemCount: problems.filter(
              (item) =>
                item.domainId === domain._id && item.status === "published",
            ).length,
          }),
        ),
      );
    }
    if (collection === "clubs" || collection === "designations") {
      const model = collection === "clubs" ? Club : Designation;
      const docs = await model
        .find()
        .sort(collection === "clubs" ? { name: 1 } : { priority: 1 })
        .lean();
      return res.json(
        docs.map((item) => Object.assign({ id: item._id }, item)),
      );
    }
    if (!resourceCollections.has(collection)) return next();
    res.json(await resourceRows(collection));
  }),
);
api.post(
  "/admin/:res",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const collection = req.params.res,
      id = randomId(collection.slice(0, 2));
    if (collection === "faculty" && req.body.photo !== undefined)
      throw fail(422, "Faculty profile photos are no longer supported.");
    const data =
      collection === "domains"
        ? domainData(req.body)
        : collection === "problems"
          ? await problemStatementData(req.body)
        : collection === "executive-rows"
        ? executiveRowData(req.body)
        : collection === "committees"
          ? committeeData(req.body)
          : req.body;
    if (collection === "domains") {
      const doc = await Domain.create(
        Object.assign(
          {
            _id: id,
            maxTeams: null,
            reservedTeams: 0,
            reservationsInitialized: true,
          },
          data,
        ),
      );
      return res.status(201).json(mapDomain(doc.toObject()));
    }
    if (catalogCollections.has(collection)) {
      const model = collection === "clubs" ? Club : Designation;
      const doc = await model.create(Object.assign({ _id: id }, req.body));
      return res
        .status(201)
        .json(Object.assign({ id: doc._id }, doc.toObject()));
    }
    if (!resourceCollections.has(collection))
      throw fail(404, "Resource not found.");
    const doc = await Resource.create({
      bucket: collection,
      id,
      data,
    });
    res.status(201).json(Object.assign({ id }, doc.data));
  }),
);
api.put(
  "/admin/:res/:id",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const collection = req.params.res,
      id = req.params.id;
    if (collection === "faculty" && req.body.photo !== undefined)
      throw fail(422, "Faculty profile photos are no longer supported.");
    if (collection === "domains") {
      const existing = await Domain.findById(id).lean();
      if (!existing) throw fail(404, "Domain not found.");
      await ensureDomainReservationsInitialized(existing);
      const data = domainData(req.body);
      const filter = { _id: id };
      if (data.maxTeams !== undefined && data.maxTeams !== null) {
        filter.$expr = { $lte: ["$reservedTeams", data.maxTeams] };
      }
      const doc = await Domain.findOneAndUpdate(
        filter,
        { $set: data },
        { new: true, runValidators: true },
      ).lean();
      if (!doc) {
        if (!(await Domain.exists({ _id: id })))
          throw fail(404, "Domain not found.");
        if (data.maxTeams !== undefined && data.maxTeams !== null)
          throw fail(
            409,
            "The maximum cannot be lower than the number of registered teams.",
            { maxTeams: "Increase the limit or wait until more teams are rejected." },
          );
        throw fail(409, "Domain update conflicted. Please retry.");
      }
      return res.json(mapDomain(doc));
    }
    if (catalogCollections.has(collection)) {
      const model = collection === "clubs" ? Club : Designation;
      const doc = await model
        .findByIdAndUpdate(
          id,
          { $set: req.body },
          { new: true, runValidators: true },
        )
        .lean();
      if (!doc) throw fail(404, "Catalog item not found.");
      return res.json(Object.assign({ id: doc._id }, doc));
    }
    if (!resourceCollections.has(collection))
      throw fail(404, "Resource not found.");
    let data;
    if (collection === "executive-rows") {
      data = executiveRowData(req.body);
    } else if (collection === "committees") {
      const current = await Resource.findOne({
        bucket: collection,
        id,
      }).lean();
      if (!current) throw fail(404, "Resource not found.");
      data = committeeData(req.body, current.data);
    } else if (collection === "problems") {
      const current = await Resource.findOne({
        bucket: collection,
        id,
      }).lean();
      if (!current) throw fail(404, "Resource not found.");
      data = await problemStatementData(req.body, current);
    } else {
      data = req.body;
    }
    const doc = await Resource.findOneAndUpdate(
      { bucket: collection, id },
      { $set: { data } },
      { new: true, runValidators: true },
    ).lean();
    if (!doc) throw fail(404, "Resource not found.");
    res.json(Object.assign({ id }, doc.data));
  }),
);
api.delete(
  "/admin/:res/:id",
  asyncRoute(async (req, res) => {
    await requireRole(req, "admin");
    const collection = req.params.res,
      id = req.params.id;
    if (collection === "domains") {
      const existing = await Domain.findById(id).lean();
      if (!existing) throw fail(404, "Domain not found.");
      await ensureDomainReservationsInitialized(existing);
      const result = await Domain.deleteOne({
        _id: id,
        reservationsInitialized: true,
        reservedTeams: 0,
      });
      if (!result.deletedCount) {
        if (!(await Domain.exists({ _id: id })))
          throw fail(404, "Domain not found.");
        throw fail(409, "Teams are registered in this domain; it cannot be deleted.");
      }
    }
    else if (catalogCollections.has(collection))
      await (collection === "clubs" ? Club : Designation).deleteOne({
        _id: id,
      });
    else if (collection === "executive-rows") {
      if (id === "row_hod_faculty")
        throw fail(409, "The HOD & Faculty row is required.");
      if (await Executive.countDocuments({ rowId: id }))
        throw fail(
          409,
          "Move all executives to another row before deleting this row.",
        );
      await Resource.deleteOne({ bucket: collection, id });
    } else if (collection === "problems") {
      const assignedCount = await Team.countDocuments({ problemId: id });
      if (assignedCount)
        throw fail(409, "A Problem Statement assigned to a team cannot be deleted.");
      await Resource.deleteOne({ bucket: collection, id });
    } else if (resourceCollections.has(collection))
      await Resource.deleteOne({ bucket: collection, id });
    else throw fail(404, "Resource not found.");
    res.json({});
  }),
);

app.use("/api/v1", api);
app.use(compression());
app.get("/robots.txt", (req, res) => {
  const origin = publicSiteOrigin(process.env);
  const lines = ["User-agent: *", "Allow: /"];
  if (origin) lines.push("Sitemap: " + origin + "/sitemap.xml");
  res
    .type("text/plain")
    .set("Cache-Control", "public, max-age=3600")
    .send(lines.join("\n") + "\n");
});
app.get("/sitemap.xml", (req, res) => {
  const origin = publicSiteOrigin(process.env);
  if (!origin)
    return res
      .status(503)
      .type("text/plain")
      .send("Set PUBLIC_SITE_URL to publish the sitemap.\n");
  res
    .type("application/xml")
    .set("Cache-Control", "public, max-age=3600")
    .send(renderSitemap(origin));
});
app.get("/favicon.ico", (req, res) => {
  res.redirect(308, "/assets/images/branding/logo.png");
});
app.get(
  ["/manage_portal_kquest", "/manage_portal_kquest/"],
  (req, res) => res.redirect(308, "/manage_portal_kquest/login.html"),
);
app.use(
  "/manage_portal_kquest",
  express.static(path.join(frontendRoot, "manage_portal_kquest"), {
    dotfiles: "deny",
    index: false,
    setHeaders(res, filePath) {
      if (path.extname(filePath) === ".html")
        res.setHeader("Cache-Control", "no-store, private");
      else res.setHeader("Cache-Control", "public, max-age=300");
    },
  }),
);
app.use("/admin", (_req, res) =>
  res.status(404).json({ message: "Not found." }),
);
app.use(
  express.static(frontendRoot, {
    dotfiles: "deny",
    index: "index.html",
    etag: true,
    lastModified: true,
    setHeaders(res, filePath) {
      if (path.extname(filePath) === ".html")
        res.setHeader("Cache-Control", "no-store, private");
      else res.setHeader("Cache-Control", "public, max-age=300");
    },
  }),
);
app.use((req, res) => res.status(404).json({ message: "Not found." }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.status ||
    (error.code === 11000
      ? 409
      : error instanceof multer.MulterError
        ? 413
        : 500);
  if (status >= 500) console.error(error);
  res.status(status).json({
    message:
      status === 413
        ? "Uploaded file exceeds the 5 MB limit."
        : status === 500
          ? "Internal server error."
          : error.message || "Request failed.",
    fields: status === 500 ? {} : error.fields || {},
  });
});

async function start() {
  assertProductionConfig(process.env);
  if (
    process.env.NODE_ENV === "production" &&
    !fs.existsSync(path.join(frontendRoot, "index.html"))
  ) {
    throw new Error(
      "Production frontend output is missing. Run npm run build before starting.",
    );
  }
  mongoose.set("strictQuery", true);
  await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: positiveInteger(
      process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS,
      5000,
    ),
    maxPoolSize: Math.min(
      positiveInteger(process.env.MONGO_MAX_POOL_SIZE, 20),
      100,
    ),
    minPoolSize: 0,
    maxIdleTimeMS: positiveInteger(process.env.MONGO_MAX_IDLE_TIME_MS, 60000),
    waitQueueTimeoutMS: positiveInteger(
      process.env.MONGO_WAIT_QUEUE_TIMEOUT_MS,
      10000,
    ),
  });
  await Promise.all([
    Team.init(),
    Account.init(),
    Resource.init(),
    BiddingControl.init(),
    BiddingSession.init(),
    BiddingAudit.init(),
    Otp.init(),
    Verification.init(),
    Session.init(),
    Config.init(),
  ]);
  await backfillPaymentReferenceCanonical();
  await removeRetiredFeatureData();
  await Config.updateOne(
    { key: "site" },
    {
      $setOnInsert: {
        value: {
          edition: {
            id: "ed_1",
            status: "published",
            cfg: {
              eventName: "KQuest",
              eventShortName: "KQuest",
              edition: "2027",
              registrationStatus: "open",
              registrationFee: REGISTRATION_FEE,
              prize: {
                headline: "Rewards for the winning teams",
                items: [
                  { label: "Prize pool", value: "₹16,000 prize pool" },
                ],
              },
              teamSizeMin: 2,
              teamSizeMax: 4,
              registrationDeadline: null,
              eventDate: null,
            },
          },
          registration: { requirePaymentBeforeApproval: true },
        },
      },
    },
    { upsert: true },
  );
  await Promise.all([
    Domain.updateOne(
      { _id: "dm_ai" },
      {
        $setOnInsert: {
          name: "AI & Machine Learning",
          order: 1,
          color: "blue",
          icon: "cpu",
          description: "Applied AI and machine learning.",
        },
      },
      { upsert: true },
    ),
    Domain.updateOne(
      { _id: "dm_fin" },
      {
        $setOnInsert: {
          name: "FinTech",
          order: 2,
          color: "amber",
          icon: "landmark",
          description: "Financial technology and inclusion.",
        },
      },
      { upsert: true },
    ),
    Domain.updateOne(
      { _id: "dm_green" },
      {
        $setOnInsert: {
          name: "Sustainability & GreenTech",
          order: 3,
          color: "green",
          icon: "leaf",
          description: "Technology for a lower-impact future.",
        },
      },
      { upsert: true },
    ),
    Domain.updateOne(
      { _id: "dm_open" },
      {
        $setOnInsert: {
          name: "Open Innovation",
          order: 4,
          color: "coral",
          icon: "lightbulb",
          openInnovation: true,
          description: "Bring your own problem.",
        },
      },
      { upsert: true },
    ),
  ]);
  httpServer = app.listen(port, () =>
    console.info(
      "KQuest server listening at http://localhost:" + port,
    ),
  );
}

let httpServer = null;
let shutdownPromise = null;

function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    console.info(`Shutdown requested by ${signal}; stopping new HTTP work.`);
    if (httpServer) httpServer.closeIdleConnections?.();
    const forceTimer = setTimeout(() => {
      if (httpServer) {
        httpServer.closeAllConnections?.();
      }
      process.exit(1);
    }, shutdownTimeoutMs);
    forceTimer.unref?.();
    await new Promise((resolve) => {
      if (!httpServer) return resolve();
      httpServer.close(() => resolve());
    });
    await mongoose.disconnect();
    clearTimeout(forceTimer);
  })();
  return shutdownPromise;
}

function installShutdownHandlers() {
  ["SIGTERM", "SIGINT"].forEach((signal) => {
    process.once(signal, () => {
      shutdown(signal).catch((error) => {
        console.error("Graceful shutdown failed.", error);
        process.exit(1);
      });
    });
  });
}

if (require.main === module) {
  installShutdownHandlers();
  start().catch((error) => {
    console.error(
      "Could not start the server. Confirm MongoDB is running and MONGO_URI is correct.",
      error.message,
    );
    process.exitCode = 1;
  });
}

async function clearLegacyProfilePhotos() {
  const [executives, faculty] = await Promise.all([
    Executive.collection.updateMany(
      { photo: { $exists: true } },
      { $unset: { photo: "" } },
    ),
    Resource.collection.updateMany(
      { bucket: "faculty", "data.photo": { $exists: true } },
      { $unset: { "data.photo": "" } },
    ),
  ]);
  const executiveCount = executives.modifiedCount || 0;
  const facultyCount = faculty.modifiedCount || 0;
  if (executiveCount || facultyCount)
    console.info(
      `Removed legacy profile photos from ${executiveCount} executives and ${facultyCount} faculty entries.`,
    );
  return { executives: executiveCount, faculty: facultyCount };
}

module.exports = {
  app,
  api,
  start,
  shutdown,
  installShutdownHandlers,
  createApiRateLimiter,
  createAuthRateLimiter,
  createRegistrationRateLimiter,
  createOtp,
  setSessionCookie,
  sessionCookiePolicy,
  githubData,
  clearLegacyProfilePhotos,
};
