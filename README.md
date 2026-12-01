# Hackathon Platform — multi-year frontend

HTML + CSS + vanilla JS with a local Node API backed by MongoDB for registrations, approvals, public content, sessions and public GitHub repository review.

## Run
```
npm install
# Start a local MongoDB service.
Copy-Item .env.example .env
# Set ADMIN_EMAIL and ADMIN_PASSWORD in .env, then run:
npm start
# open http://localhost:8321
```
Team and executive applications, participant accounts, sessions, content and approvals are stored in the MongoDB database configured by `MONGO_URI`. Only team leaders and administrators use passwords; executive applications do not create login accounts. Passwords are hashed with Node.js `scrypt`, and login sessions use HttpOnly, SameSite cookies and persist for 30 days. Admin credentials are read from `.env`; there are no first-login/default credentials. Admin approval generates a Team ID, and only the approved team leader can sign in.

Team leaders create the account and submit the complete roster. Members do not register or sign in separately. Emails and team names are unique, and team registration does not ask for ID/payment screenshots. Registration uses email and password without email ownership verification; use this only where administrators can review applications before granting access.

The global challenge clock uses the admin-published start time and ends 24 hours later for every team. Team leaders connect a public GitHub repository from their workspace; teams do not submit a separate project form. Admins create rubric-based review forms and record private criterion scores and notes. Review sheets are internal only; nothing is published to teams.

Admins can request a qualitative Groq summary from the GitHub Activity page. The model receives anonymized repository metadata only—not source files, repository/team/leader names, commit messages, author names, reviewer notes or credentials. Reports are admin-only and do not score, rank or select winners. Configure `GROQ_API_KEY` on the server (and optionally `GROQ_MODEL`, defaulting to `openai/gpt-oss-120b`) in `.env`; do not expose the key in browser code. Restart the Node server after changing `.env`. Upstream authentication, permission, and model errors are reported separately without logging the API key.

## Structure
- `index.html … contact.html` public site · `register/` leader, member, executive · `participant/` workspace · `admin/` console
- `assets/css`: global (tokens, themes) · components · public · registration · participant (also app shell) · admin
- `assets/js`: config · app (utils, forms, modals, boot) · icons (Lucide subset) · **mock-backend (only place with sample values)** · **api (only network layer)** · theme · navigation (shells, notifications) · public · registration · participant · admin
- `tools/build-pages.js` regenerates the thin HTML shells.

## Local API and migration status
The API in `server.js` backs application/authentication, private review forms and sheets, public content, approvals, and qualitative GitHub repository analysis with MongoDB. Some legacy participant and admin workflows still use the browser mock and are not persisted to MongoDB yet. API errors use HTTP status + `{message, fields?}`. The server serves the frontend on the same origin and connects to `mongodb://127.0.0.1:27017/knowledge_quest` unless `MONGO_URI` is set.

### Production configuration

- Set `CORS_ALLOWED_ORIGINS` to a comma-separated list of exact browser origins, for example `https://your-pages.example,https://www.example.com`. Do not include a trailing slash or wildcard. Same-origin requests remain allowed locally and in production.
- Set `SESSION_SAMESITE=lax` for same-site frontends, `strict` for stricter same-site use, or `none` only in production for a cross-site frontend. `none` automatically requires the existing production `Secure` cookie flag. Browser third-party-cookie restrictions can still prevent cross-site sessions even with `SameSite=None; Secure`.
- Static frontend API configuration: set `window.KQUEST_API_BASE_URL` before `assets/js/config.js`, or add `<meta name="kquest-api-base" content="https://api.example.com/api/v1">`. Do not put credentials or provider keys in frontend assets.
- Legacy browser mock behavior is enabled only on `localhost`/`127.0.0.1`; set `window.KQUEST_USE_MOCK=false` before `config.js` to force real API calls locally. Production hosts fail closed when mock mode is selected.
- Health compatibility: `GET /api/v1/health` remains a readiness alias. `/api/v1/health/live` is process liveness and `/api/v1/health/ready` is MongoDB readiness (503 when unavailable).
- `SHUTDOWN_TIMEOUT_MS` bounds HTTP/Mongoose drain (10,000 ms default). `GITHUB_REQUEST_TIMEOUT_MS` bounds GitHub metadata and commit requests (10,000 ms default); retries are not added.
- Requests are capped at 6,000 API calls per source IP per minute by default to avoid throttling normal event traffic behind a shared campus IP. MongoDB pools, wait time, page offsets, request bodies and uploads are bounded; concurrent in-memory uploads default to two per instance.
- Production OTP email delivery is not implemented. Production `POST /api/v1/otp/send` fails with 503 until a real mail provider is selected and configured. No provider is selected by this change.

## Render deployment

The recommended deployment is one Render **Web Service** serving both the API and frontend on the same origin. `render.yaml` configures the service, readiness health check, and non-secret defaults; Render prompts for `MONGO_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `GROQ_API_KEY`. Keep these values in Render's environment settings, not in Git.

The build command creates an allowlisted `dist/` containing only website pages and assets. The production server serves only this directory, not the repository root. The default frontend API path stays `/api/v1`, session cookies use `SameSite=Lax` and `Secure` in production, and no cross-origin cookie configuration is required for the single-service setup.

The API applies a per-instance request limit (6,000 requests per source IP per minute by default), caps concurrent in-memory uploads at two per instance, bounds MongoDB connection pools and wait time, and uses cache revalidation for HTML plus a five-minute cache for static assets. Render's load balancer can distribute requests across instances; sessions and application data are MongoDB-backed, so sticky sessions are not required. The in-memory rate limiter and upload cap are per instance, not global. Size the Render instance count and MongoDB Atlas connection capacity together; do not treat these defaults as a tested capacity guarantee.

In the Render dashboard, choose a paid instance and scaling range appropriate to measured traffic, attach the Atlas network access rules to Render's outbound IPs where available, and monitor memory, CPU, response latency, 429/503 rates, and Atlas connections before increasing the maximum instance count. A realistic load test against the deployed service and Atlas is still required before an event.

To deploy, push the reviewed source to the configured GitHub repository, then create a Render Blueprint from `render.yaml` or create a Web Service with the same build/start/health-check settings. Select a production plan, enter the four secret environment values in Render, and confirm the `/api/v1/health/ready` check is healthy. Do not deploy the QA screenshots, browser logs, or local probe scripts.

## Notes
- Legacy mock-backed workflows remain available for development but should not be treated as persistent production data.
- Domains, problems, timeline items, FAQs, organisers and contacts can be managed through the MongoDB-backed admin content routes.
- Fonts load from Google Fonts (Bricolage Grotesque, Hanken Grotesk, JetBrains Mono) with system fallbacks.
#