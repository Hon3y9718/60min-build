import { AppError } from "../lib/errors.js";
import { callOpenAiChat } from "./openai.js";
import {
  buildSynthesisSystemPrompt,
  buildSynthesisUserPrompt,
  parseSynthesisAnswer,
  type SynthesisAnswer,
  type SynthesisDocument,
} from "./synthesisPrompt.js";

/**
 * Combines already-extracted findings from one or more documents into a
 * single direct answer. See synthesisPrompt.ts for why this is a narrow,
 * deliberate exception to the "one document per prompt" rule rather than a
 * violation of it: this call never receives raw document text, only
 * findings that were already produced independently and already cite their
 * source document + a verbatim quote.
 */
export async function synthesizeAnswer(
  question: string,
  documents: SynthesisDocument[],
): Promise<SynthesisAnswer | null> {
  if (documents.length === 0) {
    return null;
  }

  const raw = await callOpenAiChat([
    { role: "system", content: buildSynthesisSystemPrompt() },
    { role: "user", content: buildSynthesisUserPrompt(question, documents) },
  ]);

  try {
    const validDocumentIds = new Set(documents.map((d) => d.documentId));
    return parseSynthesisAnswer(raw, validDocumentIds);
  } catch (err) {
    throw new AppError(502, `OpenAI returned an unusable synthesis response: ${(err as Error).message}`);
  }
}
