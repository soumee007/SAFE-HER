# NYRA / SAFE HER Project Audit

**Audit date:** 2026-12-06  
**Scope:** Existing workspace, frontend and optional API; no migration or replacement.

## Stack and project structure

- Frontend: React 19.3.1, TypeScript 7.0.2, Vite 8.4.1, and Lucide React 0.468.0. The installed frontend dependency versions were checked with `npm ls --depth=0`.
- Backend: FastAPI, SQLAlchemy 2.x, Pydantic Settings, Uvicorn, and Psycopg 3; compatible version ranges are in `backend/requirements.txt`.
- Database: PostgreSQL 16 via Docker Compose. Compose binds database and API ports to loopback.
- Frontend entry: `src/main.tsx`; page state and components are currently in `src/App.tsx`; visual system is in `src/styles.css`. There is no client-side router or separate component directory.
- Backend entry: `backend/app/main.py`; settings, SQLAlchemy models, and file preflight logic are in `backend/app/settings.py`, `backend/app/models.py`, and `backend/app/image_inspection.py`.
- Environment templates exist at the project root and under `backend/`. Real `.env` files are ignored and were not read or created during this audit.
- No Git repository metadata was available in this workspace at audit time. `node_modules/`, `dist/`, and Vite cache paths are now excluded by `.gitignore`.

## Existing behavior verified

- `npm run build` performs strict TypeScript checking followed by the Vite production build.
- The SPA has working section navigation for dashboard, Operations Center, SOS, Image Guard, evidence, threat graph, reporting, protection, research, cases, contacts, identity preview, and settings.
- User-created reports, contact data, evidence metadata, preferences, and the inclusive-place prototype use browser `localStorage`; that storage is not encrypted.
- The Operations Center calls the API health and module endpoints. Health checks PostgreSQL. Module status is descriptive and does not imply external integrations.
- Image Guard can request a limited file-property preflight for an explicitly consented, non-intimate file. The API limits size and request frequency and does not persist the file.
- SATHI entry CRUD endpoints are API-key gated. The browser does not call them; there is no user login/authentication implementation.
- Docker Compose provisions PostgreSQL and the optional API. SQLAlchemy creates tables at application startup; Alembic migrations are not present.
- Validation for this update: `npm run build` passed; all 8 backend unit tests passed; Docker Compose configuration validated and API/database containers were running with PostgreSQL healthy.
- Live `/api/v1/health` reported API healthy and database connected. CORS preflight returned the expected allow-origin for both `http://localhost:5173` and `http://127.0.0.1:5173`.
- Browser verification confirmed the `Ctrl+K` palette opens, filters to Research & Futures, navigates to that section, closes with Escape, and the local activity panel shows its honest empty state.

## Current gaps and boundaries

- No connected AI/deepfake or voice model, fraud feed, bank or telecom connection, police submission API, OTP/passkey provider, production identity service, or real-time emergency dispatch.
- Available police references open external destinations; a prepared report remains a user-controlled draft until an authority confirms receipt.
- The local resource map is private to one browser and is not a shared or verified community directory.
- No frontend test runner, automated accessibility suite, CI workflow, or production hosting configuration is included.
- Evidence and incident data in browser storage is not encrypted. This prototype must not be used to store intimate or highly sensitive case material.
- Translations beyond English are generated drafts and may be absent or incomplete.
- The provided Calcutta High Court and Jane Kaushik references are research leads, not verified legal citations; exact primary orders and case details need confirmation.

## Phase A result

Existing framework, dependencies, frontend navigation, API routes, database models, storage behavior, deployment configuration, and current integration limits are documented. The existing React/Vite architecture is retained.
