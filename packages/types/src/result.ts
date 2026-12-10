/** Uniform result for server actions and mutations (web + mobile). */
export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RATE_LIMITED",
  "PAYMENT_ERROR",
  "PLAN_LIMIT_REACHED",
  "DEMO_READ_ONLY",
  "NOT_CONFIGURED",
  "EXTERNAL_SERVICE_ERROR",
  "INTERNAL_ERROR",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface AppErrorShape {
  code: ErrorCode;
  /** Vietnamese, safe to show to end users. Never contains secrets or SQL. */
  message: string;
  fieldErrors?: Record<string, string[]>;
}

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: AppErrorShape };
