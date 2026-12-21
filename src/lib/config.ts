import "server-only";

const wholeNumber = (name: string, fallback: number, min: number, max: number) => {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return value;
};

const httpsUrl = (name: string) => {
  const raw = process.env[name]?.trim();
  if (!raw) return undefined;
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error(`${name} must be an https address.`);
  return raw.replace(/\/+$/, "");
};

/** Read once per server start; a bad value stops the request that needs it, naming the setting. */
export const config = {
  appName: "ShopAgent",
  appUrl: (process.env.APP_URL?.trim() || "http://localhost:3000").replace(/\/+$/, ""),
  production: process.env.NODE_ENV === "production",
  paystackSecretKey: process.env.PAYSTACK_SECRET_KEY?.trim() || "",
  openai: {
    apiKey: process.env.OPENAI_API_KEY?.trim() || "",
    model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    baseUrl: httpsUrl("OPENAI_BASE_URL") ?? "https://api.openai.com/v1",
  },
  agentDailyLimitPerUser: wholeNumber("AGENT_DAILY_LIMIT_PER_USER", 40, 1, 10_000),
  agentDailyLimitTotal: wholeNumber("AGENT_DAILY_LIMIT_TOTAL", 1_000, 1, 1_000_000),
  /** Model tokens per day: what the agents really cost, per user and for the site. */
  agentDailyTokensPerUser: wholeNumber("AGENT_DAILY_TOKENS_PER_USER", 150_000, 1_000, 100_000_000),
  agentDailyTokensTotal: wholeNumber("AGENT_DAILY_TOKENS_TOTAL", 3_000_000, 1_000, 1_000_000_000),
};

export const paystackTestMode = () => config.paystackSecretKey.startsWith("sk_test_");
export const agentsEnabled = () => config.openai.apiKey !== "";
