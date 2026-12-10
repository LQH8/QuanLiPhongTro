/**
 * Client-side event batcher (web + mobile telemetry). docs/LOGGING_ARCHITECTURE.md §4.
 * - flush when `maxBatch` events are queued or every `flushIntervalMs`
 * - retries with exponential backoff + full jitter, honours Retry-After (429/503)
 * - idempotent: every event has a client-generated event_id, so a retried batch never duplicates rows
 * - backpressure: queue is bounded; when full the OLDEST events are dropped and counted (telemetry is best effort —
 *   security/audit events never go through this buffer, they are written server-side)
 */
export interface BufferedEvent {
  event_id: string;
  type: string;
  ts: string;
  props?: Record<string, unknown>;
}

export type SendResult =
  | { ok: true }
  | { ok: false; retryable: boolean; retryAfterMs?: number };

export interface EventBufferOptions {
  send: (events: BufferedEvent[]) => Promise<SendResult>;
  /** crypto.randomUUID or equivalent */
  newId: () => string;
  now?: () => Date;
  maxBatch?: number;
  flushIntervalMs?: number;
  maxQueue?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  random?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface EventBufferStats {
  queued: number;
  sent: number;
  dropped: number;
  failedBatches: number;
}

export function backoffDelay(attempt: number, baseMs: number, maxMs: number, random: () => number): number {
  const cap = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.floor(random() * cap); // "full jitter"
}

export function createEventBuffer(opts: EventBufferOptions) {
  const maxBatch = opts.maxBatch ?? 20;
  const flushIntervalMs = opts.flushIntervalMs ?? 10_000;
  const maxQueue = opts.maxQueue ?? 500;
  const maxRetries = opts.maxRetries ?? 5;
  const baseDelayMs = opts.baseDelayMs ?? 1_000;
  const maxDelayMs = opts.maxDelayMs ?? 60_000;
  const random = opts.random ?? Math.random;
  const now = opts.now ?? (() => new Date());
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let queue: BufferedEvent[] = [];
  let timer: unknown = null;
  let inFlight = false;
  let attempt = 0;
  let pausedUntil = 0;
  const stats: EventBufferStats = { queued: 0, sent: 0, dropped: 0, failedBatches: 0 };

  function schedule(ms: number) {
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      void flush();
    }, ms);
  }

  function track(type: string, props?: Record<string, unknown>): string {
    const event: BufferedEvent = { event_id: opts.newId(), type, ts: now().toISOString(), ...(props ? { props } : {}) };
    queue.push(event);
    if (queue.length > maxQueue) {
      const overflow = queue.length - maxQueue;
      queue = queue.slice(overflow);
      stats.dropped += overflow;
    }
    stats.queued = queue.length;
    if (queue.length >= maxBatch) void flush();
    else if (timer === null) schedule(flushIntervalMs);
    return event.event_id;
  }

  async function flush(): Promise<void> {
    if (inFlight || queue.length === 0) return;
    if (now().getTime() < pausedUntil) {
      schedule(pausedUntil - now().getTime());
      return;
    }
    inFlight = true;
    const batch = queue.slice(0, maxBatch);
    let result: SendResult;
    try {
      result = await opts.send(batch);
    } catch {
      result = { ok: false, retryable: true };
    }
    inFlight = false;

    if (result.ok) {
      queue = queue.slice(batch.length);
      stats.sent += batch.length;
      attempt = 0;
    } else if (!result.retryable || attempt >= maxRetries) {
      // permanent failure (e.g. 400) or retries exhausted: drop this batch, keep the rest
      queue = queue.slice(batch.length);
      stats.dropped += batch.length;
      stats.failedBatches += 1;
      attempt = 0;
    } else {
      const delay = Math.max(result.retryAfterMs ?? 0, backoffDelay(attempt, baseDelayMs, maxDelayMs, random));
      attempt += 1;
      pausedUntil = now().getTime() + delay;
      stats.queued = queue.length;
      schedule(delay);
      return;
    }
    stats.queued = queue.length;
    if (queue.length >= maxBatch) void flush();
    else if (queue.length > 0) schedule(flushIntervalMs);
  }

  /** Synchronous hand-off for page unload (navigator.sendBeacon); returns the batch it removed. */
  function drain(limit = maxBatch): BufferedEvent[] {
    const batch = queue.slice(0, limit);
    queue = queue.slice(batch.length);
    stats.queued = queue.length;
    return batch;
  }

  return { track, flush, drain, stats: (): EventBufferStats => ({ ...stats }) };
}
