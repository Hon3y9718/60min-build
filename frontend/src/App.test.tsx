import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { ApiError, parseDocument, queryDocuments, uploadDocument } from "./api/client";

vi.mock("./api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api/client")>();
  return {
    ...actual,
    uploadDocument: vi.fn(),
    parseDocument: vi.fn(),
    queryDocuments: vi.fn(),
  };
});

const mockedUpload = vi.mocked(uploadDocument);
const mockedParse = vi.mocked(parseDocument);
const mockedQuery = vi.mocked(queryDocuments);

beforeEach(() => {
  mockedUpload.mockReset();
  mockedParse.mockReset();
  mockedQuery.mockReset();
});

describe("App end-to-end flow", () => {
  it("uploads, parses, and lets the user ask a question and see findings grouped by document", async () => {
    mockedUpload.mockResolvedValue({
      id: "doc-1",
      originalName: "invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100,
      status: "uploaded",
      createdAt: "now",
    });
    mockedParse.mockResolvedValue({
      documentId: "doc-1",
      originalName: "invoice.pdf",
      type: "pdf",
      charCount: 10,
      meta: { pageCount: 1 },
      content: "Invoice total: $4200",
      extractedAt: "now",
    });
    mockedQuery.mockResolvedValue({
      question: "What is the total?",
      answer: {
        answer: "The total is $4200.",
        supportingPoints: [
          { point: "extracted total", documentId: "doc-1", documentName: "invoice.pdf", evidence: "Invoice total: $4200" },
        ],
        caveats: [],
      },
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
            { type: "key_value", label: "Total", value: "$4200", evidence: "Invoice total: $4200", confidence: "high" },
          ],
        },
      ],
    });

    render(<App />);

    const file = new File(["dummy"], "invoice.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Upload documents"), file);

    await waitFor(() => expect(screen.getByText("Parsed")).toBeInTheDocument());
    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedParse).toHaveBeenCalledWith("doc-1");

    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.type(screen.getByLabelText("Question"), "What is the total?");
    await userEvent.click(screen.getByRole("button", { name: "Ask" }));

    await waitFor(() => expect(mockedQuery).toHaveBeenCalledWith("What is the total?", ["doc-1"]));

    const card = await screen.findByTestId("result-card");
    expect(within(card).getByText("invoice.pdf")).toBeInTheDocument();
    expect(within(card).getByText("$4200")).toBeInTheDocument();

    // The synthesized answer is what actually answers the user's question,
    // not just the raw findings table.
    expect(screen.getByTestId("answer-card")).toHaveTextContent("The total is $4200.");
  });

  it("shows a graceful error for a rejected upload without crashing the rest of the app", async () => {
    mockedUpload.mockRejectedValue(new ApiError("Unsupported document type.", 400));

    render(<App />);

    // The input's `accept` attribute is just a client-side hint; a user can
    // still get a disallowed file past it (drag-and-drop, "All Files" in the
    // native picker). `applyAccept: false` simulates that so this test
    // actually exercises the backend-driven rejection path, not the browser's
    // own picker filtering.
    const user = userEvent.setup({ applyAccept: false });
    const file = new File(["dummy"], "notes.txt", { type: "text/plain" });
    await user.upload(screen.getByLabelText("Upload documents"), file);

    await waitFor(() => expect(screen.getByText("Upload failed")).toBeInTheDocument());
    expect(screen.getByText("Unsupported document type.")).toBeInTheDocument();
    expect(mockedParse).not.toHaveBeenCalled();
  });

  it("shows a graceful error when parsing fails after a successful upload", async () => {
    mockedUpload.mockResolvedValue({
      id: "doc-2",
      originalName: "broken.pdf",
      mimeType: "application/pdf",
      sizeBytes: 50,
      status: "uploaded",
      createdAt: "now",
    });
    mockedParse.mockRejectedValue(new ApiError("Could not extract text from this PDF.", 422));

    render(<App />);

    const file = new File(["dummy"], "broken.pdf", { type: "application/pdf" });
    await userEvent.upload(screen.getByLabelText("Upload documents"), file);

    await waitFor(() => expect(screen.getByText("Parse failed")).toBeInTheDocument());
    expect(screen.getByText("Could not extract text from this PDF.")).toBeInTheDocument();
  });

  it("surfaces a query-level error without discarding uploaded documents", async () => {
    mockedUpload.mockResolvedValue({
      id: "doc-1",
      originalName: "invoice.pdf",
      mimeType: "application/pdf",
      sizeBytes: 100,
      status: "uploaded",
      createdAt: "now",
    });
    mockedParse.mockResolvedValue({
      documentId: "doc-1",
      originalName: "invoice.pdf",
      type: "pdf",
      charCount: 10,
      meta: {},
      content: "content",
      extractedAt: "now",
    });
    mockedQuery.mockRejectedValue(new ApiError("GROQ_API_KEY is not configured on the server.", 500));

    render(<App />);
    await userEvent.upload(
      screen.getByLabelText("Upload documents"),
      new File(["dummy"], "invoice.pdf", { type: "application/pdf" }),
    );
    await waitFor(() => expect(screen.getByText("Parsed")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.type(screen.getByLabelText("Question"), "q");
    await userEvent.click(screen.getByRole("button", { name: "Ask" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("GROQ_API_KEY is not configured on the server."),
    );
    // The uploaded document is still there and still selectable (it shows
    // up both in the upload list and the query panel's checkbox label).
    expect(screen.getAllByText("invoice.pdf").length).toBeGreaterThan(0);
  });
});
