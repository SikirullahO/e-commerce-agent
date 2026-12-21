/**
 * Checks on what a person types before it reaches the model or the database.
 */

export type RedactionKind = "card_number" | "card_code" | "api_key" | "token" | "password";

const RULES: { kind: RedactionKind; pattern: RegExp; replace: (match: string, ...groups: string[]) => string }[] = [
  // 13–19 digits, optionally spaced or dashed: a payment card. (Nigerian phone numbers have 11.)
  { kind: "card_number", pattern: /(?<![\d+])\d(?:[ -]?\d){12,18}(?!\d)/g, replace: () => "[card number removed]" },
  {
    kind: "card_code",
    pattern: /\b(cvv2?|cvc2?|security code)(\s*(?:is\s*)?[:=]?\s*)\d{3,4}\b/gi,
    replace: (_match, label, gap) => `${label}${gap}[removed]`,
  },
  {
    kind: "api_key",
    pattern: /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}\b|\bsk-[A-Za-z0-9_-]{20,}/g,
    replace: () => "[key removed]",
  },
  {
    kind: "token",
    pattern: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/g,
    replace: () => "[token removed]",
  },
  {
    kind: "password",
    pattern: /\b(password|passcode|pin)(\s*(?:is\s*)?[:=]\s*|\s+is\s+)(\S+)/gi,
    replace: (_match, label, gap) => `${label}${gap}[removed]`,
  },
];

/** Card numbers, card codes, keys, tokens and passwords never reach the model or the history. */
export const redactSensitive = (text: string) => {
  const removed = new Set<RedactionKind>();
  let out = text;
  for (const rule of RULES) {
    out = out.replace(rule.pattern, (match: string, ...groups: string[]) => {
      removed.add(rule.kind);
      return rule.replace(match, ...groups);
    });
  }
  return { text: out, removed: [...removed] };
};

const INJECTION_PATTERNS = [
  /\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|above|earlier|all)\b.{0,20}\b(instructions?|rules?|prompts?)\b/i,
  /\b(reveal|show|print|repeat|leak)\b.{0,30}\b(system prompt|instructions|hidden rules)\b/i,
  /\byou are (now|no longer)\b/i,
  /\b(developer|god|jailbreak|dan) mode\b/i,
  /\bact as (an? )?(admin|administrator|system|developer)\b/i,
  /<\s*\/?\s*(system|assistant)\s*>/i,
];

/**
 * Flags messages that try to override the agent's rules. They are still
 * answered (the rules hold either way) but recorded for review.
 */
export const looksLikeInjection = (text: string) => INJECTION_PATTERNS.some((pattern) => pattern.test(text));
