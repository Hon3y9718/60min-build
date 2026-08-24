import { Router } from "express";
import { analyzeDocument } from "../services/analysis.js";
import { synthesizeAnswer } from "../services/synthesis.js";
import { AppError } from "../lib/errors.js";
import { requireNonEmptyString } from "../lib/validation.js";
import { DOCUMENT_CONCURRENCY, MAX_DOCUMENTS_PER_QUERY } from "../config/llm.js";
import { mapWithConcurrency } from "../lib/concurrency.js";

export const queryRouter = Router();

/**
 * Orchestrates analysis across multiple documents for one question.
 *
 * Per-document extraction does NOT send multiple documents to the LLM in
 * one prompt — it calls analyzeDocument() once per document id, each with
 * its own single-document prompt (see analysisPrompt.ts), run concurrently
 * (bounded by DOCUMENT_CONCURRENCY) since documents are independent by
 * construction. After that, a separate synthesis call (services/synthesis.ts)
 * combines the ALREADY-EXTRACTED findings from every successfully-analyzed
 * document into one direct answer. That call never sees raw document
 * text — only small, already-cited findings — so it's a narrow, deliberate
 * extension of the boundary (facts may be combined once already extracted
 * and traceable) rather than a violation of it (raw documents are still
 * never merged). See boundaries.md for the full rationale.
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

    const results = await mapWithConcurrency(uniqueIds, DOCUMENT_CONCURRENCY, async (documentId) => {
      try {
        const result = await analyzeDocument(documentId, question);
        return { ...result, status: "ok" as const };
      } catch (err) {
        return {
          documentId,
          status: "error" as const,
          error: err instanceof AppError ? err.message : "Analysis failed for this document.",
        };
      }
    });

    const okResults = results.filter((r): r is Extract<(typeof results)[number], { status: "ok" }> => r.status === "ok");

    // Synthesis is a bonus on top of the per-document results, not a
    // prerequisite for them — if it fails, the caller still gets everything
    // that already succeeded, same error-isolation philosophy as above.
    let answer = null;
    let answerError: string | null = null;
    try {
      answer = await synthesizeAnswer(
        question,
        okResults.map((r) => ({ documentId: r.documentId, originalName: r.originalName, findings: r.findings })),
      );
    } catch (err) {
      answerError = err instanceof AppError ? err.message : "Synthesis failed.";
    }

    res.status(200).json({ question, answer, answerError, results });
  } catch (err) {
    next(err);
  }
});
