export const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
// llama-3.3-70b-versatile has been removed from Groq's catalog; gpt-oss-120b
// is the closest available equivalent (large, strong general reasoning).
export const GROQ_MODEL = "openai/gpt-oss-120b";

// Conservative per-request character budget so a single chunk stays well
// within the model's context window and typical Groq rate limits.
export const CHUNK_MAX_CHARS = 12_000;

// Hard cap on chunks processed for one document, so a pathologically large
// file can't trigger unbounded LLM calls / cost. Remaining content beyond
// this is dropped and flagged via `truncated` in the response.
export const MAX_CHUNKS_PER_DOCUMENT = 8;

// Hard cap on documents analyzed in a single /api/query call.
export const MAX_DOCUMENTS_PER_QUERY = 10;
