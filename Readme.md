# Document Intelligence Workbench

Upload PDF/CSV documents, ask questions, and get findings that are always traceable back to the specific document they came from.

---

## 1. Architecture

Monorepo with a clear backend/frontend boundary:

```
backend/    Express + TypeScript API, SQLite storage, OpenAI-backed analysis
frontend/   Vite + React + TypeScript UI
API.md      Living reference for every endpoint (curl + explanation)
tasks.md    Running build log (backend-first, then frontend)
```

### Backend (`backend/src`)

```
config/     env.ts (typed env access), upload.ts (file-type whitelist), llm.ts (model/chunk sizing)
db/         SQLite connection + schema (documents, document_content, findings)
lib/        errors.ts (AppError), documentType.ts (shared type/magic-byte validation), validation.ts
middleware/ upload.ts (multer config), errorHandler.ts
services/   documents.ts (upload), documentContent.ts (parse), parsing/{pdf,csv}.ts,
            chunking.ts, analysisPrompt.ts, analysis.ts (orchestration), openai.ts (LLM client)
routes/     health.ts, documents.ts, query.ts
```

**Request pipeline:** `helmet → cors (ALLOWED_HOSTS allowlist) → express-rate-limit → express.json → routes → 404 → centralized error handler`.

**Data flow, one document at a time:**

1. `POST /api/documents` — multer receives the file in memory, `services/documents.ts` validates extension + MIME + magic bytes, writes it to disk under a **server-generated UUID filename** (the client's filename is never used to build a path), and inserts a row into `documents`.
2. `POST /api/documents/:id/parse` — re-reads the file from disk, **re-validates its type** (extension/MIME/magic-bytes again — never trusts stored metadata alone), extracts text via `pdf-parse` or `csv-parse`, and stores it in `document_content` (one row per document, 1:1).
3. `POST /api/documents/:id/analyze` / `POST /api/query` — `services/analysis.ts` is the **only** code path that calls the LLM. It loads one document's parsed content, splits it into chunks (`services/chunking.ts`) if needed, and calls OpenAI once per chunk — never more than one document's content in a single prompt. Findings are validated (`analysisPrompt.ts: parseFindings`) and persisted to `findings`, each tagged with `document_id`.

See `API.md` → **"How the LLM call is boundary-safe"** for the detailed enforcement mechanism (prompt design + runtime validation).

### Frontend (`frontend/src`)

```
api/        client.ts (fetch wrappers), types.ts (mirrors backend response shapes)
components/ UploadPanel, QueryPanel, ResultsPanel — presentational, driven by props/callbacks
App.tsx     owns state, orchestrates upload → parse → query
```

`App.tsx` runs the upload→parse pipeline per file (each tracked independently by a client-side id, so one failing file doesn't affect others), then lets the user select any number of successfully-parsed documents and ask a question via `/api/query`. Results render grouped by document with a per-document "Copy" button.

### Data model (SQLite)

- `documents` — id (uuid), original_name (sanitized, display-only), stored_path, mime_type, size_bytes, status (`uploaded → parsed/failed`), created_at
- `document_content` — document_id (PK, 1:1 with documents), content_type, content_text, char_count, meta (JSON), extracted_at
- `findings` — id, document_id (FK), query, finding (JSON: type/label/value/evidence/confidence), created_at

The 1:1 `document_content` and FK'd `findings` schema is itself part of the "never mix documents" guarantee — there's no table shape that could hold more than one document's content at a time.

---

## 2. Assumptions

- **Supported types are strictly PDF and CSV**, per the project brief — anything else is rejected at upload with a clear error, not silently ignored.
- **CSV's first row is always a header row.** Header-less CSVs will have their first data row misread as column names.
- **10MB upload limit** and **80,000-char / 8-chunk analysis budget per document** are reasonable defaults for the kind of financial/legal documents described in the brief, not hard product requirements — tunable in `config/upload.ts` / `config/llm.ts`.
- **A document must be explicitly parsed before it can be analyzed** (`/parse` then `/analyze` or `/query`) — the frontend does this automatically right after upload, but the API itself doesn't auto-chain them, so a document's `document_content` row is always the result of an explicit, inspectable step.
- **One LLM call per document chunk, run with bounded concurrency** (`CHUNK_CONCURRENCY = 4` within a document, `DOCUMENT_CONCURRENCY = 3` across documents in `/api/query`) rather than fully sequential or fully unbounded — this was a deliberate fix after a real multi-minute latency issue during manual testing (see `boundaries.md` §7 for the root-cause analysis and measured before/after numbers).
- **No dedup/consolidation across chunks of the same long document** — each chunk's findings are concatenated as-is. Acceptable for the current scope; flagged below as a limitation.
- **CORS allowlist assumes local dev** (`http://localhost:5173`) — production origins would need to be added to `ALLOWED_HOSTS`.

---

## 3. Completed functionality

**Backend**
- Express + TypeScript, ESM, helmet/cors/express-rate-limit, SQLite (better-sqlite3)
- `POST /api/documents` — upload with 10MB limit, extension+MIME whitelist, magic-byte content verification, random generated filenames
- `POST /api/documents/:id/parse` — PDF/CSV text extraction, re-validated file type, structured metadata (page count / row+column count)
- `POST /api/documents/:id/analyze` — single-document Q&A against OpenAI, evidence-backed structured findings, persisted
- `POST /api/query` — multi-document orchestration (one isolated LLM call per document), per-document error isolation, combined response
- Full error handling: 400/404/409/410/413/422/429/500/502 mapped to specific, real failure conditions (see `API.md`)

**Frontend**
- Upload section — multi-file picker, per-file status (uploading/uploaded/parsing/parsed/failed) with inline error messages
- Query section — select any number of parsed documents, ask a question
- Results section — findings grouped per document (never merged), each with type/label/value/evidence/confidence, and a copy-to-clipboard button per document
- All three sections wired end-to-end to the real backend and manually verified in an actual browser (not just component tests)

**Tests:** 40 backend + 22 frontend = **62 automated tests**, all passing (`npm test` in each of `backend/` and `frontend/`).

---

## 4. Known limitations

- **No auth/multi-tenancy.** Any client that can reach the API can upload/query any document. Fine for a local single-user workbench, not for shared/production use as-is (see §6).
- **No true cross-document reasoning.** `/api/query` runs independent per-document analysis and returns results side by side — it does not run a second pass that directly compares extracted facts across documents. This is a deliberate tradeoff for the "never merge documents in one prompt" rule (see `API.md`), but it means the UI/consumer, not the model, is responsible for spotting a discrepancy that spans two documents.
- **No de-duplication across chunks.** A long, chunked document's findings are the raw concatenation of each chunk's output — a fact that happens to be re-stated in two chunks would produce two findings.
- **No OCR.** Scanned/image-only PDFs with no text layer fail parsing with a clear error rather than being silently skipped, but there's no fallback text extraction.
- **No retry/backoff on LLM calls.** A transient OpenAI error surfaces immediately as a 502 rather than being retried.
- **SQLite, single file, no migrations tooling.** Schema changes are additive `CREATE TABLE IF NOT EXISTS` statements in `db/index.ts` — fine at this scale, not how you'd manage schema evolution at production scale.
- **Findings history has no read endpoint.** Every analysis re-runs the LLM and persists new rows to `findings`; there's no `GET` to list past findings for a document without re-querying.
- **Frontend has no automated CSS/visual regression testing** and hasn't been checked against WCAG contrast/keyboard-nav in detail — functional accessibility (labels, semantic HTML) is in place, but not audited.

---

## 5. Security considerations

- **Untrusted filenames/paths are never trusted.** Every uploaded file is stored under a server-generated UUID; the client-supplied name is sanitized (control characters stripped) and kept purely as display metadata, never used to construct a filesystem path. This closes path traversal via filename.
- **Defense-in-depth file-type validation.** Extension whitelist + declared MIME type whitelist + actual magic-byte content check, all three required to agree, both at upload time *and again* at parse time (in case the file on disk was altered between the two steps).
- **10MB upload limit enforced server-side** via multer, not just client-side — a request bypassing the frontend entirely still can't exceed it.
- **`helmet`** for standard security headers, **CORS allowlist** (`ALLOWED_HOSTS`) rather than a wildcard, **express-rate-limit** (100 req/15min) against abuse.
- **Parameterized SQL throughout** (better-sqlite3 `prepare().run()`), no string-built queries — no SQL injection surface.
- **Secrets never committed.** `.env` is gitignored in both `backend/` and `frontend/`; only `.env.example` (no real values) is tracked. Verified via `git ls-files` before writing this doc.
- **LLM output is never trusted blindly.** Every finding requires a verbatim `evidence` quote traceable to the source document; anything missing that, or with an invalid `type`/`confidence`, is dropped before it's returned or persisted (`parseFindings` in `analysisPrompt.ts`). This also protects against prompt-injection-style content embedded in an uploaded document trying to make the model assert something ungrounded — a fabricated "finding" with no real quote to back it doesn't survive validation.
- **Gaps, honestly:** no authentication/authorization (anyone reaching the API can access any document), no virus/malware scanning of uploaded files, no encryption at rest for stored files or the SQLite DB, no audit log of who queried what.

---

## 6. How the solution would be productionised

- **Auth & multi-tenancy.** Add a real identity layer (e.g. session/JWT auth), scope `documents`/`findings` rows to a user or workspace, and enforce it in every query — right now everything is globally visible.
- **Object storage instead of local disk.** Swap `UPLOAD_DIR`'s local filesystem writes for S3/GCS with per-tenant prefixes and server-side encryption; keeps the app stateless and horizontally scalable.
- **Managed Postgres instead of SQLite.** SQLite is a great fit for a single-process local build; a real deployment needs concurrent writers, backups, and migrations — move to Postgres with a proper migration tool (e.g. Prisma/Drizzle migrations) replacing the current `CREATE TABLE IF NOT EXISTS` bootstrap.
- **Background job queue for analysis.** `/analyze` and `/query` currently block on synchronous LLM calls; under real load (large documents, many chunks) this should move to a queue (e.g. BullMQ/SQS) with a job-status endpoint the frontend polls, instead of holding an HTTP request open.
- **Retries + circuit breaking on the OpenAI call**, plus structured request logging/tracing (a request id threaded through upload → parse → analyze) for debugging a specific document's journey.
- **Malware/AV scanning** of uploaded files before they're persisted or parsed.
- **Secrets management** (e.g. AWS Secrets Manager / Vault) instead of a `.env` file; rotate the OpenAI key regularly.
- **Observability:** structured logs (replace `console.log`/`console.error`), metrics (upload success rate, parse failure rate, LLM latency/cost per request), and alerting on elevated 5xx/502 rates.
- **CI pipeline** running `npm test` + `tsc --noEmit` for both `backend/` and `frontend/` on every PR, plus a build step, before merge.
- **Rate limiting per-user** rather than the current global IP-based limiter, once auth exists.
- **Cost controls on LLM usage** — the chunk/document caps already bound worst-case cost per request; production would add per-tenant usage quotas.

---

## 7. Automated tests

62 tests total, all passing. A few of the most meaningful ones:

- **`backend/src/routes/query.test.ts`** — *"analyzes each document independently and never sends more than one document's content in a single OpenAI call"*: uploads two documents with distinct secret-token markers, mocks the LLM client, and asserts **no single call's prompt contains both markers** — a direct test of the project's core "never merge documents in one prompt" rule, not just a happy-path check.
- **`backend/src/services/analysisPrompt.test.ts`** — verifies `parseFindings` drops any finding missing verbatim evidence or with an invalid type/confidence, i.e. the mechanism that keeps facts and model interpretation separated and traceable.
- **`frontend/src/App.test.tsx`** — full end-to-end flow test (upload → parse → select → ask → see findings) against a mocked API client, plus dedicated tests for graceful upload/parse/query failure handling.

Run them:
```bash
cd backend && npm test    # 40 tests
cd frontend && npm test   # 22 tests
```

All backend LLM-calling endpoints were also **manually verified against the real OpenAI API** (not just mocks) — see `API.md` for captured live responses — and the full frontend flow was driven through an actual running Chrome browser against the real backend.

---

## 8. Clear commit history

Commits so far, newest first (see `git log`):

```
cfcce8b Completed
fe7c8de Added a summary card
f0944b2 Improved LLM Latency
97121a5 Connected APIs with frontend
5725c93 Document Parsing and query with LLM And basic frontend
423ba5c upload/parse document
1e0190c Added Claude.md
```

Each commit corresponds to a complete, working slice of the system (backend upload/parse → backend LLM + basic frontend wiring → frontend test coverage → latency fix → answer synthesis + UI wiring), matching `tasks.md`'s backend-first-then-frontend build order. No `.env`/secret values are committed at any point (verified via `git ls-files`).

Work done in this pass (LLM provider switch, frontend hardening, this document) is currently **uncommitted** — per this project's working agreement, commits are made by the user, not automatically by the assistant.
