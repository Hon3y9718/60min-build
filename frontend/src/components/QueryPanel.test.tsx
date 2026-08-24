import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryPanel } from "./QueryPanel";
import type { ClientDocument } from "../api/types";

const parsedDoc: ClientDocument = {
  clientId: "c1",
  id: "doc-1",
  fileName: "invoice.pdf",
  status: "parsed",
};
const uploadingDoc: ClientDocument = {
  clientId: "c2",
  id: null,
  fileName: "ledger.csv",
  status: "uploading",
};

describe("QueryPanel", () => {
  it("shows a hint instead of checkboxes when nothing has finished parsing", () => {
    render(
      <QueryPanel
        documents={[uploadingDoc]}
        selectedIds={new Set()}
        onToggleSelect={vi.fn()}
        question=""
        onQuestionChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
      />,
    );
    expect(screen.getByText(/wait for at least one document/i)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("only lists parsed documents as selectable, not ones still uploading", () => {
    render(
      <QueryPanel
        documents={[parsedDoc, uploadingDoc]}
        selectedIds={new Set()}
        onToggleSelect={vi.fn()}
        question=""
        onQuestionChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
      />,
    );
    expect(screen.getByText("invoice.pdf")).toBeInTheDocument();
    expect(screen.queryByText("ledger.csv")).not.toBeInTheDocument();
  });

  it("disables Ask until a document is selected and a question is typed", async () => {
    const onSubmit = vi.fn();
    render(
      <QueryPanel
        documents={[parsedDoc]}
        selectedIds={new Set()}
        onToggleSelect={vi.fn()}
        question=""
        onQuestionChange={vi.fn()}
        onSubmit={onSubmit}
        loading={false}
      />,
    );

    const askButton = screen.getByRole("button", { name: "Ask" });
    expect(askButton).toBeDisabled();

    await userEvent.click(askButton);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("enables Ask and calls onSubmit once a document is selected and a question is present", async () => {
    const onSubmit = vi.fn();
    render(
      <QueryPanel
        documents={[parsedDoc]}
        selectedIds={new Set(["doc-1"])}
        onToggleSelect={vi.fn()}
        question="What is the total?"
        onQuestionChange={vi.fn()}
        onSubmit={onSubmit}
        loading={false}
      />,
    );

    const askButton = screen.getByRole("button", { name: "Ask" });
    expect(askButton).toBeEnabled();
    await userEvent.click(askButton);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("calls onToggleSelect with the document id when its checkbox is clicked", async () => {
    const onToggleSelect = vi.fn();
    render(
      <QueryPanel
        documents={[parsedDoc]}
        selectedIds={new Set()}
        onToggleSelect={onToggleSelect}
        question=""
        onQuestionChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={false}
      />,
    );
    await userEvent.click(screen.getByRole("checkbox"));
    expect(onToggleSelect).toHaveBeenCalledWith("doc-1");
  });

  it("shows Analyzing… and disables Ask while loading", () => {
    render(
      <QueryPanel
        documents={[parsedDoc]}
        selectedIds={new Set(["doc-1"])}
        onToggleSelect={vi.fn()}
        question="q"
        onQuestionChange={vi.fn()}
        onSubmit={vi.fn()}
        loading={true}
      />,
    );
    const button = screen.getByRole("button", { name: "Analyzing…" });
    expect(button).toBeDisabled();
  });
});
