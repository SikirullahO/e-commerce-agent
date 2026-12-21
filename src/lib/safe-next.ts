const BASE = "http://shopagent.invalid";

/**
 * Where to go after signing in: only a path on this site, so a crafted link
 * cannot send people elsewhere. Browsers drop tabs and newlines inside
 * addresses and read a backslash as "/", so any of those (or "//") is refused.
 */
export const safeNext = (value: unknown) => {
  const next = typeof value === "string" ? value : "";
  const unsafe = [...next].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 || char === "\\");
  if (!next.startsWith("/") || next.startsWith("//") || unsafe) return "/";
  const parsed = new URL(next, BASE);
  return parsed.origin === BASE ? `${parsed.pathname}${parsed.search}` : "/";
};
