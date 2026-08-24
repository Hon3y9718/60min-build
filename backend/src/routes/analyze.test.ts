import { describe, expect, it, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { callOpenAiChat } from "../services/openai.js";

vi.mock("../services/openai.js", () => ({
  callOpenAiChat: vi.fn(),
}));

const mockedCallOpenAiChat = vi.mocked(callOpenAiChat);
const app = createApp();

beforeEach(() => {
  mockedCallOpenAiChat.mockReset();
});

describe("POST /api/documents/:id/analyze", () => {
  it("returns 400 when question is missing", async () => {
    const uploadRes = await request(app)
      .post("/api/documents")
      .attach("file", Buffer.from("name,amount\nAcme,1\n"), { filename: "a.csv", contentType: "text/csv" });
    const id = uploadRes.body.id;
    await request(app).post(`/api/documents/${id}/parse`);

    const res = await request(app).post(`/api/documents/${id}/analyze`).send({});
    expect(res.status).toBe(400);
    expect(mockedCallOpenAiChat).not.toHaveBeenCalled();
  });

  it("returns 409 when the document has not been parsed yet", async () => {
    const uploadRes = await request(app)
      .post("/api/documents")
      .attach("file", Buffer.from("name,amount\nAcme,1\n"), { filename: "a.csv", contentType: "text/csv" });
    const id = uploadRes.body.id;

    const res = await request(app).post(`/api/documents/${id}/analyze`).send({ question: "q" });
    expect(res.status).toBe(409);
  });

  it("returns 404 for an unknown document", async () => {
    const res = await request(app).post("/api/documents/does-not-exist/analyze").send({ question: "q" });
    expect(res.status).toBe(404);
  });

  it("returns structured findings tagged with the documentId on success", async () => {
    const uploadRes = await request(app)
      .post("/api/documents")
      .attach("file", Buffer.from("name,amount\nAcme,4200\n"), { filename: "ledger.csv", contentType: "text/csv" });
    const id = uploadRes.body.id;
    await request(app).post(`/api/documents/${id}/parse`);

    mockedCallOpenAiChat
      .mockResolvedValueOnce(
        JSON.stringify({
          findings: [{ type: "key_value", label: "Amount", value: "4200", evidence: "Acme,4200", confidence: "high" }],
        }),
      )
      .mockResolvedValueOnce(
        JSON.stringify({
          answer: "The amount is 4200.",
          supportingPoints: [{ point: "extracted amount", documentId: id, documentName: "ledger.csv", evidence: "Acme,4200" }],
          caveats: [],
        }),
      );

    const res = await request(app).post(`/api/documents/${id}/analyze`).send({ question: "What is the amount?" });

    expect(res.status).toBe(200);
    expect(res.body.documentId).toBe(id);
    expect(res.body.findings).toHaveLength(1);
    expect(res.body.findings[0].evidence).toBe("Acme,4200");
    expect(res.body.answer.answer).toBe("The amount is 4200.");
    expect(res.body.answerError).toBeNull();
  });

  it("still returns the extracted findings if synthesis fails, with answerError set", async () => {
    const uploadRes = await request(app)
      .post("/api/documents")
      .attach("file", Buffer.from("name,amount\nAcme,4200\n"), { filename: "ledger.csv", contentType: "text/csv" });
    const id = uploadRes.body.id;
    await request(app).post(`/api/documents/${id}/parse`);

    mockedCallOpenAiChat
      .mockResolvedValueOnce(
        JSON.stringify({
          findings: [{ type: "key_value", label: "Amount", value: "4200", evidence: "Acme,4200", confidence: "high" }],
        }),
      )
      .mockResolvedValueOnce("not json");

    const res = await request(app).post(`/api/documents/${id}/analyze`).send({ question: "What is the amount?" });

    expect(res.status).toBe(200);
    expect(res.body.findings).toHaveLength(1);
    expect(res.body.answer).toBeNull();
    expect(res.body.answerError).toContain("unusable synthesis response");
  });
});
