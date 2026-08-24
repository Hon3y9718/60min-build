import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResultsPanel } from "./ResultsPanel";
import type { QueryResponse } from "../api/types";

beforeEach(() => {
  vi.mocked(navigator.clipboard.writeText).mockClear();
});

describe("ResultsPanel", () => {
  it("shows a hint when no query has been run yet", () => {
    render(<ResultsPanel response={null} error={null} />);
    expect(screen.getByText(/ask a question to see a direct answer/i)).toBeInTheDocument();
  });

  it("shows the error message when the query failed outright", () => {
    render(<ResultsPanel response={null} error="Network error" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Network error");
  });

  it("renders findings in a table with type, label, value, evidence, and confidence", () => {
    const response: QueryResponse = {
      question: "What is the total?",
      answer: null,
      answerError: null,
      results: [
        {
          documentId: "doc-1",
          originalName: "invoice.pdf",
          question: "What is the total?",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [
            { type: "key_value", label: "Total", value: "$4200", evidence: "Total: $4200", confidence: "high" },
          ],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);

    expect(screen.getByText("invoice.pdf")).toBeInTheDocument();
    expect(screen.getByText("key_value")).toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByText("$4200")).toBeInTheDocument();
    expect(screen.getByText("high")).toBeInTheDocument();
  });

  it("shows a 'no findings' message when a document has none", () => {
    const response: QueryResponse = {
      question: "q",
      answer: null,
      answerError: null,
      results: [
        {
          documentId: "doc-1",
          originalName: "empty.pdf",
          question: "q",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);
    expect(screen.getByText("No findings for this document.")).toBeInTheDocument();
  });

  it("shows a per-document error distinctly without hiding other documents' results", () => {
    const response: QueryResponse = {
      question: "q",
      answer: null,
      answerError: null,
      results: [
        { documentId: "doc-1", status: "error", error: "Document not found." },
        {
          documentId: "doc-2",
          originalName: "good.pdf",
          question: "q",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);
    expect(screen.getByText(/doc-1: Document not found\./)).toBeInTheDocument();
    expect(screen.getByText("good.pdf")).toBeInTheDocument();
  });

  it("keeps two documents' results in separate cards without mixing their findings", () => {
    const response: QueryResponse = {
      question: "q",
      answer: null,
      answerError: null,
      results: [
        {
          documentId: "doc-a",
          originalName: "a.pdf",
          question: "q",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [{ type: "key_value", label: "A", value: "alpha", evidence: "TOKEN_ALPHA", confidence: "high" }],
        },
        {
          documentId: "doc-b",
          originalName: "b.csv",
          question: "q",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [{ type: "key_value", label: "B", value: "beta", evidence: "TOKEN_BETA", confidence: "high" }],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);

    const cards = screen.getAllByTestId("result-card");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText(/TOKEN_ALPHA/)).toBeInTheDocument();
    expect(within(cards[0]).queryByText(/TOKEN_BETA/)).not.toBeInTheDocument();
    expect(within(cards[1]).getByText(/TOKEN_BETA/)).toBeInTheDocument();
    expect(within(cards[1]).queryByText(/TOKEN_ALPHA/)).not.toBeInTheDocument();
  });

  it("copies a formatted, evidence-inclusive summary to the clipboard", async () => {
    const response: QueryResponse = {
      question: "What is the total?",
      answer: null,
      answerError: null,
      results: [
        {
          documentId: "doc-1",
          originalName: "invoice.pdf",
          question: "What is the total?",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [
            { type: "key_value", label: "Total", value: "$4200", evidence: "Total: $4200", confidence: "high" },
          ],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);

    await userEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
    const copiedText = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(copiedText).toContain("invoice.pdf");
    expect(copiedText).toContain("Total: $4200");
    expect(copiedText).toContain("high");
  });

  it("renders the synthesized answer prominently, above the per-document findings, with supporting points and caveats", () => {
    const response: QueryResponse = {
      question: "Should the bank give this loan?",
      answer: {
        answer: "Based on the available information, the applicant appears creditworthy.",
        supportingPoints: [
          {
            point: "stable income",
            documentId: "doc-1",
            documentName: "bank_statement.pdf",
            evidence: "Balance: 4200",
          },
        ],
        caveats: ["No credit score was provided."],
      },
      answerError: null,
      results: [
        {
          documentId: "doc-1",
          originalName: "bank_statement.pdf",
          question: "Should the bank give this loan?",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);

    expect(screen.getByText("Based on the available information, the applicant appears creditworthy.")).toBeInTheDocument();
    expect(screen.getByText(/stable income/)).toBeInTheDocument();
    expect(screen.getByText(/Balance: 4200/)).toBeInTheDocument();
    expect(screen.getByText("No credit score was provided.")).toBeInTheDocument();

    // The answer card must appear before the per-document result cards.
    const answerCard = screen.getByTestId("answer-card");
    const resultCard = screen.getByTestId("result-card");
    expect(answerCard.compareDocumentPosition(resultCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("copies the answer, its supporting points, and its caveats to the clipboard", async () => {
    const response: QueryResponse = {
      question: "Should the bank give this loan?",
      answer: {
        answer: "Yes, based on the available information.",
        supportingPoints: [
          { point: "stable income", documentId: "doc-1", documentName: "bank_statement.pdf", evidence: "Balance: 4200" },
        ],
        caveats: ["No credit score was provided."],
      },
      answerError: null,
      results: [],
    };
    render(<ResultsPanel response={response} error={null} />);

    await userEvent.click(within(screen.getByTestId("answer-card")).getByRole("button", { name: "Copy" }));

    const copiedText = (navigator.clipboard.writeText as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(copiedText).toContain("Yes, based on the available information.");
    expect(copiedText).toContain("Balance: 4200");
    expect(copiedText).toContain("No credit score was provided.");
  });

  it("shows a fallback note (not an error state) when synthesis failed but per-document findings are still available", () => {
    const response: QueryResponse = {
      question: "q",
      answer: null,
      answerError: "OpenAI returned an unusable synthesis response: Model output was not valid JSON.",
      results: [
        {
          documentId: "doc-1",
          originalName: "a.pdf",
          question: "q",
          chunkCount: 1,
          truncated: false,
          status: "ok",
          findings: [{ type: "key_value", label: "X", value: "Y", evidence: "Y", confidence: "high" }],
        },
      ],
    };
    render(<ResultsPanel response={response} error={null} />);

    expect(screen.queryByTestId("answer-card")).not.toBeInTheDocument();
    expect(screen.getByTestId("answer-error")).toHaveTextContent(/Couldn't generate a direct answer/);
    // Per-document findings are still shown even though synthesis failed.
    expect(screen.getByText("a.pdf")).toBeInTheDocument();
    expect(screen.getByText("Y")).toBeInTheDocument();
  });
});
