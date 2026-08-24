import { describe, expect, it, vi, beforeEach } from "vitest";
import { synthesizeAnswer } from "./synthesis.js";
import { callOpenAiChat } from "./openai.js";

vi.mock("./openai.js", () => ({
  callOpenAiChat: vi.fn(),
}));

const mockedCallOpenAiChat = vi.mocked(callOpenAiChat);

beforeEach(() => {
  mockedCallOpenAiChat.mockReset();
});

describe("synthesizeAnswer", () => {
  it("returns null without calling the model when there are no documents", async () => {
    const result = await synthesizeAnswer("q", []);
    expect(result).toBeNull();
    expect(mockedCallOpenAiChat).not.toHaveBeenCalled();
  });

  it("combines findings from multiple documents into one answer, citing both", async () => {
    mockedCallOpenAiChat.mockResolvedValueOnce(
      JSON.stringify({
        answer: "Based on the available information, the applicant appears creditworthy.",
        supportingPoints: [
          { point: "stable income", documentId: "doc-1", documentName: "bank.pdf", evidence: "Balance: 4200" },
          { point: "verified employment", documentId: "doc-2", documentName: "employer.csv", evidence: "employment_status,Active" },
        ],
        caveats: ["No credit score was provided."],
      }),
    );

    const result = await synthesizeAnswer("Should the bank approve this loan?", [
      { documentId: "doc-1", originalName: "bank.pdf", findings: [] },
      { documentId: "doc-2", originalName: "employer.csv", findings: [] },
    ]);

    expect(result?.answer).toContain("creditworthy");
    expect(result?.supportingPoints).toHaveLength(2);
    expect(result?.caveats).toEqual(["No credit score was provided."]);
  });

  it("throws a 502 AppError when the model output is unusable", async () => {
    mockedCallOpenAiChat.mockResolvedValueOnce("not json");

    await expect(
      synthesizeAnswer("q", [{ documentId: "doc-1", originalName: "a.pdf", findings: [] }]),
    ).rejects.toMatchObject({ status: 502 });
  });

  it("drops a supporting point citing a document that wasn't actually provided", async () => {
    mockedCallOpenAiChat.mockResolvedValueOnce(
      JSON.stringify({
        answer: "Some answer.",
        supportingPoints: [
          { point: "x", documentId: "doc-not-provided", documentName: "z.pdf", evidence: "quote" },
        ],
        caveats: [],
      }),
    );

    const result = await synthesizeAnswer("q", [{ documentId: "doc-1", originalName: "a.pdf", findings: [] }]);
    expect(result?.supportingPoints).toHaveLength(0);
  });
});
