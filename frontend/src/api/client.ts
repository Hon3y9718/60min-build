import type { ParseResult, QueryResponse, UploadedDocument } from "./types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function readJsonOrThrow<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export async function uploadDocument(file: File): Promise<UploadedDocument> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch(`${API_BASE_URL}/api/documents`, {
    method: "POST",
    body: formData,
  });
  return readJsonOrThrow<UploadedDocument>(response);
}

export async function parseDocument(documentId: string): Promise<ParseResult> {
  const response = await fetch(`${API_BASE_URL}/api/documents/${documentId}/parse`, {
    method: "POST",
  });
  return readJsonOrThrow<ParseResult>(response);
}

export async function queryDocuments(question: string, documentIds: string[]): Promise<QueryResponse> {
  const response = await fetch(`${API_BASE_URL}/api/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, documentIds }),
  });
  return readJsonOrThrow<QueryResponse>(response);
}
