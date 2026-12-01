# Configurable Production Boundaries

Production-sensitive origin, cookie, timeout, and shutdown values should remain explicitly configurable while safe local defaults stay in place.

## What Happened
This run implemented Render/Atlas-focused hardening for the Knowledge Quest Platform under task `render-atlas-production-readiness`. It retained same-origin localhost behavior, introduced exact CORS origins, and avoided assumptions about unresolved domains or memory budgets.

## Takeaway
- Configure exact browser origins with `CORS_ALLOWED_ORIGINS`; never combine credentials with wildcard origins.
- Keep `SameSite` explicit and validate `none` as production-only because it requires `Secure`.
- Keep legacy mock behavior hostname-gated and fail closed outside local development.
- Keep upload limits and only add aggregate concurrency limits with measured memory evidence.
- Preserve production OTP 503 behavior until a real provider is selected and verified.

## History
- 2026-12-01 (render-atlas-production-readiness): initial
