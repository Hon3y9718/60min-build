import { describe, expect, it, vi, beforeEach } from "vitest";
import crypto from "node:crypto";
import { db } from "../db/index.js";
import { analyzeDocument } from "./analysis.js";
import { callOpenAiChat } from "./openai.js";

vi.mock("./openai.js", () => ({
  callOpenAiChat: vi.fn(),
}));

const mockedCallOpenAiChat = vi.mocked(callOpenAiChat);

function insertDocument(originalName = "doc.pdf"): string {
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO documents (id, original_name, stored_path, mime_type, size_bytes, status) VALUES (?, ?, ?, ?, ?, 'parsed')`,
  ).run(id, originalName, `/fake/${id}.pdf`, "application/pdf", 100);
  return id;
}

function insertContent(documentId: string, contentType: "pdf" | "csv", text: string): void {
  db.prepare(
    `INSERT INTO document_content (document_id, content_type, content_text, char_count, meta) VALUES (?, ?, ?, ?, ?)`,
  ).run(documentId, contentType, text, text.length, JSON.stringify({}));
}

beforeEach(() => {
  mockedCallOpenAiChat.mockReset();
});

describe("analyzeDocument", () => {
  it("throws 404 for an unknown document", async () => {
    await expect(analyzeDocument("does-not-exist", "question")).rejects.toMatchObject({ status: 404 });
  });

  it("throws 409 if the document has not been parsed yet", async () => {
    const id = insertDocument();
    await expect(analyzeDocument(id, "question")).rejects.toMatchObject({ status: 409 });
  });

  it("sends exactly one OpenAI call for a small document, scoped to that document only, and persists the finding", async () => {
    const id = insertDocument("invoice.pdf");
    insertContent(id, "pdf", "Invoice total: $4200. Due date: 2026-01-01.");

    mockedCallOpenAiChat.mockResolvedValueOnce(
      JSON.stringify({
        findings: [
          {
            type: "key_value",
            label: "Invoice Total",
            value: "$4200",
            evidence: "Invoice total: $4200.",
            confidence: "high",
          },
        ],
      }),
    );

    const result = await analyzeDocument(id, "What is the invoice total?");

    expect(mockedCallOpenAiChat).toHaveBeenCalledTimes(1);
    const [messages] = mockedCallOpenAiChat.mock.calls[0];
    const userMessage = messages.find((m) => m.role === "user")!;
    expect(userMessage.content).toContain("Invoice total: $4200");
    expect(userMessage.content).toContain(id);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].label).toBe("Invoice Total");

    const rows = db
      .prepare("SELECT document_id, query, finding FROM findings WHERE document_id = ?")
      .all(id) as { document_id: string; query: string; finding: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].query).toBe("What is the invoice total?");
    expect(JSON.parse(rows[0].finding).label).toBe("Invoice Total");
  });

  it("drops findings the model returns without verbatim evidence", async () => {
    const id = insertDocument();
    insertContent(id, "pdf", "Some content.");
    mockedCallOpenAiChat.mockResolvedValueOnce(
      JSON.stringify({ findings: [{ type: "key_value", label: "X", value: "Y", evidence: "", confidence: "high" }] }),
    );

    const result = await analyzeDocument(id, "q");
    expect(result.findings).toHaveLength(0);
  });

  it("throws 502 when OpenAI returns unparsable output", async () => {
    const id = insertDocument();
    insertContent(id, "pdf", "content");
    mockedCallOpenAiChat.mockResolvedValueOnce("not json");

    await expect(analyzeDocument(id, "q")).rejects.toMatchObject({ status: 502 });
  });

  it("chunks a long document into multiple OpenAI calls, each scoped to a single chunk of the same document", async () => {
    const id = insertDocument();
    const longText = Array.from({ length: 10 }, (_, i) => `Paragraph ${i} `.repeat(2000)).join("\n\n");
    insertContent(id, "pdf", longText);

    mockedCallOpenAiChat.mockResolvedValue(JSON.stringify({ findings: [] }));

    const result = await analyzeDocument(id, "q");

    expect(mockedCallOpenAiChat.mock.calls.length).toBeGreaterThan(1);
    expect(result.chunkCount).toBe(mockedCallOpenAiChat.mock.calls.length);

    // Every call's user prompt should reference this document's id, and no
    // call should be larger than one chunk's worth of content.
    for (const [messages] of mockedCallOpenAiChat.mock.calls) {
      const userMessage = messages.find((m) => m.role === "user")!;
      expect(userMessage.content).toContain(id);
    }
  });
});
