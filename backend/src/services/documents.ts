import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "../config/env.js";
import { db } from "../db/index.js";
import { AppError } from "../lib/errors.js";
import { matchDocType, passesMagicByteCheck } from "../lib/documentType.js";

function sanitizeOriginalName(originalName: string): string {
  return path.basename(originalName).replace(/[\x00-\x1F\x7F]/g, "").slice(0, 255) || "upload";
}

export type DocumentRecord = {
  id: string;
  original_name: string;
  stored_path: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  created_at: string;
};

export function saveUploadedDocument(file: Express.Multer.File): DocumentRecord {
  const extension = path.extname(file.originalname).toLowerCase();
  const docType = matchDocType(extension, file.mimetype);

  if (!docType) {
    throw new AppError(
      400,
      "Unsupported document type. Only PDF and CSV files are accepted, and the file extension must match its content type.",
    );
  }

  if (!passesMagicByteCheck(docType, file.buffer)) {
    throw new AppError(400, "File content does not match its declared type.");
  }

  const id = crypto.randomUUID();
  const storedFileName = `${id}${extension}`;

  const uploadDir = path.resolve(process.cwd(), env.uploadDir);
  fs.mkdirSync(uploadDir, { recursive: true });
  const storedPath = path.join(uploadDir, storedFileName);

  fs.writeFileSync(storedPath, file.buffer);

  const originalName = sanitizeOriginalName(file.originalname);

  db.prepare(
    `INSERT INTO documents (id, original_name, stored_path, mime_type, size_bytes, status)
     VALUES (?, ?, ?, ?, ?, 'uploaded')`,
  ).run(id, originalName, storedPath, file.mimetype, file.size);

  return db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRecord;
}
