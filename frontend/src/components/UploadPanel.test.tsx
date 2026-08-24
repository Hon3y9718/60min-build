import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UploadPanel } from "./UploadPanel";
import type { ClientDocument } from "../api/types";

function makeDoc(overrides: Partial<ClientDocument> = {}): ClientDocument {
  return {
    clientId: "c1",
    id: "doc-1",
    fileName: "invoice.pdf",
    status: "parsed",
    ...overrides,
  };
}

describe("UploadPanel", () => {
  it("calls onFilesSelected with the chosen file", async () => {
    const onFilesSelected = vi.fn();
    render(<UploadPanel documents={[]} onFilesSelected={onFilesSelected} />);

    const file = new File(["hello"], "statement.pdf", { type: "application/pdf" });
    const input = screen.getByLabelText("Upload documents");

    await userEvent.upload(input, file);

    expect(onFilesSelected).toHaveBeenCalledTimes(1);
    expect(onFilesSelected.mock.calls[0][0][0].name).toBe("statement.pdf");
  });

  it("shows no document list when nothing has been uploaded yet", () => {
    render(<UploadPanel documents={[]} onFilesSelected={vi.fn()} />);
    expect(screen.queryByTestId("document-status")).not.toBeInTheDocument();
  });

  it("shows a status label for each tracked document", () => {
    const documents = [
      makeDoc({ clientId: "a", fileName: "a.pdf", status: "uploading" }),
      makeDoc({ clientId: "b", fileName: "b.pdf", status: "parsed" }),
      makeDoc({ clientId: "c", fileName: "c.csv", status: "upload_failed", errorMessage: "File too large" }),
    ];
    render(<UploadPanel documents={documents} onFilesSelected={vi.fn()} />);

    expect(screen.getByText("a.pdf")).toBeInTheDocument();
    expect(screen.getByText("Uploading…")).toBeInTheDocument();
    expect(screen.getByText("Parsed")).toBeInTheDocument();
    expect(screen.getByText("Upload failed")).toBeInTheDocument();
    expect(screen.getByText("File too large")).toBeInTheDocument();
  });

  it("shows extracted metadata for parsed documents", () => {
    const documents = [
      makeDoc({ status: "parsed", meta: { pageCount: 3 } }),
    ];
    render(<UploadPanel documents={documents} onFilesSelected={vi.fn()} />);
    expect(screen.getByText("3 pages")).toBeInTheDocument();
  });

  it("shows row/column metadata for parsed CSV documents", () => {
    const documents = [
      makeDoc({ fileName: "ledger.csv", status: "parsed", meta: { rowCount: 2, columns: ["a", "b"] } }),
    ];
    render(<UploadPanel documents={documents} onFilesSelected={vi.fn()} />);
    expect(screen.getByText("2 rows, 2 columns")).toBeInTheDocument();
  });
});
