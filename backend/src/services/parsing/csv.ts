import { parse } from "csv-parse/sync";
import { AppError } from "../../lib/errors.js";

export type CsvExtraction = {
  text: string;
  rowCount: number;
  columns: string[];
};

export function extractCsvContent(buffer: Buffer): CsvExtraction {
  let records: Record<string, string>[];
  try {
    records = parse(buffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch {
    throw new AppError(422, "Could not parse this CSV. Check that it has a header row and consistent columns.");
  }

  if (records.length === 0) {
    throw new AppError(422, "CSV file has no data rows.");
  }

  return {
    text: buffer.toString("utf-8"),
    rowCount: records.length,
    columns: Object.keys(records[0]),
  };
}
