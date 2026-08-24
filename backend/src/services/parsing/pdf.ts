import { PDFParse } from "pdf-parse";
import { AppError } from "../../lib/errors.js";

export type PdfExtraction = {
  text: string;
  pageCount: number;
};

export async function extractPdfContent(buffer: Buffer): Promise<PdfExtraction> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return { text: result.text, pageCount: result.total };
  } catch {
    throw new AppError(422, "Could not extract text from this PDF. It may be corrupted, encrypted, or scanned without a text layer.");
  } finally {
    await parser.destroy();
  }
}
