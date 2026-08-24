export const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
// gpt-5-mini: strong reasoning, JSON mode support, cost-effective for
// per-chunk extraction calls. (Switched from Groq after quota exhaustion;
// confirmed working live against the real API before switching.)
export const OPENAI_MODEL = "gpt-5-mini";

// gpt-5-mini's context window is far larger than a typical document, so this
// is sized to fit the vast majority of real documents in a single call
// (e.g. a 63,000-char employee handbook that previously needed 6 sequential
// chunk calls now needs 1) while still leaving headroom in the context
// window for the system prompt and response. Documents beyond this still
// fall back to multiple chunks, run in parallel (see MAX_CHUNKS_PER_DOCUMENT
// and lib/concurrency.ts) rather than sequentially.
export const CHUNK_MAX_CHARS = 80_000;

// Hard cap on chunks processed for one document, so a pathologically large
// file can't trigger unbounded LLM calls / cost. Remaining content beyond
// this is dropped and flagged via `truncated` in the response.
export const MAX_CHUNKS_PER_DOCUMENT = 8;

// Hard cap on documents analyzed in a single /api/query call.
export const MAX_DOCUMENTS_PER_QUERY = 10;

// How many chunk calls (within one document) / document analyses (within
// one query) may be in flight at once. Bounds worst-case simultaneous
// OpenAI requests to CHUNK_CONCURRENCY * DOCUMENT_CONCURRENCY so a large
// multi-document query can't burst into provider rate limits, while still
// running independent work in parallel instead of one-at-a-time.
export const CHUNK_CONCURRENCY = 4;
export const DOCUMENT_CONCURRENCY = 3;
