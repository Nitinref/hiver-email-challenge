import Anthropic from "@anthropic-ai/sdk";

import { env } from "../utils/env.js";
import { buildReplyPrompt } from "../prompts/replyPrompt.js";

function createAnthropicClient() {
  if (!env.ANTHROPIC_API_KEY) {
    const error = new Error("ANTHROPIC_API_KEY is not configured");
    error.statusCode = 500;
    throw error;
  }

  return new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
  });
}

function extractText(content) {
  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((block) => (block && block.type === "text" ? block.text : ""))
    .join("")
    .trim();
}

function buildUsage(usage) {
  if (!usage) {
    return {};
  }

  return {
    input_tokens: usage.input_tokens ?? 0,
    output_tokens: usage.output_tokens ?? 0,
    cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
  };
}

export async function generateReply({ email_subject, email_body }) {
  try {
    const anthropic = createAnthropicClient();
    const prompt = buildReplyPrompt({ email_subject, email_body });

    const response = await anthropic.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 700,
      temperature: 0.3,
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
    });

    const reply = extractText(response.content);

    if (!reply) {
      const error = new Error("Claude returned an empty reply");
      error.statusCode = 502;
      throw error;
    }

    return {
      reply,
      model: response.model || env.ANTHROPIC_MODEL,
      usage: buildUsage(response.usage),
    };
  } catch (error) {
    const isConfigError = error?.statusCode === 500;
    const errorText = String(error?.message ?? "");
    const isAuthError =
      errorText.toLowerCase().includes("authentication_error") ||
      errorText.toLowerCase().includes("invalid x-api-key") ||
      errorText.toLowerCase().includes("api key");
    const wrapped = new Error(
      isConfigError ? error.message : "Anthropic request failed"
    );
    wrapped.statusCode = isConfigError ? 500 : isAuthError ? 401 : 500;
    wrapped.cause = error;
    throw wrapped;
  }
}
