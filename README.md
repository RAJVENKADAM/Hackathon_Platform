# Hackathon Platform

Responsive hackathon platform built with HTML, CSS, vanilla JavaScript, an Express API, and MongoDB. It includes public event pages, team-leader registration and login, a team workspace, and an administrator console.

## Requirements

- Node.js 22.12+ or 24.x
- MongoDB (local for development; managed MongoDB recommended for production)

## Run locally

```
npm ci
# Start a local MongoDB service, then create the local environment file:
Copy-Item .env.example .env
# On macOS/Linux, use: cp .env.example .env
# Set ADMIN_EMAIL and ADMIN_PASSWORD in .env. Never use the example credentials.
npm run build
npm test
npm start
# open http://localhost:8321
```

The local `.env.example` uses a local MongoDB URI and placeholder admin credentials. Replace the admin credentials before starting the application. Team applications, leader accounts, sessions, content, and approvals are stored in MongoDB. Team leaders register at `/register/leader.html` and sign in at `/participant/login.html`; administrators sign in at `/manage_portal_kquest/login.html`. User passwords are hashed with Node.js `scrypt`; participant sessions use HttpOnly, SameSite cookies and persist for 30 days, while admin sessions use a browser-session cookie. Admin credentials are provided through environment variables; there are no built-in first-login credentials. Pending team leaders can check application status by signing in, but only approved leaders receive workspace access.

Team leaders create the account and submit the complete roster. Members do not register or sign in separately. An email can be used only once across team rosters and the configured administrator account; team names are also unique. Team registration does not ask for ID/payment screenshots. Registration uses email and password without email ownership verification; administrators review applications before granting access.

Before approving a team, an administrator must provide the assigned mentor's name, phone number, and email. The team workspace displays those mentor contact details.

The global challenge clock uses the admin-published start time and ends 24 hours later for every team. Team leaders connect a public GitHub repository from their workspace; teams do not submit a separate project form.

The admin GitHub monitor lists every team, supports an on-demand AI summary of repository consistency and inferred system design, and reports exact source-file hash matches against previously scanned team repositories. Source code, README contents, team names, usernames, and commit messages are not sent to the AI provider. Exact matches are human-review leads, not proof of plagiarism; AI-generated authorship cannot be reliably determined. Configure `GROQ_API_KEY` on the server to enable summaries; `GROQ_MODEL` defaults to `openai/gpt-oss-120b`.

## Project layout

- Root HTML pages are public; `register/` contains the team registration flow, `participant/` contains the team workspace and leader login, and `manage_portal_kquest/` contains the admin console.
- `assets/css/` contains shared tokens, components, and page-specific styles; `assets/favicon.svg` is the red globe site icon.
- `assets/js/` contains the browser app, API client, navigation, themes, and page controllers. `mock-backend.js` is the development-only mock adapter; production fails closed rather than using mock data.
- `server.js` and `production-config.js` implement the API and runtime boundaries. `tools/build-pages.js` generates the committed HTML shells; it should be run when adding or changing pages.
- `tools/build-frontend.js` packages the allowlisted frontend into `dist/`. The server serves `dist/` in production and does not expose the repository root.

## Verification

`npm run build` syntax-checks the application JavaScript and creates the production frontend package in `dist/`. `npm test` runs the API, authentication, and production-readiness tests. Run both before deploying. The static frontend is not minified or bundled; it is packaged as the existing HTML/CSS/JavaScript files.

## Local API and migration status
The API in `server.js` backs application/authentication, public content, team approvals, and team workspace features with MongoDB. Some legacy admin workflows still use the browser mock and are not persisted to MongoDB yet. API errors use HTTP status + `{message, fields?}`. The server serves the frontend on the same origin and connects to `mongodb://127.0.0.1:27017/knowledge_quest` unless `MONGO_URI` is set.

### Mathematical bidding and problem allocation

Bidding is part of the existing participant workspace and Admin console. It reuses approved participant accounts, registered teams/domains, and the existing Problem Statements page. The five rounds use the same five non-overlapping 13-number sets for every team; each team receives them in a shuffled order. Operators can be selected with the `+`, `-`, `*`, and `/` keyboard keys and used up to three times each. Division rounds to at most two decimal places. A round can end early once no legal number/operator move remains; the server verifies this and saves the current result. Each team’s round progress is stored in `BiddingSession`; Admin start/release state and per-domain ranking snapshots are stored in `BiddingControl`; assignment and Admin actions are recorded in `BiddingAudit`. Assignments are written to the existing team record (`problemId` and `problemAssignment`), while Open Innovation proposals remain in `customProblem`.

Admins must enter a positive capacity for each problem statement before publishing/releasing it. The Admin Bidding page flags older statements that need a capacity value. Problem allocation uses MongoDB transactions to decrement capacity and save the team assignment together; configure `MONGO_URI` to use a replica-set deployment (MongoDB Atlas is supported). A standalone local MongoDB server does not support these transactions. Reopening bidding preserves progress, timers, assignments, and capacity; it does not reset them. Admin Reset clears all bidding progress and scores, removes assignments made through bidding, restores their capacities, and retains the audit history.

### Production configuration

- Use a currently supported Node.js runtime matching the package engine range and run `npm ci` for lockfile-reproducible installs.
- Configure `MONGO_URI`, `ADMIN_EMAIL`, and a unique `ADMIN_PASSWORD` of at least 16 characters in the hosting provider's secret environment settings. Production startup rejects missing or example admin credentials. Do not copy `.env.example` values into production.
- Set `CORS_ALLOWED_ORIGINS` to a comma-separated list of exact browser origins, for example `https://your-pages.example,https://www.example.com`. Do not include a trailing slash or wildcard. Same-origin requests remain allowed locally and in production.
- Set `PUBLIC_SITE_URL` to the canonical public HTTPS origin (for example `https://hackathon.example`, with no path). The build uses it for absolute canonical and Open Graph URLs; `/robots.txt` and `/sitemap.xml` use it at runtime, falling back to Render's `RENDER_EXTERNAL_URL`. If the public domain changes, update the setting and rebuild. Without a configured origin, pages retain root-relative canonical URLs and the sitemap returns 503 rather than trusting an incoming `Host` header.
- Public pages include page-specific titles, descriptions, social preview metadata, and crawlable introductory content; dashboards and registration forms are marked `noindex`. After deploying to the canonical domain, verify ownership in Google Search Console and submit `/sitemap.xml`. SEO metadata improves discovery but cannot guarantee a particular search ranking.
- Set `SESSION_SAMESITE=lax` for same-site frontends, `strict` for stricter same-site use, or `none` only in production for a cross-site frontend. `none` automatically requires the existing production `Secure` cookie flag. Browser third-party-cookie restrictions can still prevent cross-site sessions even with `SameSite=None; Secure`.
- The server sends a hash-based Content Security Policy for the inline bootstrap scripts, frame restrictions, MIME sniffing protection, and production HSTS. Update the policy hashes if the inline scripts in generated HTML change.
- Static frontend API configuration: set `window.KQUEST_API_BASE_URL` before `assets/js/config.js`, or add `<meta name="kquest-api-base" content="https://api.example.com/api/v1">`. Do not put credentials or provider keys in frontend assets.
- `CSP_CONNECT_ORIGINS` optionally adds exact HTTPS origins to the Content Security Policy for separately hosted APIs; leave it empty for the single-origin Render setup.
- Legacy browser mock behavior is enabled only on `localhost`/`127.0.0.1`; set `window.KQUEST_USE_MOCK=false` before `config.js` to force real API calls locally. Production hosts fail closed when mock mode is selected.
- Health compatibility: `GET /api/v1/health` remains a readiness alias. `/api/v1/health/live` is process liveness and `/api/v1/health/ready` is MongoDB readiness (503 when unavailable).
- `SHUTDOWN_TIMEOUT_MS` bounds HTTP/Mongoose drain (10,000 ms default). `GITHUB_REQUEST_TIMEOUT_MS` bounds GitHub metadata and commit requests (10,000 ms default); retries are not added.
- `HEADERS_TIMEOUT_MS`, `REQUEST_TIMEOUT_MS`, and `KEEP_ALIVE_TIMEOUT_MS` bound slow HTTP clients; requests are capped at 100 headers. Static HTML/CSS/JavaScript is compressed; API responses remain uncompressed.
- Requests are capped at 6,000 API calls per source IP per minute by default to avoid throttling normal event traffic behind a shared campus IP. Failed sign-ins default to 30 attempts per IP per 15 minutes; registration and OTP endpoints default to 20 per IP per 15 minutes. These in-process limits are per instance, not global. MongoDB pools, wait time, page offsets, request bodies, request headers and uploads are bounded; concurrent in-memory uploads default to two per instance.
- Production OTP email delivery is not implemented. Production `POST /api/v1/otp/send` fails with 503 until a real mail provider is selected and configured. No provider is selected by this change.
- Registration does not verify email ownership. Admin review is required before access is granted; add and test a real verification-email provider before relying on email identity in a public launch.
- The application cannot guarantee immunity from outages or denial-of-service attacks. Put a managed WAF/CDN with DDoS mitigation and edge rate limits in front of public deployments; use a shared rate-limit store before relying on application rate limits across multiple instances.

## Render deployment

The recommended deployment is one Render **Web Service** serving both the API and frontend on the same origin. `render.yaml` configures the service, readiness health check, and non-secret defaults; Render prompts for `MONGO_URI`, `PUBLIC_SITE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `GROQ_API_KEY`. Set `PUBLIC_SITE_URL` to the official custom domain when available; the service URL is used for the runtime sitemap if it is omitted. Keep secret values in Render's environment settings, not in Git.

The build command creates an allowlisted `dist/` containing only website pages and assets. The production server serves only this directory, not the repository root. The default frontend API path stays `/api/v1`, session cookies use `SameSite=Lax` and `Secure` in production, and no cross-origin cookie configuration is required for the single-service setup.

The API applies a per-instance request limit (6,000 requests per source IP per minute by default), caps concurrent in-memory uploads at two per instance, bounds MongoDB connection pools and wait time, and uses cache revalidation for HTML plus a five-minute cache for static assets. Render's load balancer can distribute requests across instances; sessions and application data are MongoDB-backed, so sticky sessions are not required. The in-memory rate limiter and upload cap are per instance, not global. Size the Render instance count and MongoDB Atlas connection capacity together; do not treat these defaults as a tested capacity guarantee.

For public traffic, proxy the service through a managed WAF/CDN (for example Cloudflare) and add edge rules for login, registration, and expensive API routes. Do not cache API responses or HTML containing session-specific data. Before enabling multiple instances, use a shared rate-limit store or enforce edge rate limits because in-process limits reset on restart and do not aggregate across replicas.

In the Render dashboard, choose a paid instance and scaling range appropriate to measured traffic, attach the Atlas network access rules to Render's outbound IPs where available, and monitor memory, CPU, response latency, 429/503 rates, and Atlas connections before increasing the maximum instance count. Each instance can use up to the configured MongoDB pool size, so size Atlas capacity for the maximum replica count. A realistic load test against the deployed service and Atlas is still required before an event.

To deploy, push the reviewed source to the configured GitHub repository, then create a Render Blueprint from `render.yaml` or create a Web Service with the same build/start/health-check settings. Select a production plan, enter the required secret environment values in Render, and confirm the `/api/v1/health/ready` check is healthy. Do not deploy the QA screenshots, browser logs, or local probe scripts.

## Notes
- Legacy mock-backed workflows remain available for development but should not be treated as persistent production data.
- Domains, problems, timeline items, FAQs and contacts can be managed through the MongoDB-backed admin content routes.
- Fonts load from Google Fonts (Bricolage Grotesque, Hanken Grotesk, JetBrains Mono) with system fallbacks. A connection to Google Fonts is required for the selected typefaces; system fallbacks are used when it is unavailable.
- Take and restore MongoDB backups, keep dependencies updated, and exercise the deployed service with realistic traffic before an event. Current rate-limit and upload limits are per application instance and are not a capacity guarantee.
- Public frontend code can always be inspected and copied by a browser user; minification or obfuscation cannot secure it. Keep secrets and authorization decisions on the server, keep production source maps private, and treat API authorization as the security boundary.
#