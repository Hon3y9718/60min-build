import { env } from "../config/env.js";
import { GROQ_API_URL, GROQ_MODEL } from "../config/llm.js";
import { AppError } from "../lib/errors.js";

export type GroqMessage = {
  role: "system" | "user";
  content: string;
};

export async function callGroqChat(messages: GroqMessage[]): Promise<string> {
  if (!env.groqApiKey) {
    throw new AppError(500, "GROQ_API_KEY is not configured on the server.");
  }

  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.groqApiKey}`,
    },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages,
      temperature: 0.1,
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new AppError(502, `Groq API request failed (${response.status}): ${body.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;

  if (typeof content !== "string") {
    throw new AppError(502, "Groq API returned an unexpected response shape.");
  }

  return content;
}
