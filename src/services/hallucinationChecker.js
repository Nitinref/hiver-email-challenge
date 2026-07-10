import Anthropic from "@anthropic-ai/sdk";

import { env } from "../utils/env.js";
import { buildJudgePrompt } from "../prompts/judgePrompt.js";

function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$@#./:-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function extractCandidateFacts(reply) {
  const text = String(reply ?? "");
  const candidates = [];

  const patterns = [
    /\b(?:invoice|order|ticket|case|po)\s*#?\s*[A-Z0-9-]+\b/gi,
    /\b#\d+\b/g,
    /\b[A-Z]{2,}-\d+\b/g,
    /\b\d{1,2}:\d{2}\s?(?:AM|PM|am|pm)?\s?(?:UTC)?\b/g,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?\b/gi,
    /\b\d{4}-\d{2}-\d{2}\b/g,
    /\b\$?\d[\d,]*(?:\.\d{1,2})?\b/g,
    /https?:\/\/[^\s)]+/gi,
    /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern) || [];
    candidates.push(...matches.map((match) => match.trim()));
  }

  return unique(candidates);
}

function buildAllowedFactText(benchmark) {
  const pieces = [
    benchmark?.email_subject,
    benchmark?.email_body,
    ...(benchmark?.evaluation_criteria?.critical_information ?? []),
    ...(benchmark?.entities?.people ?? []),
    ...(benchmark?.entities?.organizations ?? []),
    ...(benchmark?.entities?.dates ?? []),
    ...(benchmark?.entities?.times ?? []),
    ...(benchmark?.entities?.locations ?? []),
    ...(benchmark?.entities?.currencies ?? []),
    ...(benchmark?.entities?.amounts ?? []),
    ...(benchmark?.entities?.invoice_numbers ?? []),
    ...(benchmark?.entities?.ticket_ids ?? []),
    ...(benchmark?.entities?.order_numbers ?? []),
    ...(benchmark?.entities?.meeting_links ?? []),
  ];

  return normalizeText(pieces.filter(Boolean).join(" "));
}

function isFactAllowed(fact, allowedText) {
  const normalizedFact = normalizeText(fact);
  if (!normalizedFact) {
    return true;
  }

  return allowedText.includes(normalizedFact);
}

function ruleBasedCheck({ benchmark, generatedReply }) {
  const allowedText = buildAllowedFactText(benchmark);
  const candidates = extractCandidateFacts(generatedReply);
  const hallucinatedFacts = candidates.filter((fact) => !isFactAllowed(fact, allowedText));

  const confidence = hallucinatedFacts.length === 0
    ? 0.2
    : Math.min(0.95, 0.65 + hallucinatedFacts.length * 0.1);

  return {
    hallucinationDetected: hallucinatedFacts.length > 0,
    hallucinatedFacts,
    confidence: Number(confidence.toFixed(2)),
    reasoning:
      hallucinatedFacts.length > 0
        ? `Rule-based check found unsupported facts: ${hallucinatedFacts.join(", ")}`
        : "Rule-based check did not find any unsupported explicit facts.",
  };
}

function createAnthropicClient() {
  if (!env.ANTHROPIC_API_KEY) {
    return null;
  }

  return new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
  });
}

function extractJson(text) {
  const raw = String(text ?? "").trim();
  const fenced = raw.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Claude did not return valid JSON");
  }

  return JSON.parse(fenced.slice(start, end + 1));
}

function normalizeConfidence(value, fallback = 0.5) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(0, Math.min(1, numeric));
}

function buildNoClaudeResponse(ruleBased) {
  return {
    hallucinationDetected: ruleBased.hallucinationDetected,
    hallucinatedFacts: ruleBased.hallucinatedFacts,
    confidence: ruleBased.confidence,
    reasoning:
      `${ruleBased.reasoning} Claude judge skipped because ANTHROPIC_API_KEY is missing.`,
    ruleBased,
    llmJudge: {
      skipped: true,
    },
    score: ruleBased.hallucinationDetected
      ? Math.max(0, Math.round((1 - ruleBased.confidence) * 100))
      : 100,
  };
}

export async function checkHallucination({
  benchmark,
  email_subject,
  email_body,
  generatedReply,
}) {
  const ruleBased = ruleBasedCheck({ benchmark, generatedReply });
  const anthropic = createAnthropicClient();

  if (!anthropic) {
    return buildNoClaudeResponse(ruleBased);
  }

  try {
    const prompt = buildJudgePrompt({
      mode: "hallucination",
      benchmark,
      email_subject,
      email_body,
      generatedReply,
      analysis: ruleBased,
    });

    const response = await anthropic.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 500,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
    });

    const text = response.content
      .map((block) => (block?.type === "text" ? block.text : ""))
      .join("")
      .trim();
    const judge = extractJson(text);

    const judgeFacts = Array.isArray(judge.hallucinatedFacts)
      ? judge.hallucinatedFacts.map((value) => String(value).trim()).filter(Boolean)
      : [];
    const combinedFacts = unique([...ruleBased.hallucinatedFacts, ...judgeFacts]);
    const combinedDetected =
      Boolean(ruleBased.hallucinationDetected) || Boolean(judge.hallucinationDetected);
    const combinedConfidence = normalizeConfidence(
      (normalizeConfidence(ruleBased.confidence, 0.2) +
        normalizeConfidence(judge.confidence, 0.2)) /
        2,
      0.2
    );

    return {
      hallucinationDetected: combinedDetected,
      hallucinatedFacts: combinedFacts,
      confidence: Number(combinedConfidence.toFixed(2)),
      reasoning: String(judge.reasoning ?? ruleBased.reasoning),
      ruleBased,
      llmJudge: {
        hallucinationDetected: Boolean(judge.hallucinationDetected),
        hallucinatedFacts: judgeFacts,
        confidence: normalizeConfidence(judge.confidence, 0.2),
        reasoning: String(judge.reasoning ?? ""),
      },
      score: combinedDetected
        ? Math.max(0, Math.round((1 - combinedConfidence) * 100))
        : 100,
    };
  } catch (error) {
    return {
      hallucinationDetected: ruleBased.hallucinationDetected,
      hallucinatedFacts: ruleBased.hallucinatedFacts,
      confidence: ruleBased.confidence,
      reasoning: `${ruleBased.reasoning} Claude judge failed gracefully: ${error.message}`,
      ruleBased,
      llmJudge: {
        skipped: true,
        error: error.message,
      },
      score: ruleBased.hallucinationDetected
        ? Math.max(0, Math.round((1 - ruleBased.confidence) * 100))
        : 100,
    };
  }
}
