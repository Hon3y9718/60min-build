import { useState } from "react";
import { ApiError, parseDocument, queryDocuments, uploadDocument } from "./api/client";
import type { ClientDocument, QueryResponse } from "./api/types";
import { UploadPanel } from "./components/UploadPanel";
import { QueryPanel } from "./components/QueryPanel";
import { ResultsPanel } from "./components/ResultsPanel";
import "./App.css";

function createClientId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

export default function App() {
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [question, setQuestion] = useState("");
  const [queryResponse, setQueryResponse] = useState<QueryResponse | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [queryLoading, setQueryLoading] = useState(false);

  function updateDocument(clientId: string, patch: Partial<ClientDocument>) {
    setDocuments((prev) => prev.map((doc) => (doc.clientId === clientId ? { ...doc, ...patch } : doc)));
  }

  function handleFilesSelected(files: File[]) {
    for (const file of files) {
      const clientId = createClientId();
      setDocuments((prev) => [
        ...prev,
        { clientId, id: null, fileName: file.name, status: "uploading" },
      ]);
      void runUploadAndParse(clientId, file);
    }
  }

  async function runUploadAndParse(clientId: string, file: File) {
    let documentId: string;
    try {
      const uploaded = await uploadDocument(file);
      documentId = uploaded.id;
      updateDocument(clientId, { id: uploaded.id, status: "uploaded" });
    } catch (err) {
      updateDocument(clientId, {
        status: "upload_failed",
        errorMessage: err instanceof ApiError ? err.message : "Upload failed.",
      });
      return;
    }

    updateDocument(clientId, { status: "parsing" });
    try {
      const parsed = await parseDocument(documentId);
      updateDocument(clientId, { status: "parsed", meta: parsed.meta });
    } catch (err) {
      updateDocument(clientId, {
        status: "parse_failed",
        errorMessage: err instanceof ApiError ? err.message : "Parsing failed.",
      });
    }
  }

  function handleToggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleSubmitQuery() {
    setQueryLoading(true);
    setQueryError(null);
    try {
      const response = await queryDocuments(question.trim(), Array.from(selectedIds));
      setQueryResponse(response);
    } catch (err) {
      setQueryResponse(null);
      setQueryError(err instanceof ApiError ? err.message : "Query failed.");
    } finally {
      setQueryLoading(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Document Intelligence Workbench</h1>
        <p>Upload documents, ask a question, and get findings traceable back to their source document.</p>
      </header>

      <main className="app-main">
        <UploadPanel documents={documents} onFilesSelected={handleFilesSelected} />
        <QueryPanel
          documents={documents}
          selectedIds={selectedIds}
          onToggleSelect={handleToggleSelect}
          question={question}
          onQuestionChange={setQuestion}
          onSubmit={handleSubmitQuery}
          loading={queryLoading}
        />
        <ResultsPanel response={queryResponse} error={queryError} />
      </main>
    </div>
  );
}
