import type { DocType } from "../lib/documentType.js";

export function chunkDocumentContent(docType: DocType, text: string, maxChars: number): string[] {
  if (text.length <= maxChars) {
    return [text];
  }
  return docType === "csv" ? chunkCsvByRows(text, maxChars) : chunkTextByParagraphs(text, maxChars);
}

function chunkTextByParagraphs(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    const candidate = current ? `${current}\n\n${paragraph}` : paragraph;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) {
      chunks.push(current);
      current = "";
    }
    if (paragraph.length > maxChars) {
      for (let i = 0; i < paragraph.length; i += maxChars) {
        chunks.push(paragraph.slice(i, i + maxChars));
      }
    } else {
      current = paragraph;
    }
  }
  if (current) {
    chunks.push(current);
  }
  return chunks;
}

// Keeps every chunk a valid, self-contained mini-CSV: the header row is
// repeated at the top of each chunk so a chunk never needs another chunk's
// context to be understood on its own.
function chunkCsvByRows(text: string, maxChars: number): string[] {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length <= 1) {
    return [text];
  }

  const [header, ...rows] = lines;
  const chunks: string[] = [];
  let current = header;

  for (const row of rows) {
    const candidate = `${current}\n${row}`;
    if (candidate.length > maxChars && current !== header) {
      chunks.push(current);
      current = `${header}\n${row}`;
    } else {
      current = candidate;
    }
  }
  if (current !== header) {
    chunks.push(current);
  }
  return chunks.length > 0 ? chunks : [text];
}
