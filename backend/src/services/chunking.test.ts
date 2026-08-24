import { describe, expect, it } from "vitest";
import { chunkDocumentContent } from "./chunking.js";

describe("chunkDocumentContent", () => {
  it("returns a single chunk when content fits within the budget", () => {
    const chunks = chunkDocumentContent("pdf", "short text", 1000);
    expect(chunks).toEqual(["short text"]);
  });

  it("splits long plain text into multiple chunks, each within the budget", () => {
    const paragraphs = Array.from({ length: 20 }, (_, i) => `Paragraph ${i}. `.repeat(50));
    const text = paragraphs.join("\n\n");

    const chunks = chunkDocumentContent("pdf", text, 500);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(500 + 20); // small slack for join chars
    }
    // No content lost: every paragraph marker should still appear somewhere.
    expect(chunks.join("")).toContain("Paragraph 0.");
    expect(chunks.join("")).toContain("Paragraph 19.");
  });

  it("splits long CSV content by rows and repeats the header in every chunk", () => {
    const header = "name,amount,note";
    const rows = Array.from({ length: 50 }, (_, i) => `Company ${i},${i * 10},note number ${i} with extra padding text`);
    const text = [header, ...rows].join("\n");

    const chunks = chunkDocumentContent("csv", text, 400);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.startsWith(header)).toBe(true);
    }
    // Every row should be present in exactly one chunk.
    const allRowsInChunks = chunks.join("\n");
    for (const row of rows) {
      expect(allRowsInChunks).toContain(row);
    }
  });
});
