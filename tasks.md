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
- [x] LLM client (direct API call via fetch, no SDK/proxy) — originally Groq (`openai/gpt-oss-120b`), switched to **OpenAI (`gpt-5-mini`)** after Groq quota was exhausted; confirmed live against the real API before switching. `backend/src/services/openai.ts`, `callOpenAiChat`
- [x] Per-document chunking (chunk long parsed content by paragraph/row, never mixes chunks across documents)
- [x] POST /api/documents/:id/analyze — single-document analysis, one LLM call per chunk, findings persisted
- [x] POST /api/query — multi-document orchestration, one analyze pass per document (never merges docs into one prompt), combined response, per-document error isolation
- [x] Detailed system/user prompt enforcing single-document scope, verbatim evidence requirement, facts-vs-interpretation separation (backend/src/services/analysisPrompt.ts)
- [x] Tests: prompt boundary (single call never contains >1 document's content, verified at both service and HTTP layer with mocked LLM client), findings persistence, malformed/unevidenced LLM output dropped, chunking, validation errors — 40 tests total, all passing
- [x] Live-verified against the real OpenAI API (not just mocks): single-doc analyze and multi-doc query, confirmed no cross-document leakage in real responses
- [x] Fixed a real latency incident (4+ min query → ~17s, ~14x): raised CHUNK_MAX_CHARS 12k→80k (63k-char doc: 6 chunks→1), added bounded concurrency for chunks/documents (`lib/concurrency.ts`), set `reasoning_effort: "minimal"` on the OpenAI call (~3x faster per call, no output-quality drop). Root-caused with real DB timestamps + live API before/after comparison, not guessed. Full writeup in `boundaries.md` §7, including RAG flagged as the next step beyond this.
- [x] Added a synthesis step (`services/synthesis.ts`, `synthesisPrompt.ts`) after a real usage gap: per-document tables with no direct answer to e.g. "should the bank give this loan." Combines already-extracted, already-cited findings (never raw document text) into one direct answer with per-point document attribution — deliberate, narrow, documented exception to the one-document-per-prompt rule (`boundaries.md` §8). Wired into both `/api/documents/:id/analyze` and `/api/query` (`answer`/`answerError` fields), fails gracefully without losing already-computed findings. Live-verified: correctly gave a reasoned "conditional caution, don't approve outright" assessment across 3 real documents, surfaced a real address-mismatch discrepancy, and refused a genuine embedded prompt-injection attempt in one document twice (extraction + synthesis layers). 52 backend tests total, all passing.

## Frontend
- [x] Init Vite + React + TypeScript project in `frontend/`
- [x] API client (upload, parse, query) + shared types mirroring backend responses (`frontend/src/api/`)
- [x] Upload section: multi-file picker, per-document status (uploading/uploaded/parsing/parsed/failed), graceful error display for rejected files (`UploadPanel.tsx`)
- [x] Query section: select one or more parsed documents, ask a question, submit to /api/query (`QueryPanel.tsx`)
- [x] Results section: findings grouped per document (never merged), evidence shown per finding, copy-to-clipboard (`ResultsPanel.tsx`)
- [x] vitest + React Testing Library setup (jsdom), `npm test` in frontend/
- [x] Live-verified in a real browser (not just mocked tests): upload → parse → ask a real question → evidence-backed findings rendered, using the actual running backend + OpenAI
- [x] Disabled dark mode (`color-scheme: light`, explicit body background/text) — was rendering with browser-default dark UA styling clashing with the app's light-only design
- [x] Wired the synthesis `answer`/`answerError` fields into `ResultsPanel.tsx` — rendered as a highlighted callout above the per-document tables (was built backend-first and initially missed on the frontend; caught immediately from live user feedback and fixed same-session). 25 frontend tests total, all passing.

## Docs
- [x] readme.md (architecture, assumptions, completed functionality, known limitations, security considerations, productionisation, tests, commit history)
- [x] API.md — living doc of all APIs with curl + explanation (update on every new/changed endpoint)
- [x] boundaries.md — dedicated analysis of enforced boundaries, deliberate scope cuts, real gaps, and strengths, including the latency incident root-cause + RAG as next step
