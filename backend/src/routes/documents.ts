import { Router } from "express";
import { MulterError } from "multer";
import { uploadSingleDocument } from "../middleware/upload.js";
import { saveUploadedDocument } from "../services/documents.js";
import { extractDocumentContent } from "../services/documentContent.js";
import { analyzeDocument } from "../services/analysis.js";
import { synthesizeAnswer } from "../services/synthesis.js";
import { AppError } from "../lib/errors.js";
import { requireNonEmptyString } from "../lib/validation.js";

export const documentsRouter = Router();

documentsRouter.post("/api/documents", (req, res, next) => {
  uploadSingleDocument(req, res, (err: unknown) => {
    if (err instanceof MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        next(new AppError(413, "File exceeds the 10MB upload limit."));
        return;
      }
      next(new AppError(400, err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }

    if (!req.file) {
      next(new AppError(400, "No file provided. Attach a file under the 'file' field."));
      return;
    }

    try {
      const document = saveUploadedDocument(req.file);
      res.status(201).json({
        id: document.id,
        originalName: document.original_name,
        mimeType: document.mime_type,
        sizeBytes: document.size_bytes,
        status: document.status,
        createdAt: document.created_at,
      });
    } catch (saveErr) {
      next(saveErr);
    }
  });
});

documentsRouter.post("/api/documents/:id/parse", async (req, res, next) => {
  try {
    const result = await extractDocumentContent(req.params.id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

documentsRouter.post("/api/documents/:id/analyze", async (req, res, next) => {
  try {
    const question = requireNonEmptyString(req.body?.question, "question");
    const result = await analyzeDocument(req.params.id, question);

    // Synthesis is a bonus on top of the extraction result, not a
    // prerequisite for it — if it fails, the caller still gets the
    // already-computed findings.
    let answer = null;
    let answerError: string | null = null;
    try {
      answer = await synthesizeAnswer(question, [
        { documentId: result.documentId, originalName: result.originalName, findings: result.findings },
      ]);
    } catch (err) {
      answerError = err instanceof AppError ? err.message : "Synthesis failed.";
    }

    res.status(200).json({ ...result, answer, answerError });
  } catch (err) {
    next(err);
  }
});
