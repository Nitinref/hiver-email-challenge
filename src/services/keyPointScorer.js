const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "before",
  "by",
  "for",
  "from",
  "have",
  "has",
  "in",
  "is",
  "it",
  "let",
  "let's",
  "of",
  "on",
  "or",
  "our",
  "please",
  "the",
  "to",
  "up",
  "we",
  "will",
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

function tokenize(value) {
  return normalizeText(value)
    .split(" ")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !STOP_WORDS.has(part));
}

function pointMatchesReply(point, reply) {
  const normalizedPoint = normalizeText(point);
  const normalizedReply = normalizeText(reply);

  if (!normalizedPoint || !normalizedReply) {
    return false;
  }

  if (normalizedReply.includes(normalizedPoint)) {
    return true;
  }

  const pointTokens = tokenize(point);

  if (pointTokens.length === 0) {
    return false;
  }

  const matchedTokens = pointTokens.filter((token) => normalizedReply.includes(token));
  const tokenCoverage = matchedTokens.length / pointTokens.length;
  const hasNumericToken = pointTokens.some((token) => /\d/.test(token));
  const numericCoverage = hasNumericToken
    ? pointTokens.filter((token) => /\d/.test(token)).every((token) => normalizedReply.includes(token))
    : true;

  return tokenCoverage >= (hasNumericToken ? 0.75 : 0.6) && numericCoverage;
}

function buildMatchEntry(point, reply) {
  return {
    point,
    matched: pointMatchesReply(point, reply),
  };
}

function computeScore(matchedMandatory, totalMandatory, matchedOptional, totalOptional) {
  const mandatoryScore =
    totalMandatory === 0 ? 100 : (matchedMandatory / totalMandatory) * 80;
  const optionalScore =
    totalOptional === 0 ? 20 : (matchedOptional / totalOptional) * 20;

  return Math.round(Math.min(100, mandatoryScore + optionalScore));
}

export function scoreKeyPoints({ benchmark, generatedReply }) {
  const keyPoints = Array.isArray(benchmark?.key_points) ? benchmark.key_points : [];
  const reply = String(generatedReply ?? "");

  const evaluatedPoints = keyPoints.map((point) => ({
    point: point?.point ?? "",
    mandatory: Boolean(point?.mandatory),
    matched: pointMatchesReply(point?.point ?? "", reply),
  }));

  const matchedMandatoryPoints = evaluatedPoints
    .filter((entry) => entry.mandatory && entry.matched)
    .map(({ point }) => buildMatchEntry(point, reply));

  const matchedOptionalPoints = evaluatedPoints
    .filter((entry) => !entry.mandatory && entry.matched)
    .map(({ point }) => buildMatchEntry(point, reply));

  const missingMandatoryPoints = evaluatedPoints
    .filter((entry) => entry.mandatory && !entry.matched)
    .map(({ point }) => buildMatchEntry(point, reply));

  const missingOptionalPoints = evaluatedPoints
    .filter((entry) => !entry.mandatory && !entry.matched)
    .map(({ point }) => buildMatchEntry(point, reply));

  const totalMandatoryPoints = evaluatedPoints.filter((entry) => entry.mandatory).length;
  const totalOptionalPoints = evaluatedPoints.filter((entry) => !entry.mandatory).length;

  const score = computeScore(
    matchedMandatoryPoints.length,
    totalMandatoryPoints,
    matchedOptionalPoints.length,
    totalOptionalPoints
  );

  const reasoningParts = [];

  reasoningParts.push(
    `${matchedMandatoryPoints.length}/${totalMandatoryPoints || 0} mandatory points matched`
  );

  if (totalOptionalPoints > 0) {
    reasoningParts.push(
      `${matchedOptionalPoints.length}/${totalOptionalPoints} optional points matched`
    );
  }

  if (missingMandatoryPoints.length > 0) {
    reasoningParts.push(
      `Missing mandatory points: ${missingMandatoryPoints.map((item) => item.point).join("; ")}`
    );
  }

  return {
    totalMandatoryPoints,
    totalOptionalPoints,
    matchedMandatoryPoints,
    matchedOptionalPoints,
    missingMandatoryPoints,
    missingOptionalPoints,
    percentageScore: score,
    reasoning: reasoningParts.join(". "),
  };
}
