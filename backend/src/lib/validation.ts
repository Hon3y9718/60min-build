import { AppError } from "./errors.js";

export function requireNonEmptyString(value: unknown, fieldName: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new AppError(400, `"${fieldName}" is required and must be a non-empty string.`);
  }
  return value.trim();
}
