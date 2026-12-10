import { z } from "zod";

/** POST /api/telemetry body. Limits are enforced again by the DB function. */
export const TELEMETRY_LIMITS = { maxEvents: 50, maxBodyBytes: 32 * 1024, maxPropsBytes: 2048 } as const;

export const telemetryEventSchema = z.object({
  event_id: z.string().uuid(),
  type: z.string().regex(/^[a-z0-9_.]{1,64}$/, "type: ^[a-z0-9_.]{1,64}$"),
  ts: z.string().datetime({ offset: true }),
  props: z
    .record(z.string().max(64), z.unknown())
    .optional()
    .refine((p) => !p || JSON.stringify(p).length <= TELEMETRY_LIMITS.maxPropsBytes, "props quá lớn"),
});

export const telemetryBatchSchema = z.object({
  events: z.array(telemetryEventSchema).min(1).max(TELEMETRY_LIMITS.maxEvents),
});
export type TelemetryBatch = z.infer<typeof telemetryBatchSchema>;
