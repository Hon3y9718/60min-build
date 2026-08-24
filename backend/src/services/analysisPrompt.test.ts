import { describe, expect, it } from "vitest";
import { buildUserPrompt, parseFindings } from "./analysisPrompt.js";

describe("parseFindings", () => {
  it("accepts well-formed findings", () => {
    const raw = JSON.stringify({
      findings: [
        { type: "key_value", label: "Total", value: "$100", evidence: "Total: $100", confidence: "high" },
      ],
    });
    expect(parseFindings(raw)).toHaveLength(1);
  });

  it("drops findings with no verbatim evidence", () => {
    const raw = JSON.stringify({
      findings: [{ type: "key_value", label: "Total", value: "$100", evidence: "", confidence: "high" }],
    });
    expect(parseFindings(raw)).toHaveLength(0);
  });

  it("drops findings with an invalid type or confidence", () => {
    const raw = JSON.stringify({
      findings: [
        { type: "not_a_real_type", label: "X", value: "Y", evidence: "Y", confidence: "high" },
        { type: "key_value", label: "X", value: "Y", evidence: "Y", confidence: "extremely-sure" },
      ],
    });
    expect(parseFindings(raw)).toHaveLength(0);
  });

  it("throws when the model output is not valid JSON", () => {
    expect(() => parseFindings("not json at all")).toThrow();
  });

  it("throws when the model output has no findings array", () => {
    expect(() => parseFindings(JSON.stringify({ foo: "bar" }))).toThrow();
  });

  it("keeps well-formed findings and drops malformed ones from the same response", () => {
    const raw = JSON.stringify({
      findings: [
        { type: "key_value", label: "Good", value: "1", evidence: "1", confidence: "high" },
        { type: "key_value", label: "", value: "1", evidence: "1", confidence: "high" },
      ],
    });
    const result = parseFindings(raw);
    expect(result).toHaveLength(1);
    expect(result[0].label).toBe("Good");
  });
});

describe("buildUserPrompt", () => {
  it("embeds only the given chunk's content, document id, and question", () => {
    const prompt = buildUserPrompt({
      documentId: "doc-123",
      originalName: "invoice.pdf",
      docType: "pdf",
      question: "What is the total?",
      chunkText: "Invoice total: $4200",
      chunkIndex: 1,
      chunkCount: 1,
    });

    expect(prompt).toContain("doc-123");
    expect(prompt).toContain("invoice.pdf");
    expect(prompt).toContain("What is the total?");
    expect(prompt).toContain("Invoice total: $4200");
  });

  it("notes partial-chunk context when a document spans multiple chunks", () => {
    const prompt = buildUserPrompt({
      documentId: "doc-123",
      originalName: "big.pdf",
      docType: "pdf",
      question: "q",
      chunkText: "chunk text",
      chunkIndex: 2,
      chunkCount: 5,
    });

    expect(prompt).toContain("chunk 2 of 5");
  });
});
