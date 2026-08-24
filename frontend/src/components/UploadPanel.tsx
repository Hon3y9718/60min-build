import type { ChangeEvent } from "react";
import type { ClientDocument } from "../api/types";

type UploadPanelProps = {
  documents: ClientDocument[];
  onFilesSelected: (files: File[]) => void;
};

const STATUS_LABEL: Record<ClientDocument["status"], string> = {
  uploading: "Uploading…",
  upload_failed: "Upload failed",
  uploaded: "Uploaded",
  parsing: "Parsing…",
  parsed: "Parsed",
  parse_failed: "Parse failed",
};

function describeMeta(doc: ClientDocument): string | null {
  if (!doc.meta) return null;
  if (typeof doc.meta.pageCount === "number") {
    return `${doc.meta.pageCount} page${doc.meta.pageCount === 1 ? "" : "s"}`;
  }
  if (typeof doc.meta.rowCount === "number") {
    const columns = Array.isArray(doc.meta.columns) ? doc.meta.columns.length : undefined;
    return `${doc.meta.rowCount} row${doc.meta.rowCount === 1 ? "" : "s"}${columns ? `, ${columns} columns` : ""}`;
  }
  return null;
}

export function UploadPanel({ documents, onFilesSelected }: UploadPanelProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      onFilesSelected(files);
    }
    event.target.value = "";
  }

  return (
    <section className="panel" aria-labelledby="upload-heading">
      <h2 id="upload-heading">1. Upload documents</h2>
      <p className="panel-hint">PDF or CSV, up to 10MB each.</p>

      <label className="file-input-label">
        <input
          type="file"
          accept=".pdf,.csv,application/pdf,text/csv"
          multiple
          onChange={handleChange}
          aria-label="Upload documents"
        />
        Choose files
      </label>

      {documents.length > 0 && (
        <ul className="document-list">
          {documents.map((doc) => (
            <li key={doc.clientId} className={`document-item status-${doc.status}`}>
              <span className="document-name">{doc.fileName}</span>
              <span className="document-status" data-testid="document-status">
                {STATUS_LABEL[doc.status]}
              </span>
              {describeMeta(doc) && <span className="document-meta">{describeMeta(doc)}</span>}
              {doc.errorMessage && <span className="document-error">{doc.errorMessage}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
