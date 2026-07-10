import fs from "node:fs/promises";
import path from "node:path";

import { scoreKeyPoints } from "./keyPointScorer.js";
import { checkHallucination } from "./hallucinationChecker.js";
import { judgeReply, judgeToneConsistency } from "./llmJudge.js";

const DATASET_PATH = path.resolve(process.cwd(), "data", "dataset.json");

let datasetCache = null;

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "do",
  "for",
  "from",
  "have",
  "has",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "our",
  "please",
  "the",
  "to",
  "with",
  "you",
  "your",
]);

function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}$@#./:-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function loadDataset() {
  if (datasetCache) {
    return datasetCache;
  }

  const raw = await fs.readFile(DATASET_PATH, "utf8");
  const parsed = JSON.parse(raw);

  if (!Array.isArray(parsed)) {
    throw new Error("Dataset file must contain an array of benchmark emails");
  }

  datasetCache = parsed;
  return datasetCache;
}

function findBenchmark(dataset, { benchmarkId, email_subject, email_body }) {
  if (benchmarkId !== undefined && benchmarkId !== null) {
    const byId = dataset.find((entry) => String(entry.id) === String(benchmarkId));
    if (byId) {
      return byId;
    }
  }

  const subject = normalizeText(email_subject);
  const body = normalizeText(email_body);

  return dataset.find(
    (entry) =>
      normalizeText(entry.email_subject) === subject &&
      normalizeText(entry.email_body) === body
  );
}

function textContainsReplyItem(reply, item) {
  const normalizedReply = normalizeText(reply);
  const normalizedItem = normalizeText(item);

  if (!normalizedReply || !normalizedItem) {
    return false;
  }

  if (normalizedReply.includes(normalizedItem)) {
    return true;
  }

  const replyTokens = normalizedReply.split(" ").filter(Boolean);
  const itemTokens = normalizedItem
    .split(" ")
    .filter(Boolean)
    .filter((token) => !STOP_WORDS.has(token));

  if (itemTokens.length === 0) {
    return false;
  }

  const matchedTokens = itemTokens.filter((token) => normalizedReply.includes(token));
  const tokenCoverage = matchedTokens.length / itemTokens.length;
  const hasNumericToken = itemTokens.some((token) => /\d/.test(token));
  const numericCoverage = hasNumericToken
    ? itemTokens.filter((token) => /\d/.test(token)).every((token) => normalizedReply.includes(token))
    : true;

  return tokenCoverage >= (hasNumericToken ? 0.75 : 0.6) && numericCoverage;
}

function scoreMustInclude(generatedReply, benchmark) {
  const requiredItems = Array.isArray(benchmark?.evaluation_criteria?.must_include)
    ? benchmark.evaluation_criteria.must_include
    : [];

  const matchedItems = [];
  const missingItems = [];

  for (const item of requiredItems) {
    if (textContainsReplyItem(generatedReply, item)) {
      matchedItems.push(item);
    } else {
      missingItems.push(item);
    }
  }

  const score =
    requiredItems.length === 0
      ? 100
      : Math.round((matchedItems.length / requiredItems.length) * 100);

  return {
    score,
    totalItems: requiredItems.length,
    matchedItems,
    missingItems,
    reasoning:
      missingItems.length > 0
        ? `Missing required items: ${missingItems.join("; ")}`
        : "All required items were present in the reply.",
  };
}

function scoreMustNotInclude(generatedReply, benchmark) {
  const forbiddenItems = Array.isArray(benchmark?.evaluation_criteria?.must_not_include)
    ? benchmark.evaluation_criteria.must_not_include
    : [];

  const violations = forbiddenItems.filter((item) => textContainsReplyItem(generatedReply, item));
  const score =
    forbiddenItems.length === 0
      ? 100
      : Math.max(
          0,
          Math.round(
            ((forbiddenItems.length - violations.length) / forbiddenItems.length) * 100
          )
        );

  return {
    score,
    totalItems: forbiddenItems.length,
    violations,
    reasoning:
      violations.length > 0
        ? `Forbidden content detected: ${violations.join("; ")}`
        : "No forbidden items were detected in the reply.",
  };
}

function scoreInformationPreservation(generatedReply, benchmark) {
  const criticalInformation = Array.isArray(benchmark?.evaluation_criteria?.critical_information)
    ? benchmark.evaluation_criteria.critical_information
    : [];

  const missingEntities = criticalInformation.filter(
    (item) => !textContainsReplyItem(generatedReply, item)
  );
  const preservedEntities = criticalInformation.filter(
    (item) => textContainsReplyItem(generatedReply, item)
  );

  const score =
    criticalInformation.length === 0
      ? 100
      : Math.round((preservedEntities.length / criticalInformation.length) * 100);

  return {
    score,
    preservedEntities,
    missingEntities,
    reasoning:
      missingEntities.length > 0
        ? `Missing critical information: ${missingEntities.join("; ")}`
        : "All critical information items were preserved.",
  };
}

function clampScore(value, fallback = 0) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(0, Math.min(100, numeric));
}

function buildWeightedScore({
  keyPointCoverage,
  mustInclude,
  mustNotInclude,
  hallucination,
  tone,
  informationPreservation,
  llmJudge,
  benchmark,
}) {
  const weights = benchmark?.evaluation_criteria?.evaluation_weights ?? {
    correctness: 40,
    completeness: 25,
    tone: 15,
    hallucination: 20,
  };

  const correctnessScore = Math.round(
    (clampScore(keyPointCoverage?.percentageScore, 0) +
      clampScore(mustNotInclude?.score, 0) +
      clampScore(informationPreservation?.score, 0) +
      clampScore(llmJudge?.correctness, 0) * 10) /
      4
  );

  const completenessScore = Math.round(
    (clampScore(keyPointCoverage?.percentageScore, 0) +
      clampScore(mustInclude?.score, 0) +
      clampScore(llmJudge?.completeness, 0) * 10) /
      3
  );

  const toneScore = Math.round(
    (clampScore(tone?.score, 0) + clampScore(llmJudge?.tone, 0) * 10) / 2
  );

  const hallucinationScore = Math.round(
    (clampScore(hallucination?.score, 0) +
      clampScore(llmJudge?.hallucination, 0) * 10) /
      2
  );

  const weighted =
    correctnessScore * (weights.correctness / 100) +
    completenessScore * (weights.completeness / 100) +
    toneScore * (weights.tone / 100) +
    hallucinationScore * (weights.hallucination / 100);

  return {
    correctnessScore,
    completenessScore,
    toneScore,
    hallucinationScore,
    overallScore: Math.max(0, Math.min(100, Math.round(weighted))),
  };
}

export async function evaluateReply({
  benchmarkId,
  email_subject,
  email_body,
  generatedReply,
}) {
  const dataset = await loadDataset();
  const benchmark = findBenchmark(dataset, {
    benchmarkId,
    email_subject,
    email_body,
  });

  if (!benchmark) {
    const error = new Error("No matching benchmark found in data/dataset.json");
    error.statusCode = 404;
    throw error;
  }

  const keyPointCoverage = scoreKeyPoints({
    benchmark,
    generatedReply,
  });

  const mustInclude = scoreMustInclude(generatedReply, benchmark);
  const mustNotInclude = scoreMustNotInclude(generatedReply, benchmark);
  const informationPreservation = scoreInformationPreservation(
    generatedReply,
    benchmark
  );

  const [hallucination, tone] = await Promise.all([
    checkHallucination({
      benchmark,
      email_subject,
      email_body,
      generatedReply,
    }),
    judgeToneConsistency({
      benchmark,
      email_subject,
      email_body,
      generatedReply,
    }),
  ]);

  const analysis = {
    keyPointCoverage,
    mustInclude,
    mustNotInclude,
    hallucination,
    tone,
    informationPreservation,
  };

  const llmJudge = await judgeReply({
    benchmark,
    email_subject,
    email_body,
    generatedReply,
    analysis,
  });

  const finalScores = buildWeightedScore({
    keyPointCoverage,
    mustInclude,
    mustNotInclude,
    hallucination,
    tone,
    informationPreservation,
    llmJudge,
    benchmark,
  });

  return {
    overallScore: finalScores.overallScore,
    keyPointCoverage,
    mustInclude,
    mustNotInclude,
    hallucination,
    tone,
    informationPreservation,
    llmJudge,
    benchmark: {
      id: benchmark.id,
      category: benchmark.category,
      industry: benchmark.industry,
      difficulty: benchmark.difficulty,
      tone: benchmark.tone,
    },
    scoreBreakdown: {
      correctnessScore: finalScores.correctnessScore,
      completenessScore: finalScores.completenessScore,
      toneScore: finalScores.toneScore,
      hallucinationScore: finalScores.hallucinationScore,
      weights: benchmark?.evaluation_criteria?.evaluation_weights ?? {
        correctness: 40,
        completeness: 25,
        tone: 15,
        hallucination: 20,
      },
    },
  };
}
