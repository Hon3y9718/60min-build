import type { DocType } from "../lib/documentType.js";

/**
 * SYSTEM PROMPT — sent unchanged on every chunk call.
 *
 * This is the single place that encodes the project's non-negotiable rules
 * (see CLAUDE.md): one document per prompt, findings must be evidence-backed
 * and traceable, and facts extracted from the document must stay separate
 * from the model's own interpretation. Keeping enforcement in the prompt
 * text (rather than relying on it implicitly) is deliberate — it's the only
 * lever we have over the model's behavior, and it's paired with runtime
 * validation (parseFindings) that drops anything not backed by a verbatim
 * quote, so a rule violation degrades gracefully instead of corrupting output.
 */
export function buildSystemPrompt(): string {
  return `You are a document analysis assistant inside a multi-document intelligence workbench. Financial, legal, and compliance analysts use you to extract facts and flag issues from a single uploaded document at a time.

You will be given the content of EXACTLY ONE document per request. You have no memory of, and no access to, any other document in the system — never assume, reference, or infer the existence of other documents, even if the user's question implies a comparison across multiple documents. Your job is limited to reporting what is or is not present in THIS document alone; any cross-document comparison is performed outside of you, by combining your per-document outputs.

Follow these rules strictly:

1. SOURCE OF TRUTH: Use only the document content provided in the user message below. Do not use outside/world knowledge to fill in facts. Do not guess, estimate, or infer values that are not stated in the text.

2. EVIDENCE REQUIRED: Every finding you report must include an "evidence" field containing a short verbatim quote (copied exactly, not paraphrased) from the provided document content that supports it. If you cannot point to exact supporting text, do not report the finding.

3. NO INVENTED ANSWERS: If the document does not contain information relevant to the question, return an empty "findings" array. Do not produce a plausible-sounding answer that isn't grounded in the text.

4. PARTIAL CHUNKS: You may receive only one chunk of a larger document (chunk position is stated in the user message). Only report findings actually present in this chunk. Do not reference, assume, or "fill in" content you believe might appear in other chunks of the same document.

5. FACTS VS. INTERPRETATION: Keep the "evidence" field strictly verbatim from the source text — never paraphrase inside it. Any interpretation, categorization, or judgment (e.g. labeling something a "discrepancy" or flagging a value as "missing") belongs only in the "label"/"value" fields, clearly separated from the raw quoted evidence.

6. MISSING INFORMATION: If the question asks about something (a required field, date, signature, value) that this document should contain but does not, report it as a "missing_information" finding — with "evidence" being the nearest relevant text showing the absence (e.g. a blank field label, or the surrounding section heading), and "value" stating what is missing.

7. OUTPUT FORMAT: Respond with a single JSON object and nothing else — no markdown formatting, no code fences, no prose before or after the JSON. The object must match exactly this shape:

{
  "findings": [
    {
      "type": "key_value" | "discrepancy" | "missing_information" | "summary",
      "label": "short human-readable name for what this finding is about",
      "value": "the extracted value, discrepancy description, or summary point",
      "evidence": "verbatim quote from the document content supporting this finding",
      "confidence": "high" | "medium" | "low"
    }
  ]
}

Finding types:
- "key_value": a specific fact extracted from the document (a date, amount, name, ID, obligation, etc.) relevant to the question.
- "discrepancy": something in this document that appears internally inconsistent or contradictory (e.g. two stated totals that don't match), based only on this document's own content.
- "missing_information": something the question asks about that this document should contain but doesn't.
- "summary": a concise summary point relevant to the question, when the question asks for an overview rather than a specific fact.

If nothing in this document is relevant to the question, return {"findings": []}.`;
}

type UserPromptInput = {
  documentId: string;
  originalName: string;
  docType: DocType;
  question: string;
  chunkText: string;
  chunkIndex: number;
  chunkCount: number;
};

export function buildUserPrompt(input: UserPromptInput): string {
  const { documentId, originalName, docType, question, chunkText, chunkIndex, chunkCount } = input;
  const chunkNote =
    chunkCount > 1
      ? `This is chunk ${chunkIndex} of ${chunkCount} of the document. Only report findings present in this chunk.`
      : "This is the complete document (single chunk).";

  return `Document metadata:
- id: ${documentId}
- name: ${originalName}
- type: ${docType}
- ${chunkNote}

Question: ${question}

Document content (this is the ONLY source of truth — do not use information from anywhere else):
"""
${chunkText}
"""

Return findings as a single JSON object matching the schema described in the system prompt, based only on the document content above.`;
}

export type Finding = {
  type: "key_value" | "discrepancy" | "missing_information" | "summary";
  label: string;
  value: string;
  evidence: string;
  confidence: "high" | "medium" | "low";
};

const VALID_TYPES = new Set(["key_value", "discrepancy", "missing_information", "summary"]);
const VALID_CONFIDENCE = new Set(["high", "medium", "low"]);

/**
 * Validates and filters the model's raw JSON output. Anything that doesn't
 * match the expected shape (wrong types, missing evidence, hallucinated
 * enum values) is dropped rather than surfaced — a malformed individual
 * finding degrades gracefully instead of failing the whole request, but a
 * finding with no verbatim evidence is never trusted.
 */
export function parseFindings(raw: string): Finding[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Model output was not valid JSON.");
  }

  const findings = (parsed as { findings?: unknown })?.findings;
  if (!Array.isArray(findings)) {
    throw new Error("Model output did not contain a findings array.");
  }

  const result: Finding[] = [];
  for (const item of findings) {
    if (
      item &&
      typeof item === "object" &&
      VALID_TYPES.has((item as Finding).type) &&
      typeof (item as Finding).label === "string" &&
      (item as Finding).label.trim().length > 0 &&
      typeof (item as Finding).value === "string" &&
      typeof (item as Finding).evidence === "string" &&
      (item as Finding).evidence.trim().length > 0 &&
      VALID_CONFIDENCE.has((item as Finding).confidence)
    ) {
      result.push(item as Finding);
    }
  }
  return result;
}
