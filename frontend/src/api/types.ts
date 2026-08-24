export type UploadedDocument = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: string;
  createdAt: string;
};

export type ParseResult = {
  documentId: string;
  originalName: string;
  type: "pdf" | "csv";
  charCount: number;
  meta: Record<string, unknown>;
  content: string;
  extractedAt: string;
};

export type FindingType = "key_value" | "discrepancy" | "missing_information" | "summary";
export type Confidence = "high" | "medium" | "low";

export type Finding = {
  type: FindingType;
  label: string;
  value: string;
  evidence: string;
  confidence: Confidence;
};

export type AnalyzeResult = {
  documentId: string;
  originalName: string;
  question: string;
  chunkCount: number;
  truncated: boolean;
  findings: Finding[];
};

export type QueryResultItem =
  | (AnalyzeResult & { status: "ok" })
  | { documentId: string; status: "error"; error: string };

export type SynthesisSupportingPoint = {
  point: string;
  documentId: string;
  documentName: string;
  evidence: string;
};

export type SynthesisAnswer = {
  answer: string;
  supportingPoints: SynthesisSupportingPoint[];
  caveats: string[];
};

export type QueryResponse = {
  question: string;
  answer: SynthesisAnswer | null;
  answerError: string | null;
  results: QueryResultItem[];
};

// Client-side document tracking state, layered on top of the backend's
// `status` field to also capture in-flight/failed upload and parse steps
// that never made it into the documents table.
export type ClientDocumentStatus =
  | "uploading"
  | "upload_failed"
  | "uploaded"
  | "parsing"
  | "parsed"
  | "parse_failed";

export type ClientDocument = {
  clientId: string;
  id: string | null;
  fileName: string;
  status: ClientDocumentStatus;
  meta?: Record<string, unknown>;
  errorMessage?: string;
};
