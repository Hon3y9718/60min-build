import { describe, expect, it } from "vitest";
import { buildSynthesisUserPrompt, parseSynthesisAnswer } from "./synthesisPrompt.js";

const validIds = new Set(["doc-1", "doc-2"]);

describe("parseSynthesisAnswer", () => {
  it("accepts a well-formed answer", () => {
    const raw = JSON.stringify({
      answer: "Yes, based on the available information.",
      supportingPoints: [{ point: "income is sufficient", documentId: "doc-1", documentName: "a.pdf", evidence: "Income: 5000" }],
      caveats: ["No credit report was provided."],
    });
    const result = parseSynthesisAnswer(raw, validIds);
    expect(result.answer).toBe("Yes, based on the available information.");
    expect(result.supportingPoints).toHaveLength(1);
    expect(result.caveats).toHaveLength(1);
  });

  it("throws when there is no non-empty answer", () => {
    const raw = JSON.stringify({ answer: "", supportingPoints: [], caveats: [] });
    expect(() => parseSynthesisAnswer(raw, validIds)).toThrow();
  });

  it("throws when the model output is not valid JSON", () => {
    expect(() => parseSynthesisAnswer("not json", validIds)).toThrow();
  });

  it("drops a supporting point missing verbatim evidence", () => {
    const raw = JSON.stringify({
      answer: "Some answer.",
      supportingPoints: [{ point: "x", documentId: "doc-1", documentName: "a.pdf", evidence: "" }],
      caveats: [],
    });
    const result = parseSynthesisAnswer(raw, validIds);
    expect(result.supportingPoints).toHaveLength(0);
  });

  it("drops a supporting point that cites a document id it wasn't given", () => {
    const raw = JSON.stringify({
      answer: "Some answer.",
      supportingPoints: [{ point: "x", documentId: "doc-not-provided", documentName: "z.pdf", evidence: "quote" }],
      caveats: [],
    });
    const result = parseSynthesisAnswer(raw, validIds);
    expect(result.supportingPoints).toHaveLength(0);
  });

  it("tolerates a missing supportingPoints/caveats array by defaulting to empty", () => {
    const raw = JSON.stringify({ answer: "Some answer." });
    const result = parseSynthesisAnswer(raw, validIds);
    expect(result.supportingPoints).toEqual([]);
    expect(result.caveats).toEqual([]);
  });
});

describe("buildSynthesisUserPrompt", () => {
  it("includes every document's id, name, and findings, each clearly attributed", () => {
    const prompt = buildSynthesisUserPrompt("Should the bank approve this loan?", [
      {
        documentId: "doc-1",
        originalName: "bank_statement.pdf",
        findings: [{ type: "key_value", label: "Balance", value: "4200", evidence: "Balance: 4200", confidence: "high" }],
      },
      {
        documentId: "doc-2",
        originalName: "application.pdf",
        findings: [],
      },
    ]);

    expect(prompt).toContain("Should the bank approve this loan?");
    expect(prompt).toContain("doc-1");
    expect(prompt).toContain("bank_statement.pdf");
    expect(prompt).toContain("Balance: 4200");
    expect(prompt).toContain("doc-2");
    expect(prompt).toContain("application.pdf");
    expect(prompt).toContain("no findings extracted");
  });
});
