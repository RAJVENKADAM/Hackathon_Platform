# Modernization Plan: Render + Atlas Production Readiness

**Project**: Knowledge Quest Platform

## Technical Framework

- **Language**: JavaScript / Node.js (Node.js 24)
- **Framework**: Express 4
- **Build Tool**: npm
- **Database**: MongoDB accessed through Mongoose 8
- **Frontend**: Static HTML/CSS/vanilla JavaScript intended for GitHub Pages
- **Deployment target**: Render-hosted API with MongoDB Atlas; no deployment work is included

## Overview

This focused hardening work prepares the existing Node/Mongo application for a
static frontend and separately hosted API while retaining current local,
same-origin behavior and user-visible workflows wherever practical. It adds
explicit origin configuration and credentialed cross-origin policy, separates
process liveness from database readiness, closes resources during termination,
and bounds the database and upstream work already identified by the assessment.

The implementation must remain evidence-led: retain the existing per-request
upload limits, measure before adding broader CPU/load tuning, and do not claim
high-throughput capacity. Focused tests and operational documentation will
cover the new behavior. No deployment, push, or external service call is part
of this plan.

## Assessment Findings in Scope

The source assessment is
`.github/modernize/assessment/reports/report-20261201084957/js-assessment-report.md`.
The following findings are confirmed by the current source:

- The frontend config uses a relative API path and enables mock mode by default;
  the real API client includes cookies, while the Express API has no configured
  CORS policy.
- `/api/v1/health` reports database state but always responds successfully.
  Startup opens the listener after MongoDB initialization, but no intentional
  HTTP-server/Mongoose shutdown handlers are present.
- Admin team, executive, and review-form routes load complete collections.
- GitHub repository/commit fetches have no explicit timeout. JSON requests and
  each multipart upload request already have limits; multipart data is held in
  memory, so concurrent-upload pressure remains to be bounded and measured.
- Production OTP delivery is not implemented. The current production OTP path
  fails with 503; registration therefore cannot complete its email-verification
  flow in production without a provider.
- Existing tests cover review-score validation and Groq response normalization,
  not the production HTTP lifecycle and cross-origin behavior.

## Scope and Guardrails

- Keep local same-origin operation and existing API semantics wherever possible;
  update affected frontend consumers alongside any necessary pagination change.
- Configure the static frontend's API base and the backend's exact allowed
  browser origins without putting secrets in frontend configuration.
- Keep credentialed CORS restricted to explicit origins; never combine
  credentials with a wildcard origin.
- Preserve the current upload per-request limits (two files, 5 MB each, and
  1 MB JSON limit) unless tests or measured constraints justify a change.
- Add only bounded query, timeout, and concurrency controls supported by source
  evidence or measurements. Do not prescribe speculative CPU tuning, broad
  retry behavior, or a new upload-storage service.
- Do not choose an OTP provider or silently treat production OTP as delivered.
  Keep the production path fail-closed until delivery is implemented and
  verified.
- Do not inspect, copy, or record `.env` values. Document configuration names
  and required decisions without secret values.
- No dependency/CVE campaign, infrastructure provisioning, deployment, push,
  or external calls are included.

## Open Questions & Questionnaire

- [ ] Which canonical frontend and API hostnames (including any custom domains)
  will be used? The exact frontend-origin allowlist cannot be finalized until
  these are known.
- [ ] Will the production frontend and API be same-site under a shared custom
  domain, or cross-site on GitHub Pages and Render hostnames? This determines
  the cookie `SameSite` policy; `SameSite=None; Secure` may still be affected
  by browser third-party-cookie restrictions.
- [ ] Which OTP email provider and delivery configuration should production
  use? No provider is selected or implemented, and production registration
  currently fails closed.
- [ ] What Render memory budget should determine the maximum number of
  simultaneous in-memory upload requests? Keep the current per-request caps;
  do not invent an aggregate ceiling without a budget or measurement.

## Production Blockers

1. Production OTP email delivery is absent; registration OTP requests return
   503. Production use of email verification remains blocked until a provider
   and delivery behavior are selected, implemented, and tested.
2. The actual frontend/API origins and custom-domain arrangement are unknown.
   The allowlist and reliable cross-site cookie behavior cannot be finalized
   until that decision and browser verification are complete.
3. An aggregate upload-concurrency limit cannot be assigned safely until the
   intended Render memory budget is known or measured.

These are planning/configuration blockers, not authorization to deploy or to
contact external services.
