import "server-only";
import { redact } from "@smarthost/shared";

/**
 * Structured JSON logs to stdout/stderr (collected by the platform log drain — docs/PRODUCTION_MONITORING.md).
 * Everything passes through `redact` first: no passwords, tokens, secrets or CCCD numbers in logs.
 */
type Level = "debug" | "info" | "warn" | "error";

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), ...(redact(fields) as Record<string, unknown>) });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, f?: Record<string, unknown>) => log("debug", msg, f),
  info: (msg: string, f?: Record<string, unknown>) => log("info", msg, f),
  warn: (msg: string, f?: Record<string, unknown>) => log("warn", msg, f),
  error: (msg: string, f?: Record<string, unknown>) => log("error", msg, f),
};
