function normalizeText(value) {
  return String(value ?? "").trim();
}

/**
 * Builds the LLM prompt used to generate an email reply suggestion.
 *
 * Only the raw email (subject + body) is given to the model — no
 * ground-truth hints (key_points, must_include, etc.) are leaked in,
 * so the generator's output can be fairly scored against the benchmark.
 *
 * @param {Object} params
 * @param {string} params.email_subject
 * @param {string} params.email_body
 * @param {string} [params.senderName]   - optional, if known from the thread
 * @param {string} [params.replierName]  - optional, name to sign off as
 * @param {number} [params.maxWords=120] - soft cap, mirrors benchmark reply length (20–120 words)
 * @returns {string} the prompt to send to the model
 */
export function buildReplyPrompt({
  email_subject,
  email_body,
  senderName,
  replierName,
  maxWords = 120,
}) {
  const subject = normalizeText(email_subject);
  const body = normalizeText(email_body);
  const sender = normalizeText(senderName);
  const replier = normalizeText(replierName);

  return `You are a helpful, professional email assistant. Your job is to draft a reply that a busy human could send as-is, with little to no editing.

Read the email carefully and write ONE reply that fully addresses it.

Grounding rules (most important — follow strictly):
- Use ONLY facts, names, dates, amounts, and details that appear in the email below. Never invent or assume information that isn't there.
- If the email references something you cannot verify from the text (e.g. "as discussed" without details, or a missing attachment it claims to include), do not fabricate what it contains — acknowledge it plainly instead.
- Do not invent a specific date, time, price, or promise unless it is explicitly stated in the email.
- If the sender's name is unknown, do not guess or make one up — omit a personal greeting or use a neutral one (e.g. "Hi,").
- If the email genuinely lacks information needed to respond properly (missing details, unclear request), your reply should ask a specific, targeted clarification question rather than guessing.

Response behavior rules:
- Answer every question the email asks and address every action item it raises. Nothing should be left unaddressed.
- Match the tone to the email: professional and warm by default; more measured and acknowledging if it's a complaint, escalation, or urgent issue; upbeat if it's positive news, an invite, or good feedback.
- Be concise and natural — aim for roughly ${maxWords <= 60 ? "a short paragraph" : `under ${maxWords} words`}, no filler, no repeating the email back to the sender.
- Do not mention that you are an AI, a language model, or an assistant.
- Do not add information, offers, or context unrelated to what the email raised.
- Write in plain prose. Only use bullet points or numbered lists if the email itself is a list of items/questions that clearly calls for a structured response.
- End with a normal, brief sign-off appropriate to the tone (no placeholder brackets like "[Your Name]" unless a name is given below).

${sender ? `Sender's name (use naturally if appropriate): ${sender}\n` : ""}${replier ? `Sign the reply as: ${replier}\n` : ""}
Email subject:
${subject || "(No subject provided)"}

Email body:
${body || "(No body provided)"}

Return only the reply text — no subject line, no explanation, no markdown formatting, no quotation marks around it.`;
}