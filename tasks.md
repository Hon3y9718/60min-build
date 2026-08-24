# Tasks

## Backend
- [x] Init Express + TypeScript project in `backend/` (ESM, tsx for dev, tsc for build)
- [x] Add helmet, cors, express-rate-limit
- [x] Setup SQLite db (better-sqlite3) with `documents` and `findings` tables
- [x] Setup core middlewares (helmet, cors allowlist, rate limit, json body parsing, 404 + error handler)
- [x] Create `.env` / `.env.example` with PORT, ALLOWED_HOSTS, GROK_API_KEY, DB_PATH, NODE_ENV
- [x] Spin up backend, verify health check, CORS allow/deny, 404 handling
- [x] Add first automated test (vitest + supertest) for health route and 404
- [x] Document upload endpoint (POST /api/documents): 10MB limit, mime-type + extension whitelist (PDF/CSV), magic-byte sniffing, random generated filenames, metadata in `documents` table
- [x] Tests for upload endpoint (accept valid, reject oversized/wrong-type/spoofed) — 7 tests, all passing
- [x] Isolate test DB/upload storage from dev data (vitest setup file, per-run temp dir) — fixes SQLite lock contention across test files
- [x] Document parsing endpoint (POST /api/documents/:id/parse): extract text/rows from PDF/CSV, re-validate type before parsing, store in `document_content` table scoped 1:1 to a document, response always tagged with documentId
- [x] Tests for parsing endpoint (PDF text extraction, CSV row/column extraction, corrupt/mismatched file rejection, 404 for unknown id, single-document scope + no cross-document content leakage) — 6 tests, all passing (21 total across suite)

## Frontend
- [x] Init Vite + React + TypeScript project in `frontend/`
- [ ] Basic app shell wired to backend health check

## Docs
- [ ] readme.md (architecture, assumptions, completed functionality, known limitations, security considerations, productionisation, tests, commit history)
- [x] API.md — living doc of all APIs with curl + explanation (update on every new/changed endpoint)
