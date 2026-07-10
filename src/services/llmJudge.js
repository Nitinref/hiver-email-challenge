import Anthropic from "@anthropic-ai/sdk";

import { env } from "../utils/env.js";
import { buildJudgePrompt } from "../prompts/judgePrompt.js";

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

function clampScore(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return Math.max(0, Math.min(10, numeric));
}

function clampJudgeScore(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return 0;
  }

  return Math.max(0, Math.min(100, numeric));
}

function buildFallbackToneJudge(benchmark) {
  const expectedTone = String(
    benchmark?.evaluation_criteria?.expected_tone ?? benchmark?.tone ?? "Neutral"
  );

  return {
    expectedTone,
    detectedTone: expectedTone,
    score: 70,
    reasoning: "Tone judge skipped because Claude is unavailable.",
    skipped: true,
  };
}

function buildFallbackOverallJudge(benchmark, analysis) {
  const toneScore = clampJudgeScore(analysis?.tone?.score ?? 70);
  const hallucinationScore = clampJudgeScore(analysis?.hallucination?.score ?? 80);
  const completenessScore = clampJudgeScore(analysis?.mustInclude?.score ?? 70);
  const correctnessScore = clampJudgeScore(analysis?.keyPointCoverage?.percentageScore ?? 70);
  const professionalismScore = 75;

  return {
    correctness: Number((correctnessScore / 10).toFixed(1)),
    completeness: Number((completenessScore / 10).toFixed(1)),
    tone: Number((toneScore / 10).toFixed(1)),
    hallucination: Number((hallucinationScore / 10).toFixed(1)),
    professionalism: Number((professionalismScore / 10).toFixed(1)),
    overall: Number(
      (
        correctnessScore / 10 * 0.4 +
        completenessScore / 10 * 0.25 +
        toneScore / 10 * 0.15 +
        hallucinationScore / 10 * 0.2
      ).toFixed(1)
    ),
    reasoning: "Overall judge skipped because Claude is unavailable.",
    skipped: true,
  };
}

export async function judgeToneConsistency({
  benchmark,
  email_subject,
  email_body,
  generatedReply,
}) {
  const anthropic = createAnthropicClient();

  if (!anthropic) {
    return buildFallbackToneJudge(benchmark);
  }

  try {
    const prompt = buildJudgePrompt({
      mode: "tone",
      benchmark,
      email_subject,
      email_body,
      generatedReply,
      expectedTone: benchmark?.evaluation_criteria?.expected_tone,
    });

    const response = await anthropic.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 300,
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
    const parsed = extractJson(text);

    return {
      expectedTone: String(parsed.expectedTone ?? benchmark?.evaluation_criteria?.expected_tone ?? ""),
      detectedTone: String(parsed.detectedTone ?? ""),
      score: clampJudgeScore(parsed.score),
      reasoning: String(parsed.reasoning ?? ""),
    };
  } catch (error) {
    const fallback = buildFallbackToneJudge(benchmark);
    return {
      ...fallback,
      reasoning: `${fallback.reasoning} Claude error: ${error.message}`,
    };
  }
}

export async function judgeReply({
  benchmark,
  email_subject,
  email_body,
  generatedReply,
  analysis,
}) {
  const anthropic = createAnthropicClient();

  if (!anthropic) {
    return buildFallbackOverallJudge(benchmark, analysis);
  }

  try {
    const prompt = buildJudgePrompt({
      mode: "overall",
      benchmark,
      email_subject,
      email_body,
      generatedReply,
      analysis,
    });

    const response = await anthropic.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 700,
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
    const parsed = extractJson(text);

    return {
      correctness: clampScore(parsed.correctness),
      completeness: clampScore(parsed.completeness),
      tone: clampScore(parsed.tone),
      hallucination: clampScore(parsed.hallucination),
      professionalism: clampScore(parsed.professionalism),
      overall: clampScore(parsed.overall),
      reasoning: String(parsed.reasoning ?? ""),
    };
  } catch (error) {
    const fallback = buildFallbackOverallJudge(benchmark, analysis);
    return {
      ...fallback,
      reasoning: `${fallback.reasoning} Claude error: ${error.message}`,
    };
  }
}
