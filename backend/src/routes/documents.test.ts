import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";

const app = createApp();

const MINIMAL_PDF = Buffer.from("%PDF-1.4\n%%EOF", "latin1");
const CSV_CONTENT = Buffer.from("name,amount\nAcme,100\n", "utf-8");

describe("POST /api/documents", () => {
  it("accepts a valid PDF and returns a randomly generated document id", async () => {
    const res = await request(app)
      .post("/api/documents")
      .attach("file", MINIMAL_PDF, { filename: "statement.pdf", contentType: "application/pdf" });

    expect(res.status).toBe(201);
    expect(res.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.originalName).toBe("statement.pdf");
    expect(res.body.mimeType).toBe("application/pdf");
    expect(res.body.status).toBe("uploaded");
  });

  it("accepts a valid CSV", async () => {
    const res = await request(app)
      .post("/api/documents")
      .attach("file", CSV_CONTENT, { filename: "data.csv", contentType: "text/csv" });

    expect(res.status).toBe(201);
    expect(res.body.mimeType).toBe("text/csv");
  });

  it("rejects an unsupported file type", async () => {
    const res = await request(app)
      .post("/api/documents")
      .attach("file", Buffer.from("hello"), { filename: "notes.txt", contentType: "text/plain" });

    expect(res.status).toBe(400);
  });

  it("rejects a file whose extension does not match its declared mime-type", async () => {
    const res = await request(app)
      .post("/api/documents")
      .attach("file", MINIMAL_PDF, { filename: "statement.pdf", contentType: "text/csv" });

    expect(res.status).toBe(400);
  });

  it("rejects content that fails the magic-byte check despite a valid extension/mime-type", async () => {
    const res = await request(app)
      .post("/api/documents")
      .attach("file", Buffer.from("this is not really a pdf"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });

    expect(res.status).toBe(400);
  });

  it("rejects files over the 10MB limit", async () => {
    const oversized = Buffer.concat([MINIMAL_PDF, Buffer.alloc(10 * 1024 * 1024)]);
    const res = await request(app)
      .post("/api/documents")
      .attach("file", oversized, { filename: "big.pdf", contentType: "application/pdf" });

    expect(res.status).toBe(413);
  });

  it("rejects requests with no file", async () => {
    const res = await request(app).post("/api/documents");
    expect(res.status).toBe(400);
  });
});
