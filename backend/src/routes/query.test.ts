import { describe, expect, it, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { callOpenAiChat } from "../services/openai.js";

vi.mock("../services/openai.js", () => ({
  callOpenAiChat: vi.fn(),
}));

const mockedCallOpenAiChat = vi.mocked(callOpenAiChat);
const app = createApp();

function minimalPdf(text: string) {
  const content = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>
endobj
4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
5 0 obj
<< /Length 44 >>
stream
BT /F1 24 Tf 100 700 Td (${text}) Tj ET
endstream
endobj
trailer
<< /Size 6 /Root 1 0 R >>
%%EOF`;
  return Buffer.from(content, "latin1");
}

async function uploadAndParse(buffer: Buffer, filename: string, contentType: string) {
  const uploadRes = await request(app).post("/api/documents").attach("file", buffer, { filename, contentType });
  const id = uploadRes.body.id as string;
  await request(app).post(`/api/documents/${id}/parse`);
  return id;
}

beforeEach(() => {
  mockedCallOpenAiChat.mockReset();
  mockedCallOpenAiChat.mockResolvedValue(JSON.stringify({ findings: [] }));
});

describe("POST /api/query", () => {
  it("validates question and documentIds", async () => {
    const res1 = await request(app).post("/api/query").send({ documentIds: ["a"] });
    expect(res1.status).toBe(400);

    const res2 = await request(app).post("/api/query").send({ question: "q", documentIds: [] });
    expect(res2.status).toBe(400);

    const res3 = await request(app).post("/api/query").send({ question: "q", documentIds: "not-an-array" });
    expect(res3.status).toBe(400);
  });

  it("rejects more than the allowed number of documents in one query", async () => {
    const tooMany = Array.from({ length: 11 }, (_, i) => `id-${i}`);
    const res = await request(app).post("/api/query").send({ question: "q", documentIds: tooMany });
    expect(res.status).toBe(400);
  });

  it("analyzes each document independently and never sends more than one document's content in a single OpenAI call", async () => {
    const idA = await uploadAndParse(minimalPdf("SECRET_TOKEN_ALPHA"), "a.pdf", "application/pdf");
    const csvB = Buffer.from("name,amount\nSECRET_TOKEN_BETA,999\n", "utf-8");
    const idB = await uploadAndParse(csvB, "b.csv", "text/csv");

    mockedCallOpenAiChat
      .mockResolvedValueOnce(
        JSON.stringify({
          findings: [{ type: "key_value", label: "A", value: "alpha", evidence: "SECRET_TOKEN_ALPHA", confidence: "high" }],
        }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({
          findings: [{ type: "key_value", label: "B", value: "beta", evidence: "SECRET_TOKEN_BETA", confidence: "high" }],
        }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({
          answer: "Combined answer referencing both documents.",
          supportingPoints: [
            { point: "from A", documentId: idA, documentName: "a.pdf", evidence: "SECRET_TOKEN_ALPHA" },
            { point: "from B", documentId: idB, documentName: "b.csv", evidence: "SECRET_TOKEN_BETA" },
          ],
          caveats: [],
        }),
      );

    const res = await request(app)
      .post("/api/query")
      .send({ question: "Extract the secret token", documentIds: [idA, idB] });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(2);

    // Boundary check: every EXTRACTION call's prompt (the ones that build a
    // single-document prompt, identified by the extraction system prompt)
    // must contain at most one of the two documents' unique markers, never
    // both — raw document content is never merged. The synthesis call is
    // expected to reference both, since combining already-extracted findings
    // across documents is exactly what it exists to do (see synthesis.ts) —
    // it's checked separately below instead of being lumped into this loop.
    let synthesisCallCount = 0;
    for (const [messages] of mockedCallOpenAiChat.mock.calls) {
      const systemMessage = messages.find((m: { role: string }) => m.role === "system")!;
      const userMessage = messages.find((m: { role: string }) => m.role === "user")!;
      const hasAlpha = userMessage.content.includes("SECRET_TOKEN_ALPHA");
      const hasBeta = userMessage.content.includes("SECRET_TOKEN_BETA");

      if (systemMessage.content.includes("synthesis assistant")) {
        synthesisCallCount++;
        // The synthesis call legitimately sees both documents' already-cited
        // findings, but every mention must stay attributed to its own
        // document id — never blended without attribution.
        expect(hasAlpha && hasBeta).toBe(true);
        expect(userMessage.content).toContain(idA);
        expect(userMessage.content).toContain(idB);
      } else {
        expect(systemMessage.content).toContain("document analysis assistant");
        expect(hasAlpha && hasBeta).toBe(false);
      }
    }
    expect(synthesisCallCount).toBe(1);

    const resultA = res.body.results.find((r: { documentId: string }) => r.documentId === idA);
    const resultB = res.body.results.find((r: { documentId: string }) => r.documentId === idB);
    expect(resultA.status).toBe("ok");
    expect(resultA.findings[0].evidence).toContain("SECRET_TOKEN_ALPHA");
    expect(resultB.status).toBe("ok");
    expect(resultB.findings[0].evidence).toContain("SECRET_TOKEN_BETA");

    // The synthesis step finally answers the question directly, citing both
    // documents by id — this is the actual fix for "no clear answer".
    expect(res.body.answer.answer).toBe("Combined answer referencing both documents.");
    expect(res.body.answer.supportingPoints.map((p: { documentId: string }) => p.documentId).sort()).toEqual(
      [idA, idB].sort(),
    );
  });

  it("reports a per-document error without failing the whole query when one document fails", async () => {
    const idGood = await uploadAndParse(minimalPdf("fine content"), "good.pdf", "application/pdf");

    const res = await request(app)
      .post("/api/query")
      .send({ question: "q", documentIds: [idGood, "does-not-exist"] });

    expect(res.status).toBe(200);
    const results: { documentId: string; status: string }[] = res.body.results;
    expect(results.find((r) => r.documentId === idGood)?.status).toBe("ok");
    expect(results.find((r) => r.documentId === "does-not-exist")?.status).toBe("error");
  });
});
