import { env } from "../config/env.js";
import { OPENAI_API_URL, OPENAI_MODEL } from "../config/llm.js";
import { AppError } from "../lib/errors.js";

export type ChatMessage = {
  role: "system" | "user";
  content: string;
};

export async function callOpenAiChat(messages: ChatMessage[]): Promise<string> {
  if (!env.openaiApiKey) {
    throw new AppError(500, "OPEN_AI_API_KEY is not configured on the server.");
  }

  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      messages,
      // Reasoning models (gpt-5 family) only support the default
      // temperature and reject an explicit override, so none is sent here.
      response_format: { type: "json_object" },
      // This is bounded extraction (verbatim-evidence-required findings),
      // not open-ended reasoning — "minimal" cut measured latency ~3x on a
      // realistic prompt with no drop in output schema correctness, and the
      // evidence-validation layer (parseFindings) catches ungrounded output
      // regardless of reasoning depth.
      reasoning_effort: "minimal",
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new AppError(502, `OpenAI API request failed (${response.status}): ${body.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;

  if (typeof content !== "string") {
    throw new AppError(502, "OpenAI API returned an unexpected response shape.");
  }

  return content;
}
