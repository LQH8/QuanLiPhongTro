/**
 * Redaction for logs and telemetry (docs/LOGGING_ARCHITECTURE.md §6).
 * Never log passwords, tokens, secrets or identity documents. Applied to every structured log
 * and every telemetry `props` object before it leaves the process.
 */
const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|api[-_]?key|session|otp|pin\b|cccd|id[-_]?number|identity|card[-_]?number|cvv/i;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const SUPABASE_KEY = /\bsb_(secret|publishable)_[A-Za-z0-9_-]{8,}\b/g;
const BEARER = /\b(Bearer|Apikey)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
/** 12-digit runs (CCCD numbers) */
const CCCD = /\b\d{12}\b/g;
const EMAIL = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;

export const REDACTED = "[REDACTED]";

export function redactString(value: string, maxLength = 1000): string {
  return value
    .replace(JWT, REDACTED)
    .replace(SUPABASE_KEY, REDACTED)
    .replace(BEARER, (_m, scheme: string) => `${scheme} ${REDACTED}`)
    .replace(CCCD, REDACTED)
    .replace(EMAIL, (_m, first: string, domain: string) => `${first}***@${domain}`)
    .replace(/[\r\n]+/g, " ") // log injection: no forged log lines
    .slice(0, maxLength);
}

/** Deep-redact any JSON-like value. Depth/size bounded so hostile input cannot blow up the logger. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Error) return { name: value.name, message: redactString(value.message) };
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
      out[k] = SENSITIVE_KEY.test(k) ? REDACTED : redact(v, depth + 1);
    }
    return out;
  }
  return String(value);
}
