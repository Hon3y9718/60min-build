import crypto from "node:crypto";
import { db } from "../db/index.js";
import { AppError } from "../lib/errors.js";
import { CHUNK_CONCURRENCY, CHUNK_MAX_CHARS, MAX_CHUNKS_PER_DOCUMENT } from "../config/llm.js";
import { chunkDocumentContent } from "./chunking.js";
import { callOpenAiChat } from "./openai.js";
import { buildSystemPrompt, buildUserPrompt, parseFindings, type Finding } from "./analysisPrompt.js";
import { getDocumentOrThrow, getParsedContentOrThrow } from "./documentContent.js";
import { mapWithConcurrency } from "../lib/concurrency.js";

export type AnalyzeDocumentResult = {
  documentId: string;
  originalName: string;
  question: string;
  chunkCount: number;
  truncated: boolean;
  findings: Finding[];
};

export async function analyzeDocument(documentId: string, question: string): Promise<AnalyzeDocumentResult> {
  const document = getDocumentOrThrow(documentId);
  const content = getParsedContentOrThrow(documentId);

  const allChunks = chunkDocumentContent(content.content_type, content.content_text, CHUNK_MAX_CHARS);
  const truncated = allChunks.length > MAX_CHUNKS_PER_DOCUMENT;
  const chunks = allChunks.slice(0, MAX_CHUNKS_PER_DOCUMENT);

  const systemPrompt = buildSystemPrompt();

  const findingsPerChunk = await mapWithConcurrency(chunks, CHUNK_CONCURRENCY, async (chunkText, i) => {
    const userPrompt = buildUserPrompt({
      documentId,
      originalName: document.original_name,
      docType: content.content_type,
      question,
      chunkText,
      chunkIndex: i + 1,
      chunkCount: chunks.length,
    });

    const raw = await callOpenAiChat([
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ]);

    try {
      return parseFindings(raw);
    } catch (err) {
      throw new AppError(502, `OpenAI returned an unusable response for document ${documentId}: ${(err as Error).message}`);
    }
  });

  const findings = findingsPerChunk.flat();
  persistFindings(documentId, question, findings);

  return {
    documentId,
    originalName: document.original_name,
    question,
    chunkCount: chunks.length,
    truncated,
    findings,
  };
}

function persistFindings(documentId: string, question: string, findings: Finding[]): void {
  const insert = db.prepare(
    `INSERT INTO findings (id, document_id, query, finding) VALUES (?, ?, ?, ?)`,
  );
  const insertAll = db.transaction((items: Finding[]) => {
    for (const finding of items) {
      insert.run(crypto.randomUUID(), documentId, question, JSON.stringify(finding));
    }
  });
  insertAll(findings);
}
