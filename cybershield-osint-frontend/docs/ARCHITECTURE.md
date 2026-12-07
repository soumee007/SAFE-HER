# Current Architecture

## System boundary

```text
Browser (React + TypeScript + Vite)
  ├─ Local UI state and user drafts ──> browser localStorage
  ├─ Explicitly requested Google Maps links ──> Google Maps
  └─ Optional same-origin-configurable HTTP API
       ├─ GET /api/v1/health
       ├─ GET /api/v1/modules
       ├─ POST /api/v1/image/inspect (consented, non-intimate file only)
       └─ /api/v1/sathi/entries (server API-key gated; no browser auth)
             └─ FastAPI ── SQLAlchemy ── PostgreSQL
```

The browser is the primary application today. Reports, contacts, evidence references, settings, and inclusive-place notes are not synchronized to PostgreSQL. The API is an optional service, not an authentication/session backend for the SPA.

## Frontend

- `src/main.tsx` mounts the React application.
- `src/App.tsx` owns section selection, local state, page components, search/command palette, activity center, and user-initiated flows.
- `src/styles.css` provides the dark responsive visual system, layout, controls, overlays, reduced-motion handling, and mobile breakpoints.
- `src/i18n.tsx` loads English and any generated locale catalogs; unsupported catalogs remain disabled.
- `VITE_API_BASE_URL` selects the optional API URL. Never put secrets in `VITE_` variables because they are delivered to the browser.
- Global search searches navigation labels and locally stored record titles/metadata only. It does not send queries to a server.
- The activity center is an index of locally saved report/evidence records, not a push notification or security-alert service.

## Backend and persistence

- FastAPI routes and CORS are configured in `backend/app/main.py`.
- `backend/app/db.py` constructs the SQLAlchemy engine/session from settings. `backend/app/models.py` currently defines `SathiEntry` and `AuditLog`.
- Startup calls `Base.metadata.create_all`; schema migrations and a versioned Alembic history are not configured.
- The optional API has database-aware health, capability reporting, API-key-gated SATHI entry CRUD, and limited image/video file-signature preflight. Preflight does not classify authenticity or identify people.
- PostgreSQL is the only service in `docker-compose.yml`; Redis, object storage, worker queues and WebSockets are not present.
- API key, database URL, and CORS settings are server-side environment configuration. Example values are local-development placeholders only.

## Trust and privacy boundaries

- No user authentication is implemented for the SPA. The SATHI API key is a local service gate, not a production end-user identity system.
- `localStorage` is accessible to scripts running in the same browser origin and is not encrypted. Do not treat local drafts as a secure evidence vault.
- Police, legal, map, emergency, and platform links are external actions. SAFE HER does not claim that a request was submitted or accepted.
- External AI, fraud, OTP, identity, police, and emergency integrations must remain explicitly unavailable until a provider is approved, authorized, configured server-side, and tested.

## Local ports and origins

- Vite development server: `http://localhost:5173` or `http://127.0.0.1:5173`.
- Optional API: `http://localhost:8000`.
- PostgreSQL: `localhost:5432` in local Compose.
- Default CORS permits both Vite loopback origins. Production must use explicit trusted HTTPS origins and secrets.
