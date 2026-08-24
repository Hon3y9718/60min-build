import { Router } from "express";
import { analyzeDocument } from "../services/analysis.js";
import { AppError } from "../lib/errors.js";
import { requireNonEmptyString } from "../lib/validation.js";
import { MAX_DOCUMENTS_PER_QUERY } from "../config/llm.js";

export const queryRouter = Router();

/**
 * Orchestrates analysis across multiple documents for one question.
 *
 * This does NOT send multiple documents to the LLM in one prompt — it calls
 * analyzeDocument() once per document id, sequentially, each with its own
 * single-document prompt (see analysisPrompt.ts). The response groups the
 * independently-produced, per-document findings together so a client can
 * render a cross-document comparison, but the model itself never sees more
 * than one document's content at a time.
 */
queryRouter.post("/api/query", async (req, res, next) => {
  try {
    const question = requireNonEmptyString(req.body?.question, "question");
    const documentIds = req.body?.documentIds;

    if (!Array.isArray(documentIds) || documentIds.length === 0) {
      throw new AppError(400, '"documentIds" is required and must be a non-empty array of document ids.');
    }
    if (!documentIds.every((id) => typeof id === "string" && id.trim().length > 0)) {
      throw new AppError(400, "Every entry in \"documentIds\" must be a non-empty string.");
    }

    const uniqueIds = Array.from(new Set(documentIds));
    if (uniqueIds.length > MAX_DOCUMENTS_PER_QUERY) {
      throw new AppError(400, `A single query can analyze at most ${MAX_DOCUMENTS_PER_QUERY} documents.`);
    }

    const results = [];
    for (const documentId of uniqueIds) {
      try {
        const result = await analyzeDocument(documentId, question);
        results.push({ ...result, status: "ok" as const });
      } catch (err) {
        results.push({
          documentId,
          status: "error" as const,
          error: err instanceof AppError ? err.message : "Analysis failed for this document.",
        });
      }
    }

    res.status(200).json({ question, results });
  } catch (err) {
    next(err);
  }
});
