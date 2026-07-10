function toNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeModel(value) {
  const model = String(value ?? "").trim();

  if (!model || model === "claude-sonnet-4" || model === "claude-sonnet-4-20250514") {
    return "claude-sonnet-4-6";
  }

  return model;
}

export const env = {
  PORT: toNumber(process.env.PORT, 3000),
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY ?? "",
  ANTHROPIC_MODEL: normalizeModel(process.env.ANTHROPIC_MODEL),
};

export function assertRequiredEnv() {
  const missing = [];

  if (!env.ANTHROPIC_API_KEY) {
    missing.push("ANTHROPIC_API_KEY");
  }

  if (missing.length > 0) {
    const error = new Error(
      `Missing required environment variable(s): ${missing.join(", ")}`
    );
    error.statusCode = 500;
    throw error;
  }
}
