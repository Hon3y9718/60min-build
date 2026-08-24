import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
});

// jsdom's `navigator.clipboard` is getter-only, so plain assignment
// (`Object.assign(navigator, { clipboard: ... })`) fails inconsistently
// depending on environment setup order. Define it once, here, with a
// mock that every test file can read/assert against.
Object.defineProperty(navigator, "clipboard", {
  value: { writeText: vi.fn().mockResolvedValue(undefined) },
  writable: true,
  configurable: true,
});
