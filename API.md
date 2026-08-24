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
