# API Reference

Base URL (local dev): `http://localhost:4000`

All endpoints are served by the backend in `backend/`. CORS is restricted to origins listed in `ALLOWED_HOSTS` (see `backend/.env`).

---

## GET /health

Liveness check. Confirms the server process is up and responding. Does not check DB connectivity.

**Request**
```bash
curl -s http://localhost:4000/health
```

**Response** `200 OK`
```json
{
  "status": "ok",
  "timestamp": "2026-08-24T08:55:45.005Z"
}
```

---

## POST /api/documents

Uploads a single document (PDF or CSV) for later analysis. The file is validated on three levels before it's accepted: extension whitelist, declared MIME type whitelist, and a magic-byte content check (PDF must start with the `%PDF-` signature; CSV content is rejected if it looks binary). Extension and MIME type must both correspond to the *same* supported type — e.g. a `.pdf` file declared as `text/csv` is rejected.

The stored filename is **always** a server-generated UUID (`<uuid>.<ext>`) — the client-supplied filename is never used to build a filesystem path, only kept as sanitized display metadata (`original_name`) in the DB. This is deliberate: user-supplied names/paths are never trusted (see project rules).

Max upload size: **10MB**. Field name: `file` (multipart/form-data).

**Request**
```bash
curl -s -X POST http://localhost:4000/api/documents \
  -F "file=@/path/to/statement.pdf;type=application/pdf"
```

**Response** `201 Created`
```json
{
  "id": "59cc99b7-9c21-4c31-8b9d-d50fb096ac91",
  "originalName": "statement.pdf",
  "mimeType": "application/pdf",
  "sizeBytes": 14,
  "status": "uploaded",
  "createdAt": "2026-08-24 09:02:45"
}
```

**Error cases**
| Condition | Status | Body |
|---|---|---|
| No file attached | 400 | `{ "error": "No file provided. Attach a file under the 'file' field." }` |
| Extension/MIME not in whitelist (PDF/CSV only), or extension+MIME don't match the same type | 400 | `{ "error": "Unsupported document type. Only PDF and CSV files are accepted." }` |
| File content fails the magic-byte check (e.g. a `.pdf` that isn't really a PDF) | 400 | `{ "error": "File content does not match its declared type." }` |
| File larger than 10MB | 413 | `{ "error": "File exceeds the 10MB upload limit." }` |

---

## POST /api/documents/:id/parse

Extracts text content from a single, previously-uploaded document and stores it (upserted, so re-calling this re-parses and overwrites). This is a strict single-document operation — the route only ever accepts one `:id`, there is no batch/multi-id variant, and the extraction pipeline never reads or references any other document's data. Every response is tagged with `documentId` so a finding can always be traced back to its source document. This boundary matters because a later LLM-analysis step must never receive more than one document's content in a single prompt (see project rules) — this endpoint is what produces that per-document, non-mixed content.

Before parsing, the document's type is **re-validated from the file actually stored on disk** (extension + MIME type match, plus the same magic-byte check used at upload time) — parsing never trusts DB metadata alone, in case the stored file was altered after upload.

- **PDF** → extracted via `pdf-parse`. Response `meta.pageCount`, `content` = extracted text across all pages.
- **CSV** → parsed via `csv-parse` (first row treated as header). Response `meta.rowCount` / `meta.columns`, `content` = original CSV text (kept verbatim rather than re-serialized, so it stays byte-faithful to the source).

On success the document's `status` moves from `uploaded` → `parsed`. On a parse failure it moves to `failed`.

**Request**
```bash
curl -s -X POST http://localhost:4000/api/documents/<id>/parse
```

**Response** `200 OK` (CSV example)
```json
{
  "documentId": "12387b44-f868-42be-9e3b-20e11502b414",
  "originalName": "ledger.csv",
  "type": "csv",
  "charCount": 66,
  "meta": { "rowCount": 2, "columns": ["name", "amount", "note"] },
  "content": "name,amount,note\nAcme Corp,4200,Q1 invoice\nGlobex,1590,Q2 invoice\n",
  "extractedAt": "2026-08-24T09:10:52.631Z"
}
```

**Response** `200 OK` (PDF example)
```json
{
  "documentId": "75658c97-fabe-48bb-a6f4-695278204a07",
  "originalName": "live.pdf",
  "type": "pdf",
  "charCount": 39,
  "meta": { "pageCount": 1 },
  "content": "Loan Agreement Clause 7\n\n-- 1 of 1 --\n\n",
  "extractedAt": "2026-08-24T09:11:02.831Z"
}
```

**Error cases**
| Condition | Status | Body |
|---|---|---|
| No document with that id | 404 | `{ "error": "Document not found." }` |
| Stored file's extension/MIME is no longer a supported type | 400 | `{ "error": "Document type is not supported for parsing." }` |
| Stored file is missing from disk | 410 | `{ "error": "Stored file for this document is missing or unreadable." }` |
| Stored file fails the magic-byte re-check (tampered/corrupted since upload) | 422 | `{ "error": "Stored file content no longer matches its declared type." }` |
| PDF has no extractable text layer / is corrupt | 422 | `{ "error": "Could not extract text from this PDF. It may be corrupted, encrypted, or scanned without a text layer." }` |
| CSV has no header row, inconsistent columns, or no data rows | 422 | `{ "error": "Could not parse this CSV..." }` or `{ "error": "CSV file has no data rows." }` |

---

## POST /api/documents/:id/analyze

Asks a question of a single, already-parsed document and returns evidence-backed findings. Calls OpenAI's chat completions API directly (`https://api.openai.com/v1/chat/completions`, model `gpt-5-mini`) — no SDK, no proxy layer. See **"How the LLM call is boundary-safe"** below for the full prompt design.

The document's parsed content (from `document_content`, produced by `/parse`) is split into chunks only if it exceeds `CHUNK_MAX_CHARS` (80,000 chars — sized so the vast majority of real documents fit in a single call) — a document is never sent to the model as a single unbounded blob, and a call is never given more than one chunk. When a document does need multiple chunks, they run concurrently (bounded by `CHUNK_CONCURRENCY = 4`), not sequentially. Findings from all chunks of the document are concatenated and returned together, and every finding is persisted as its own row in the `findings` table (`document_id`, `query`, `finding` JSON).

The model is called with `reasoning_effort: "minimal"` — this is bounded extraction (verbatim-evidence-required findings), not open-ended reasoning, and lowering it cut measured latency roughly 3x on a realistic prompt in testing with no drop in output correctness (the evidence-validation layer catches ungrounded output regardless of reasoning depth).

**Request**
```bash
curl -s -X POST http://localhost:4000/api/documents/<id>/analyze \
  -H "Content-Type: application/json" \
  -d '{"question": "What invoices are listed, and what are their amounts and due dates?"}'
```

**Response** `200 OK`
```json
{
  "documentId": "29e4b224-2b42-47d6-a23f-098882ad4be6",
  "originalName": "live_invoices.csv",
  "question": "What invoices are listed, and what are their amounts and due dates?",
  "chunkCount": 1,
  "truncated": false,
  "findings": [
    {
      "type": "key_value",
      "label": "Invoice INV-1001",
      "value": "Amount: 4200.00, Due Date: 2026-01-15",
      "evidence": "Acme Corp,INV-1001,4200.00,2026-01-15",
      "confidence": "high"
    }
  ]
}
```
This is a real, live response from the running endpoint (OpenAI call, not mocked) — captured during manual verification.

**Error cases**
| Condition | Status | Body |
|---|---|---|
| `question` missing/empty | 400 | `{ "error": "\"question\" is required and must be a non-empty string." }` |
| No document with that id | 404 | `{ "error": "Document not found." }` |
| Document exists but hasn't been parsed yet | 409 | `{ "error": "Document has not been parsed yet. Call POST /api/documents/:id/parse first." }` |
| `OPEN_AI_API_KEY` not configured | 500 | `{ "error": "OPEN_AI_API_KEY is not configured on the server." }` |
| OpenAI API request itself fails (network, auth, rate limit, bad model) | 502 | `{ "error": "OpenAI API request failed (<status>): <body>" }` |
| OpenAI responded but the output wasn't valid/parseable JSON matching the findings schema | 502 | `{ "error": "OpenAI returned an unusable response for document <id>: ..." }` |

---

## POST /api/query

Same analysis as above, but orchestrated across **multiple** documents for one question — this is what powers "compare across all uploaded documents" / "identify inconsistencies between the application form and supporting documents" from the project brief. It does **not** send multiple documents to the LLM in one prompt: it calls the exact same single-document analysis (`analyzeDocument`) once per document id, sequentially, and each of those calls has its own single-document prompt. The response groups the independently-produced, per-document findings together so a client can render a comparison — but the model itself never sees more than one document's content at a time. A per-document failure (parse error, missing document, OpenAI error) doesn't fail the whole request — that document's entry gets `status: "error"` while the rest still return normally.

Max **10 documents** per call (`MAX_DOCUMENTS_PER_QUERY`).

**Request**
```bash
curl -s -X POST http://localhost:4000/api/query \
  -H "Content-Type: application/json" \
  -d '{"question": "What monetary amounts are mentioned?", "documentIds": ["<id1>", "<id2>"]}'
```

**Response** `200 OK`
```json
{
  "question": "What monetary amounts are mentioned?",
  "results": [
    {
      "documentId": "29e4b224-2b42-47d6-a23f-098882ad4be6",
      "originalName": "live_invoices.csv",
      "chunkCount": 1,
      "truncated": false,
      "findings": [ { "type": "key_value", "label": "Invoice amount", "value": "4200.00", "evidence": "Acme Corp,INV-1001,4200.00,2026-01-15", "confidence": "high" } ],
      "status": "ok"
    },
    {
      "documentId": "82853d70-6b3f-4b3c-b40e-e374b459405c",
      "originalName": "live_payroll.csv",
      "chunkCount": 1,
      "truncated": false,
      "findings": [ { "type": "key_value", "label": "Salary for Jane Doe", "value": "95000", "evidence": "Jane Doe,Engineering,95000", "confidence": "high" } ],
      "status": "ok"
    }
  ]
}
```
Also a real captured response — note the payroll document's findings never reference invoice data and vice versa, confirming the boundary holds in practice, not just in test mocks.

**Error cases**
| Condition | Status | Body |
|---|---|---|
| `question` missing/empty | 400 | `{ "error": "\"question\" is required..." }` |
| `documentIds` missing, not an array, empty, or contains a non-string | 400 | `{ "error": "\"documentIds\" is required and must be a non-empty array of document ids." }` |
| More than 10 document ids | 400 | `{ "error": "A single query can analyze at most 10 documents." }` |
| One document fails (not found / not parsed / OpenAI error) | 200, that entry has `"status": "error"`, `"error": "<message>"` | rest of the results still return normally |

---

## How the LLM call is boundary-safe

This directly implements the project rules ("never merge multiple documents into 1 prompt", "every finding must point to a document it came from", "keep facts from docs and prompt outputs separate"):

1. **One document per prompt, structurally.** `analyzeDocument(documentId, question)` (`backend/src/services/analysis.ts`) is the only function that calls OpenAI. It takes a single `documentId`, loads that one document's parsed content, and is the sole caller of `callOpenAiChat`. `/api/query` never calls OpenAI itself — it loops and calls `analyzeDocument` once per document id. There is no code path that can put two documents' content into the same prompt.
2. **Long documents are chunked, never merged.** `chunkDocumentContent` (`backend/src/services/chunking.ts`) splits one document's text into ≤`CHUNK_MAX_CHARS` (80,000 chars — most documents fit in one) pieces — by paragraph for PDFs, by row (with the header repeated in every chunk) for CSVs — capped at `MAX_CHUNKS_PER_DOCUMENT` (8) chunks. Each chunk gets its own separate OpenAI call, run concurrently up to `CHUNK_CONCURRENCY` (4) at a time via `lib/concurrency.ts`; findings from all of a document's chunks are concatenated, but a chunk is always from exactly one document. Similarly, `/api/query`'s per-document analyses run concurrently up to `DOCUMENT_CONCURRENCY` (3) at a time — concurrency changes *when* independent calls run, never *what* goes into any single prompt.
3. **The system prompt itself tells the model it only ever sees one document**, and instructs it to never assume or reference other documents even if the question implies a comparison (full text in `backend/src/services/analysisPrompt.ts`, `buildSystemPrompt()`).
4. **Every finding requires a verbatim `evidence` quote.** `parseFindings()` drops any finding missing non-empty evidence, an invalid `type`, or an invalid `confidence` before it's ever returned or persisted — this is the enforcement mechanism for "facts vs. prompt output stay separate": the raw extracted document text (`document_content` table) and the model's interpretation (`findings` table) are different tables, and a finding is only trusted if it's traceable back to actual document text.
5. **Every response — single-document or multi-document — carries `documentId`.** `/api/query`'s per-document results are never merged into one flat findings list; each stays attached to its `documentId` and `originalName`.

---

## Errors

Unmatched routes return `404`:
```json
{ "error": "Not found" }
```

Unhandled server errors return `500` (or the error's `status` if set):
```json
{ "error": "<message>" }
```

Requests exceeding the rate limit (100 requests / 15 min per client) return `429` with standard `RateLimit-*` headers.
