function normalizeText(value) {
  return String(value ?? "").trim();
}

function stringifyContext(value) {
  return JSON.stringify(value, null, 2);
}

function buildCommonInstructions() {
  return [
    "Return ONLY valid JSON.",
    "Do not wrap the response in markdown code fences.",
    "Do not include any commentary outside the JSON object.",
    "Use double quotes for all JSON keys and string values.",
  ].join(" ");
}

export function buildJudgePrompt({
  mode,
  benchmark,
  email_subject,
  email_body,
  generatedReply,
  expectedTone,
  analysis,
}) {
  const subject = normalizeText(email_subject);
  const body = normalizeText(email_body);
  const reply = normalizeText(generatedReply);

  if (mode === "tone") {
    return `${buildCommonInstructions()}

You are judging whether an email reply matches the expected tone.

Expected output schema:
{
  "expectedTone": "string",
  "detectedTone": "string",
  "score": number,
  "reasoning": "string"
}

Rules:
- Score must be an integer or decimal from 0 to 100.
- Use the expected tone from the benchmark and the actual tone of the reply.
- Be strict but fair.

Benchmark context:
${stringifyContext({
  expectedTone: normalizeText(expectedTone || benchmark?.evaluation_criteria?.expected_tone),
  reference_style: benchmark?.reference_style ?? {},
})}

Email subject:
${subject || "(No subject provided)"}

Email body:
${body || "(No body provided)"}

Generated reply:
${reply || "(No generated reply provided)"}`;
  }

  if (mode === "hallucination") {
    return `${buildCommonInstructions()}

You are checking whether the reply introduces facts that are not supported by the original email.

Expected output schema:
{
  "hallucinationDetected": true,
  "hallucinatedFacts": ["string"],
  "confidence": number,
  "reasoning": "string"
}

Rules:
- confidence must be a number from 0 to 1.
- hallucinatedFacts should contain only facts that are unsupported or invented.
- If no hallucination is present, return false, an empty array, and a low confidence value.

Original email:
${stringifyContext({
  subject,
  body,
  benchmark: {
    critical_information: benchmark?.evaluation_criteria?.critical_information ?? [],
    entities: benchmark?.entities ?? {},
  },
})}

Generated reply:
${reply || "(No generated reply provided)"}

Rule-based analysis already found:
${stringifyContext(analysis ?? {})}`;
  }

  return `${buildCommonInstructions()}

You are evaluating an AI-generated email reply against a benchmark email.

Score each dimension from 0 to 10:
- correctness
- completeness
- tone
- hallucination
- professionalism

Then compute overall as a 0 to 10 score that reflects the overall quality of the reply.

Expected output schema:
{
  "correctness": number,
  "completeness": number,
  "tone": number,
  "hallucination": number,
  "professionalism": number,
  "overall": number,
  "reasoning": "string"
}

Scoring guidance:
- correctness: factual alignment with the email and benchmark
- completeness: whether all important points are addressed
- tone: how well the tone matches the benchmark expectation
- hallucination: how well the reply avoids invented facts
- professionalism: clarity, courtesy, and business appropriateness

Benchmark:
${stringifyContext(benchmark ?? {})}

Email subject:
${subject || "(No subject provided)"}

Email body:
${body || "(No body provided)"}

Generated reply:
${reply || "(No generated reply provided)"}

Deterministic analysis:
${stringifyContext(analysis ?? {})}`;
}
