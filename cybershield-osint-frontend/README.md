# SAFE HER — Women’s Safety & Digital Protection

SAFE HER is a responsive prototype for consent-based emergency actions, incident preparation, digital-evidence references, and help finding official reporting and intimate-image removal resources. Its logo is the supplied SAFE HER mark.

## Run locally

Requirements: Node.js 20+ and npm. The optional Python API requires Docker Compose or Python 3.11+ with PostgreSQL.

```powershell
npm install
npm run dev
```

Open http://localhost:5173. Run strict TypeScript checks and the production build with:

```powershell
npm run build
```

## Run from another computer on the same Wi-Fi/LAN

The frontend now derives the optional API address from the page hostname. This avoids `localhost:8000` being resolved on the second device.

1. On the host computer, find the IPv4 address:

```powershell
ipconfig
```

Use the active Wi-Fi or Ethernet adapter address, for example `192.168.1.10`.

2. Start the frontend and Docker services on the host:

```powershell
npm run dev
docker compose up --build -d
```

3. Allow private-network TCP traffic in Windows Defender Firewall if prompted for Node.js and Docker Desktop. Do not expose ports through public/Internet port forwarding.

4. Open the frontend from the other device:

```text
http://192.168.1.10:5173
```

The page will call `http://192.168.1.10:8000`, and private-LAN origins are accepted by API CORS. Open `http://192.168.1.10:8000/api/v1/health` to verify the API. The database port remains loopback-only; only the frontend and optional API are shared. This setup is for trusted local networks, not public hosting.

To run the optional API and PostgreSQL locally, copy the root environment template and start Docker Compose:

```powershell
Copy-Item .env.example .env
notepad .env
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:8000/api/v1/health
Invoke-RestMethod http://localhost:8000/api/v1/modules
```

The database binds to localhost; the API port is exposed on all interfaces for local-network access. The Vite development server proxies `/api` to the local API, so HTTPS preview/tunnel pages use a same-origin API request instead of trying to contact an HTTP API from the browser. The example database password is for local development only. Set a private `POSTGRES_PASSWORD` in `.env` before any non-local use; keep it URL-safe (letters and numbers). The default CORS list allows the Vite origins `localhost:5173` and `127.0.0.1:5173`. `SATHI_API_KEY` is optional for health checks and gates the separate personal-data API routes. Do not put it in a `VITE_` variable: browser-bundled values are public. The account endpoints use exact configured CORS origins, salted PBKDF2 password hashes, 12-hour HttpOnly sessions, and a per-process request limit; non-loopback account access requires HTTPS. A temporary Cloudflare quick-tunnel URL expires and must be replaced with a fresh tunnel or permanent host. For production, configure the frontend's `VITE_API_BASE_URL` or same-origin reverse proxy, `CORS_ORIGINS`, HTTPS, private credentials, and ingress-level rate limits with trusted client-IP forwarding. Email ownership verification and password recovery are not implemented; do not use this prototype as a production identity provider.

To run the API without Docker, install Python dependencies from `backend`, configure `DATABASE_URL` and `SATHI_API_KEY` in a local `backend\.env`, start PostgreSQL separately, then run `uvicorn app.main:app --reload --port 8000`.

## Draft language catalogs

The interface lists 40 languages. Every listed locale is selectable immediately. Without a generated catalog, untranslated interface text is labeled as an English fallback and remains in English. Other options can receive machine-translated draft catalogs:

1. Install Python dependencies with `python -m pip install -r backend\requirements.txt`.
2. Add a Google Cloud Translation API key to `backend\.env` as `GOOGLE_TRANSLATE_API_KEY` (never put it in frontend variables or source control).
3. Run `npm run translate:generate`, then `npm run build`.

The generator sends only fixed strings from `src\locales\en.json` to Google Cloud Translation. It never sends incident drafts, reports, contact details, profile URLs, or uploaded files. Google Cloud Translation may incur charges. Drafts are unverified and may be inaccurate; the translated shell/Image Guard/support flow is only a subset of the application. Other screens and the incident statement template remain in English. Do not rely on machine translations for legal, police, emergency, or safety decisions without qualified review.

## Included workflows

- **SAFE HER SOS:** user-initiated India 112 call shortcut, browser voice command where supported, SMS composer for a saved trusted contact, optional camera capture, and user-consented map/location actions. Camera access needs HTTPS or localhost plus browser and operating-system permission. A capture is hashed locally; the photo itself is discarded, and only its metadata/hash is saved.
- **Image Guard:** the optional Python API checks PNG, JPEG, WEBP, and MP4 signatures, declared MIME type, filename extension, file size, and PNG dimensions. It accepts files up to 25 MB, requires explicit consent, reports API availability, and does not retain uploaded content. The original filename is not sent to the API. Uploads are temporarily processed; this is not antivirus/malware scanning, authenticity analysis, or person identification. The endpoint is limited to 20 requests per hour per client address per API process.
- **Operations Center:** a local-only queue of user-saved incident drafts, including an optional financial-fraud/account-compromise category. When the optional API is running, it displays live API/database health and module configuration from `/api/v1/health` and `/api/v1/modules`; connection failures are shown explicitly. No bank feeds, live fraud alerts, risk scores, account freezes, or payment reversals are connected. Contact banks through their official channels.
- **Research & Futures:** four research tracks covering Indian women's safety laws, current technology limits, AI/IoT/wearables, and future privacy/ethics. Includes a private, browser-local prototype for broad-area inclusive-place notes (washrooms, clinics, shelter resources and transit), with optional user-triggered Google Maps searches. Entries are not shared, verified or safety-rated by SAFE HER; the map does not provide safe-route guarantees. The Calcutta High Court (August 2021) and Jane Kaushik (2025) references are research leads from user-provided text, not verified legal citations; check primary judgments before relying on them.
- **Digital harassment response:** practical steps for doxxing and non-consensual image abuse, plus an optional local text-template generator for platform review requests. The entered URL stays in the current page and is only included in a file if the user downloads the draft. No web crawler, automated doxxing detector, metadata scrubber, deepfake classifier or takedown integration is connected.
- **Media review:** optional basic file properties and user-initiated local SHA-256 integrity records only. No synthetic-media probability, face matching, identity verification, or source-provenance claim is made.
- **Route planning:** user-entered or explicitly requested current-location directions open in Google Maps only after the user chooses the link. SAFE HER has no live danger feed, verified safe-zone map, or safety-rated route.
- **Intimate-image response:** official links for India’s Cyber Crime Portal and National Commission for Women, Google Search removal requests, Instagram reporting guidance, StopNCII (adults 18+), and NCMEC’s Take It Down (content created before age 18).
- **Local police/support map:** the user enters an area or explicitly grants browser location permission. A Google Maps search is embedded only after the user requests it. Listings are not verified by SAFE HER.
- **Evidence Vault and Cases:** local metadata/hashes and incident drafts. Report statements can be reviewed and exported, but are never submitted automatically.
- **Women & Child Protection:** separate draft categories for domestic violence/coercive control, dowry violence, forced pregnancy termination/coercion, violence against girl children, child abuse/neglect, child marriage, trafficking/exploitation, suspected non-consensual sexual contact during medical care, and other/unsure. Categories are user-selected and do not determine an offence. SAFE HER cannot detect, verify, or investigate events during medical care; reports remain user-provided drafts.
- **Anonymous reporting:** no account or reporter name is required to prepare an in-memory draft. Saving a local copy is opt-in. The app does not submit reports, and sharing identifying details with an external organization may identify the reporter.
- **Account access:** ordinary email/password registration and sign-in use the API database, salted PBKDF2 hashes, and expiring HttpOnly sessions. This is account access, not verification of a person's identity. Email ownership verification, password reset, and account recovery are not available. Do not use a production password in this prototype.
- **Quick exit:** replaces the current tab with `about:blank`. It does not erase browser history, downloads, screenshots, saved drafts, network records, or other tabs; it is not a guaranteed safe-exit mechanism.
- **Threat graph:** connections are created from saved user-selected incident/evidence references only, and remain labeled unverified.
- **Global search and activity:** `Ctrl+K` (or `Cmd+K`) opens local search over section names and saved record metadata. The activity popover shows locally saved report/evidence records only; it is not a push-notification or security-alert service.

## Project documentation

- [Project audit](docs/PROJECT_AUDIT.md)
- [Current architecture](docs/ARCHITECTURE.md)
- [Implementation roadmap](docs/IMPLEMENTATION_ROADMAP.md)

## Important limitations

SAFE HER is an independent prototype, not a government agency, police system, or emergency dispatch service. It cannot remove online content, verify police-station listings, notify police or contacts automatically, confirm a complaint was received, or register an FIR. External links open the relevant organization for the user to complete its process. Removal depends on the platform or search provider; no outcome is guaranteed.

The FIR workflow is a preparation aid, not an FIR, legal opinion, or submission. Authorities decide how to classify a report and whether to register an FIR. For immediate danger in India, call 112 directly.

Evidence and report drafts are stored in browser `localStorage`, which is not encrypted. Do not store sensitive case material or intimate files in this prototype. Never send intimate/private media or suspected child sexual abuse material to the Python API. For intimate images, use the linked specialist services directly; do not download or redistribute the media. The Python endpoint receives an explicitly consented non-intimate file for transient request processing; the application does not persist its contents, but the service operator and hosting infrastructure may process transfer metadata or temporary request data.

The language selector supports 40 locale codes, but generated catalogs are not included in the repository. Until the translation command has been run, non-English options remain disabled.

## Technology

- React + strict TypeScript + Vite
- FastAPI + SQLAlchemy + PostgreSQL (optional API)
- Responsive CSS, CSS 3D surfaces, and Lucide icons

There is no connected AI provider, police API, Rajasthan police directory, verified NGO/support directory, encrypted cloud vault, production-grade authentication, email verification/recovery, SMS OTP, passkey, or Aadhaar/ID-provider verification. The API module list distinguishes report preparation, basic file-property checks and official links from real fraud monitoring, deepfake detection, police submission or OTP verification; those external services still require approved providers, credentials and authorization. Case references are generated locally and are not authority complaint numbers or tracking IDs. Run API unit tests from the backend directory with `python -m unittest discover -s tests`.
