export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10MB

type SupportedDoc = {
  extensions: string[];
  mimeTypes: string[];
};

export const SUPPORTED_DOCUMENT_TYPES: Record<"pdf" | "csv", SupportedDoc> = {
  pdf: {
    extensions: [".pdf"],
    mimeTypes: ["application/pdf"],
  },
  csv: {
    extensions: [".csv"],
    mimeTypes: ["text/csv", "application/csv", "application/vnd.ms-excel"],
  },
};

export const ALLOWED_EXTENSIONS = new Set(
  Object.values(SUPPORTED_DOCUMENT_TYPES).flatMap((t) => t.extensions),
);

export const ALLOWED_MIME_TYPES = new Set(
  Object.values(SUPPORTED_DOCUMENT_TYPES).flatMap((t) => t.mimeTypes),
);
