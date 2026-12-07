# Implementation Roadmap

This roadmap is staged around the capabilities that can be responsibly verified. “Unavailable” means no connected provider or authority integration exists; it must not be represented as a live result.

## Phase A — Existing codebase audit · complete

- Confirmed React/Vite/TypeScript frontend, optional FastAPI/PostgreSQL backend, current API routes and SQLAlchemy models.
- Recorded working local flows, environment boundaries, test/build status and integration gaps in `PROJECT_AUDIT.md`.
- Added architecture and roadmap documentation without migrating or replacing the application.

## Phase B — Premium UI foundation · complete

- Retained the existing dark navy/cyan visual system and responsive navigation.
- Added a keyboard-accessible global search/command palette (`Ctrl+K` / `Cmd+K`) for app sections and local record metadata.
- Replaced the inert notification control with a local activity panel derived from actual saved reports/evidence; empty state explicitly says push alerts are unavailable.
- Preserved honest loading/error/empty states, reduced-motion support, prototype notices and user-controlled external actions.
- Added ignore rules for frontend dependencies, build output and Vite cache.

## Phase C — Connected dashboard and navigation · partial

- API and database health and module capability status are connected to the Operations Center.
- Next: make service errors/retry behavior consistent across pages; add dashboard metrics only from real authorized data sources.
- Do not add fabricated maps, alert counters, AI scores or incident statistics.

## Phase D — Backend and database foundations · partial

- Existing: FastAPI, PostgreSQL, SQLAlchemy models, health checks, bounded file preflight, API-key-gated SATHI routes.
- Next: define the product data model and threat model; add Alembic migrations, API-level tests and endpoint authorization before new persisted case workflows.
- Do not migrate local sensitive drafts to the server without an explicit consent, retention, access-control and deletion design.

## Phase E — Authentication and consent · not started

- Select an approved OTP/passkey provider and implement server-side session handling, consent records, expiry, recovery, rate limiting and audit behavior.
- Preserve anonymous reporting and never require Aadhaar for emergency access.
- Do not accept secrets in chat or expose provider credentials in frontend builds.

## Phase F — Media intelligence · not started

- Select a licensed, evaluated model and documented inference environment before presenting any model output.
- Specify calibration, false-positive review, privacy controls, abuse resistance and non-identification boundaries.
- Until then, retain file-property inspection only and report that no authenticity model is connected.

## Phases G–L — Evidence, protection, authorized integrations, mobile and release · not started

1. Evidence vault: encryption, access controls, retention, export/deletion and audit trail.
2. Women/child protection: safe-by-design reporting, trauma-informed review and specialist support channels.
3. Police and cybercrime connections: jurisdiction-specific official sources, approval and receipt confirmation before claiming submission.
4. Fraud/threat intelligence: authorized data feeds only; no bank/telecom access or external account actions without permission.
5. Mobile safety: platform permissions, transparent location sharing and tested failure/manual fallback behavior.
6. Release: automated frontend/backend/accessibility tests, security review, CI, deployment configuration, backups and operational monitoring.

## Exit criteria for any live integration

- Named provider/source, legal authorization, privacy impact assessment and data-retention agreement.
- Server-side credentials, least-privilege access and documented failure handling.
- Tests proving consent, authorization, error states, deletion and no success-shaped fallback.
- UI names the actual source/model/version and distinguishes real data from prototype or unavailable states.
