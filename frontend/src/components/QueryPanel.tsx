import type { ChangeEvent } from "react";
import type { ClientDocument } from "../api/types";

type QueryPanelProps = {
  documents: ClientDocument[];
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  question: string;
  onQuestionChange: (question: string) => void;
  onSubmit: () => void;
  loading: boolean;
};

export function QueryPanel({
  documents,
  selectedIds,
  onToggleSelect,
  question,
  onQuestionChange,
  onSubmit,
  loading,
}: QueryPanelProps) {
  const parsedDocuments = documents.filter((doc) => doc.status === "parsed" && doc.id);
  const canSubmit = !loading && question.trim().length > 0 && selectedIds.size > 0;

  function handleQuestionChange(event: ChangeEvent<HTMLTextAreaElement>) {
    onQuestionChange(event.target.value);
  }

  function handleSubmit() {
    if (canSubmit) {
      onSubmit();
    }
  }

  return (
    <section className="panel" aria-labelledby="query-heading">
      <h2 id="query-heading">2. Ask a question</h2>

      {parsedDocuments.length === 0 ? (
        <p className="panel-hint">Upload and wait for at least one document to finish parsing.</p>
      ) : (
        <fieldset className="document-select">
          <legend>Select documents to include</legend>
          {parsedDocuments.map((doc) => (
            <label key={doc.id} className="document-checkbox">
              <input
                type="checkbox"
                checked={doc.id ? selectedIds.has(doc.id) : false}
                onChange={() => doc.id && onToggleSelect(doc.id)}
              />
              {doc.fileName}
            </label>
          ))}
        </fieldset>
      )}

      <textarea
        value={question}
        onChange={handleQuestionChange}
        placeholder="e.g. Identify inconsistencies between the application form and supporting documents"
        rows={3}
        aria-label="Question"
      />

      <button type="button" onClick={handleSubmit} disabled={!canSubmit}>
        {loading ? "Analyzing…" : "Ask"}
      </button>
    </section>
  );
}
