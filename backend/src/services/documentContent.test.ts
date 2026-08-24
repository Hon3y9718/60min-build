import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { db } from "../db/index.js";

const app = createApp();

function minimalPdf(text: string) {
  const content = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>
endobj
4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
5 0 obj
<< /Length 44 >>
stream
BT /F1 24 Tf 100 700 Td (${text}) Tj ET
endstream
endobj
trailer
<< /Size 6 /Root 1 0 R >>
%%EOF`;
  return Buffer.from(content, "latin1");
}

async function uploadDoc(buffer: Buffer, filename: string, contentType: string) {
  const res = await request(app).post("/api/documents").attach("file", buffer, { filename, contentType });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

describe("POST /api/documents/:id/parse", () => {
  it("extracts text from a PDF and tags the result with its documentId", async () => {
    const id = await uploadDoc(minimalPdf("Invoice Total 4200"), "invoice.pdf", "application/pdf");

    const res = await request(app).post(`/api/documents/${id}/parse`);

    expect(res.status).toBe(200);
    expect(res.body.documentId).toBe(id);
    expect(res.body.type).toBe("pdf");
    expect(res.body.meta.pageCount).toBe(1);
    expect(res.body.content).toContain("Invoice Total 4200");
  });

  it("extracts rows and columns from a CSV and tags the result with its documentId", async () => {
    const csv = Buffer.from("name,amount\nAcme,100\nGlobex,250\n", "utf-8");
    const id = await uploadDoc(csv, "ledger.csv", "text/csv");

    const res = await request(app).post(`/api/documents/${id}/parse`);

    expect(res.status).toBe(200);
    expect(res.body.documentId).toBe(id);
    expect(res.body.type).toBe("csv");
    expect(res.body.meta.rowCount).toBe(2);
    expect(res.body.meta.columns).toEqual(["name", "amount"]);
    expect(res.body.content).toContain("Acme,100");
  });

  it("returns 404 for an unknown document id", async () => {
    const res = await request(app).post("/api/documents/does-not-exist/parse");
    expect(res.status).toBe(404);
  });

  it("fails PDFs whose content is corrupt despite valid magic bytes", async () => {
    const corrupt = Buffer.from("%PDF-1.4\nthis is not a real pdf structure", "latin1");
    const id = await uploadDoc(corrupt, "broken.pdf", "application/pdf");

    const res = await request(app).post(`/api/documents/${id}/parse`);

    expect(res.status).toBe(422);
  });

  it("never mixes content between two parsed documents", async () => {
    const idA = await uploadDoc(minimalPdf("SECRET_TOKEN_ALPHA"), "a.pdf", "application/pdf");
    const csvB = Buffer.from("name,amount\nSECRET_TOKEN_BETA,999\n", "utf-8");
    const idB = await uploadDoc(csvB, "b.csv", "text/csv");

    const resA = await request(app).post(`/api/documents/${idA}/parse`);
    const resB = await request(app).post(`/api/documents/${idB}/parse`);

    expect(resA.body.documentId).toBe(idA);
    expect(resA.body.content).toContain("SECRET_TOKEN_ALPHA");
    expect(resA.body.content).not.toContain("SECRET_TOKEN_BETA");

    expect(resB.body.documentId).toBe(idB);
    expect(resB.body.content).toContain("SECRET_TOKEN_BETA");
    expect(resB.body.content).not.toContain("SECRET_TOKEN_ALPHA");

    const rowA = db.prepare("SELECT content_text FROM document_content WHERE document_id = ?").get(idA) as {
      content_text: string;
    };
    const rowB = db.prepare("SELECT content_text FROM document_content WHERE document_id = ?").get(idB) as {
      content_text: string;
    };
    expect(rowA.content_text).not.toContain("SECRET_TOKEN_BETA");
    expect(rowB.content_text).not.toContain("SECRET_TOKEN_ALPHA");
  });

  it("does not accept batch/multi-document parsing (route is scoped to a single :id)", async () => {
    const res = await request(app).post("/api/documents/parse");
    expect(res.status).toBe(404);
  });
});
