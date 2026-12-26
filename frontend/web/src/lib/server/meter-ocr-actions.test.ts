import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

/** Meter OCR action: who may use it, path scoping, quota, and that it only SUGGESTS (never writes a reading). */
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const ROOM = "33333333-3333-4333-8333-333333333333";
const FILE = "44444444-4444-4444-8444-444444444444";
const PERIOD = "2026-12-01";
const path = (owner = OWNER_ID, room = ROOM) => `${owner}/meter/${room}/${PERIOD}/${FILE}.jpg`;

const state: { user: SessionUser | null; demo: boolean; room: unknown; roomError?: boolean; quota: { allowed: boolean; used: number; quota: number | null } | null } = {
  user: null,
  demo: false,
  room: { id: ROOM },
  quota: { allowed: true, used: 1, quota: 20 },
};
const download = vi.fn(async () => ({ data: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }), error: null }));
const from = vi.fn(() => ({ download }));
const record = vi.fn(async () => undefined);
const readMeter = vi.fn(async () => ({ reply: { value: 1250, confidence: 0.94, unreadable: false, notes: null }, error: null, inputTokens: 900, outputTokens: 40, provider: "gemini" }));
const fakeClient = { storage: { from } };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => fakeClient }));
vi.mock("@/lib/data", () => ({ getDataSource: async () => ({ getRoom: async () => { if (state.roomError) throw new Error("db down"); return state.room; } }) }));
vi.mock("@/lib/observability/rate-limit", () => ({ RATE_LIMITS: { aiPerUser: {} }, rateLimitAll: async () => ({ allowed: true, retryAfterSeconds: 0 }) }));
vi.mock("@/lib/ai/usage", () => ({
  usageMeterFor: () => ({ check: async () => state.quota, record }),
  quotaExceededMessage: () => "Hết lượt AI",
}));
vi.mock("@/lib/observability/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock("@/lib/ocr/engine", () => ({ ocrAvailable: () => true, readMeter }));

const { recognizeMeterAction } = await import("./meter-ocr-actions");

const owner: SessionUser = { id: OWNER_ID, email: null, fullName: "Chủ", roles: ["OWNER"], ownerId: OWNER_ID };
const staff: SessionUser = { id: "55555555-5555-4555-8555-555555555555", email: null, fullName: "NV", roles: ["STAFF"], ownerId: OWNER_ID };
const input = (over: Record<string, unknown> = {}) => ({ roomId: ROOM, utilityType: "electricity", period: PERIOD, photoPath: path(), previousValue: 1200, ...over });

beforeEach(() => {
  state.user = owner;
  state.demo = false;
  state.room = { id: ROOM };
  state.roomError = false;
  state.quota = { allowed: true, used: 1, quota: 20 };
  for (const f of [download, from, record, readMeter]) f.mockClear();
});

describe("recognizeMeterAction", () => {
  it("owner gets a suggestion; the call is metered; nothing is written", async () => {
    const r = await recognizeMeterAction(input());
    expect(r).toEqual({ ok: true, data: { value: 1250, confidence: 0.94, needsReview: false, reason: null } });
    expect(from).toHaveBeenCalledWith("meter-photos");
    expect(download).toHaveBeenCalledWith(path());
    expect(readMeter).toHaveBeenCalledWith({ base64: "AQID", mime: "image/jpeg" }, { utilityType: "electricity", previousValue: 1200 });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 900, outputTokens: 40 }), true);
  });

  it("STAFF (no ai.use) and signed-out users are refused before any download", async () => {
    state.user = staff;
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    state.user = null;
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    expect(download).not.toHaveBeenCalled();
  });

  it("only a photo of this owner, room and period is read", async () => {
    for (const p of [path(OTHER), path(OWNER_ID, OTHER), `${OWNER_ID}/meter/${ROOM}/2026-11-01/${FILE}.jpg`, "../x.jpg"]) {
      expect(await recognizeMeterAction(input({ photoPath: p }))).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    }
    expect(download).not.toHaveBeenCalled();
  });

  it("a room the caller cannot see is NOT_FOUND", async () => {
    state.room = null;
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(readMeter).not.toHaveBeenCalled();
  });

  it("an exhausted plan quota stops before the provider is called", async () => {
    state.quota = { allowed: false, used: 20, quota: 20 };
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: false, error: { code: "PLAN_LIMIT_REACHED" } });
    expect(readMeter).not.toHaveBeenCalled();
  });

  it("demo mode never calls the provider", async () => {
    state.demo = true;
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: false, error: { code: "DEMO_READ_ONLY" } });
    expect(readMeter).not.toHaveBeenCalled();
  });

  it("provider trouble is an honest error, and an unreadable photo is a no-value suggestion", async () => {
    readMeter.mockResolvedValueOnce({ reply: null, error: "rate_limited", inputTokens: 0, outputTokens: 0, provider: "gemini" } as never);
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
    readMeter.mockResolvedValueOnce({ reply: { value: null, confidence: 0.1, unreadable: true, notes: "mờ" }, error: null, inputTokens: 800, outputTokens: 20, provider: "gemini" } as never);
    expect(await recognizeMeterAction(input())).toMatchObject({ ok: true, data: { value: null, needsReview: true } });
  });

  it("an unexpected failure (database, provider SDK) comes back as an error result, never a thrown action", async () => {
    state.roomError = true;
    const r = await recognizeMeterAction(input());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("INTERNAL_ERROR");
    expect(readMeter).not.toHaveBeenCalled();
    state.roomError = false;
    readMeter.mockRejectedValueOnce(new Error("socket hang up"));
    const r2 = await recognizeMeterAction(input());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.error.code).toBe("INTERNAL_ERROR");
  });
});
