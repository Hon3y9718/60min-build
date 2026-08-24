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
- [x] Groq LLM client (direct API call via fetch, no SDK/proxy) — model `openai/gpt-oss-120b` (llama-3.3-70b-versatile was requested but is no longer in Groq's catalog; confirmed live against the real API before switching)
- [x] Per-document chunking (chunk long parsed content by paragraph/row, never mixes chunks across documents)
- [x] POST /api/documents/:id/analyze — single-document analysis, one LLM call per chunk, findings persisted
- [x] POST /api/query — multi-document orchestration, one analyze pass per document (never merges docs into one prompt), combined response, per-document error isolation
- [x] Detailed system/user prompt enforcing single-document scope, verbatim evidence requirement, facts-vs-interpretation separation (backend/src/services/analysisPrompt.ts)
- [x] Tests: prompt boundary (single call never contains >1 document's content, verified at both service and HTTP layer with mocked Groq), findings persistence, malformed/unevidenced LLM output dropped, chunking, validation errors — 40 tests total, all passing
- [x] Live-verified against the real Groq API (not just mocks): single-doc analyze and multi-doc query, confirmed no cross-document leakage in real responses

## Frontend
- [x] Init Vite + React + TypeScript project in `frontend/`
- [ ] API client (upload, parse, query) + shared types mirroring backend responses
- [ ] Upload section: multi-file picker, per-document status (uploading/uploaded/parsing/parsed/failed), graceful error display for rejected files
- [ ] Query section: select one or more parsed documents, ask a question, submit to /api/query
- [ ] Results section: findings grouped per document (never merged), evidence shown per finding, copy-to-clipboard
- [ ] vitest + React Testing Library setup (jsdom)
- [ ] Tests per section: upload, query, results, and one end-to-end flow test

## Docs
- [ ] readme.md (architecture, assumptions, completed functionality, known limitations, security considerations, productionisation, tests, commit history)
- [x] API.md — living doc of all APIs with curl + explanation (update on every new/changed endpoint)
