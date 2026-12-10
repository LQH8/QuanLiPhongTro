import { describe, expect, it, vi } from "vitest";
import { backoffDelay, createEventBuffer, redact, redactString, REDACTED, type BufferedEvent, type SendResult } from "./index";

describe("redact", () => {
  it("removes secrets by key and by pattern", () => {
    const out = redact({
      email: "nguyen.van.a@example.com",
      password: "hunter2",
      nested: { access_token: "x", note: "Bearer abcdefghijklmnop", cccd: "001099012345" },
      text: "token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk and 001099012345",
      key: "sb_secret_abcdefghijklmnop",
    }) as Record<string, any>;
    expect(out.password).toBe(REDACTED);
    expect(out.nested.access_token).toBe(REDACTED);
    expect(out.nested.cccd).toBe(REDACTED);
    expect(out.nested.note).toBe(`Bearer ${REDACTED}`);
    expect(out.email).toBe("n***@example.com");
    expect(out.text).not.toMatch(/eyJ|001099012345/);
    expect(out.key).toBe(REDACTED);
  });
  it("prevents log injection via newlines", () => {
    expect(redactString("ok\n{\"level\":\"error\",\"forged\":true}")).not.toContain("\n");
  });
  it("bounds depth", () => {
    let deep: any = {};
    const root = deep;
    for (let i = 0; i < 20; i++) deep = deep.child = {};
    expect(JSON.stringify(redact(root))).toContain("[TRUNCATED]");
  });
});

describe("event buffer", () => {
  function setup(results: SendResult[], extra: Partial<Parameters<typeof createEventBuffer>[0]> = {}) {
    let n = 0;
    let clock = 0;
    const timers: Array<{ at: number; fn: () => void }> = [];
    const sent: string[][] = [];
    const buf = createEventBuffer({
      newId: () => `id-${++n}`,
      now: () => new Date(clock),
      random: () => 1,
      setTimer: (fn, ms) => { const t = { at: clock + ms, fn }; timers.push(t); return t; },
      clearTimer: (h) => { const i = timers.indexOf(h as any); if (i >= 0) timers.splice(i, 1); },
      send: vi.fn(async (events: BufferedEvent[]): Promise<SendResult> => { sent.push(events.map((e) => e.event_id)); return results.shift() ?? { ok: true }; }),
      ...extra,
    });
    const advance = async (ms: number) => {
      clock += ms;
      for (const t of [...timers].filter((t) => t.at <= clock)) { timers.splice(timers.indexOf(t), 1); t.fn(); }
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    };
    return { buf, sent, advance };
  }

  it("flushes when the batch is full", async () => {
    const { buf, sent } = setup([], { maxBatch: 3 });
    buf.track("a"); buf.track("b"); buf.track("c");
    await Promise.resolve(); await Promise.resolve();
    expect(sent).toEqual([["id-1", "id-2", "id-3"]]);
  });
  it("flushes on the interval", async () => {
    const { buf, sent, advance } = setup([], { maxBatch: 10, flushIntervalMs: 5000 });
    buf.track("a");
    await advance(4999); expect(sent).toHaveLength(0);
    await advance(1); expect(sent).toEqual([["id-1"]]);
  });
  it("retries the SAME event ids with backoff and Retry-After", async () => {
    const { buf, sent, advance } = setup([{ ok: false, retryable: true, retryAfterMs: 3000 }, { ok: true }], { maxBatch: 2 });
    buf.track("a"); buf.track("b");
    await Promise.resolve(); await Promise.resolve();
    expect(sent).toHaveLength(1);
    await advance(2000); expect(sent).toHaveLength(1);
    await advance(1000); expect(sent[1]).toEqual(sent[0]);
    expect(buf.stats().sent).toBe(2);
  });
  it("drops a batch on a permanent error and keeps going", async () => {
    const { buf } = setup([{ ok: false, retryable: false }], { maxBatch: 1 });
    buf.track("bad");
    await Promise.resolve(); await Promise.resolve();
    expect(buf.stats()).toMatchObject({ dropped: 1, failedBatches: 1, queued: 0 });
  });
  it("applies backpressure: bounded queue drops oldest", () => {
    const { buf } = setup([], { maxBatch: 1000, maxQueue: 3 });
    for (let i = 0; i < 5; i++) buf.track("x");
    expect(buf.stats()).toMatchObject({ queued: 3, dropped: 2 });
    expect(buf.drain().map((e) => e.event_id)).toEqual(["id-3", "id-4", "id-5"]);
  });
  it("full-jitter backoff is capped", () => {
    expect(backoffDelay(10, 1000, 60_000, () => 0.999)).toBeLessThan(60_000);
    expect(backoffDelay(0, 1000, 60_000, () => 0.5)).toBe(500);
  });
});
