import fs from "node:fs";
import path from "node:path";
import { db } from "../db/index.js";
import { AppError } from "../lib/errors.js";
import { matchDocType, passesMagicByteCheck } from "../lib/documentType.js";
import { extractPdfContent } from "./parsing/pdf.js";
import { extractCsvContent } from "./parsing/csv.js";
import type { DocumentRecord } from "./documents.js";

export type DocumentContentResult = {
  documentId: string;
  originalName: string;
  type: "pdf" | "csv";
  charCount: number;
  meta: Record<string, unknown>;
  content: string;
  extractedAt: string;
};

export type DocumentContentRow = {
  document_id: string;
  content_type: "pdf" | "csv";
  content_text: string;
  char_count: number;
  meta: string;
  extracted_at: string;
};

export function getDocumentOrThrow(documentId: string): DocumentRecord {
  const document = db.prepare("SELECT * FROM documents WHERE id = ?").get(documentId) as
    | DocumentRecord
    | undefined;
  if (!document) {
    throw new AppError(404, "Document not found.");
  }
  return document;
}

export function getParsedContentOrThrow(documentId: string): DocumentContentRow {
  const row = db.prepare("SELECT * FROM document_content WHERE document_id = ?").get(documentId) as
    | DocumentContentRow
    | undefined;
  if (!row) {
    throw new AppError(
      409,
      "Document has not been parsed yet. Call POST /api/documents/:id/parse first.",
    );
  }
  return row;
}

export async function extractDocumentContent(documentId: string): Promise<DocumentContentResult> {
  const document = getDocumentOrThrow(documentId);

  const extension = path.extname(document.stored_path).toLowerCase();
  const docType = matchDocType(extension, document.mime_type);
  if (!docType) {
    // Should not happen for documents accepted at upload time, but re-checked
    // here so parsing never trusts stale/tampered metadata.
    throw new AppError(400, "Document type is not supported for parsing.");
  }

  let buffer: Buffer;
  try {
    buffer = fs.readFileSync(document.stored_path);
  } catch {
    throw new AppError(410, "Stored file for this document is missing or unreadable.");
  }

  if (!passesMagicByteCheck(docType, buffer)) {
    db.prepare("UPDATE documents SET status = 'failed' WHERE id = ?").run(documentId);
    throw new AppError(422, "Stored file content no longer matches its declared type.");
  }

  let text: string;
  let meta: Record<string, unknown>;

  try {
    if (docType === "pdf") {
      const result = await extractPdfContent(buffer);
      text = result.text;
      meta = { pageCount: result.pageCount };
    } else {
      const result = extractCsvContent(buffer);
      text = result.text;
      meta = { rowCount: result.rowCount, columns: result.columns };
    }
  } catch (err) {
    db.prepare("UPDATE documents SET status = 'failed' WHERE id = ?").run(documentId);
    throw err;
  }

  const charCount = text.length;
  const extractedAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO document_content (document_id, content_type, content_text, char_count, meta, extracted_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(document_id) DO UPDATE SET
       content_type = excluded.content_type,
       content_text = excluded.content_text,
       char_count = excluded.char_count,
       meta = excluded.meta,
       extracted_at = excluded.extracted_at`,
  ).run(documentId, docType, text, charCount, JSON.stringify(meta), extractedAt);

  db.prepare("UPDATE documents SET status = 'parsed' WHERE id = ?").run(documentId);

  return {
    documentId,
    originalName: document.original_name,
    type: docType,
    charCount,
    meta,
    content: text,
    extractedAt,
  };
}
