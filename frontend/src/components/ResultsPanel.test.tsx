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
    expect(screen.getByText(/ask a question to see findings/i)).toBeInTheDocument();
  });

  it("shows the error message when the query failed outright", () => {
    render(<ResultsPanel response={null} error="Network error" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Network error");
  });

  it("renders findings in a table with type, label, value, evidence, and confidence", () => {
    const response: QueryResponse = {
      question: "What is the total?",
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
});
