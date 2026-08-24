import { SUPPORTED_DOCUMENT_TYPES } from "../config/upload.js";

export type DocType = "pdf" | "csv";

const PDF_MAGIC = Buffer.from("%PDF-", "latin1");

export function matchDocType(extension: string, mimeType: string): DocType | undefined {
  return Object.entries(SUPPORTED_DOCUMENT_TYPES).find(
    ([, def]) => def.extensions.includes(extension) && def.mimeTypes.includes(mimeType),
  )?.[0] as DocType | undefined;
}

export function passesMagicByteCheck(docType: DocType, buffer: Buffer): boolean {
  if (docType === "pdf") {
    return buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC);
  }
  // CSV has no magic number; reject content that looks binary (NUL bytes)
  // in a leading sample rather than plain text.
  const sample = buffer.subarray(0, 8000);
  return !sample.includes(0);
}
