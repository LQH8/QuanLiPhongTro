import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@smarthost/types";

const facts = { date: "26/12/2026", overdue: { count: 0, total: "0 ₫", rooms: [] }, toRead: 4, oddMeters: 0, expiring: { count: 0, rooms: [] }, newRepairs: 0, vacant: { count: 0, rooms: [] }, residence: 0 };
const state: { user: SessionUser | null; demo: boolean; configured: boolean; quotaOk: boolean; limited: boolean } = { user: null, demo: false, configured: true, quotaOk: true, limited: false };
const record = vi.fn(async () => undefined);
const writeBrief = vi.fn(async () => ({ text: "Còn 4 phòng chưa ghi điện nước." as string | null, error: null as string | null, inputTokens: 300, outputTokens: 30 }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => state.user }));
vi.mock("@/lib/env", () => ({ isDemoMode: () => state.demo, isAiConfigured: () => state.configured }));
vi.mock("@/lib/data", () => ({ getDataSource: async () => ({}) }));
vi.mock("@/lib/ai/brief-facts", () => ({ loadBriefFacts: async () => facts }));
vi.mock("@/lib/ai/brief-engine", () => ({ writeBrief }));
vi.mock("@/lib/ai/usage", () => ({ ownerUsageMeter: async () => ({ check: async () => ({ allowed: state.quotaOk, used: 1, quota: 1 }), record }) }));
vi.mock("@/lib/observability/rate-limit", () => ({ RATE_LIMITS: { aiPerUser: {} }, rateLimitAll: async () => ({ allowed: !state.limited, retryAfterSeconds: 0 }) }));
vi.mock("@/lib/observability/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));

const { morningBriefAction } = await import("./brief-actions");
const owner: SessionUser = { id: "o", email: null, fullName: "Chủ", roles: ["OWNER"], ownerId: "o" };
const TEMPLATE = ["Còn 4 phòng chưa ghi điện nước tháng này."];

beforeEach(() => {
  Object.assign(state, { user: owner, demo: false, configured: true, quotaOk: true, limited: false });
  record.mockClear();
  writeBrief.mockClear();
});

describe("morningBriefAction", () => {
  it("returns the AI text and meters it", async () => {
    expect(await morningBriefAction()).toEqual({ ok: true, data: { date: "26/12/2026", lines: ["Còn 4 phòng chưa ghi điện nước."], source: "ai" } });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 300 }), true);
  });
  it("an invented number falls back to the template, and is not counted as answered", async () => {
    writeBrief.mockResolvedValueOnce({ text: "Còn 7 phòng.", error: null, inputTokens: 300, outputTokens: 9 });
    expect(await morningBriefAction()).toMatchObject({ ok: true, data: { lines: TEMPLATE, source: "auto" } });
    expect(record).toHaveBeenCalledWith(expect.anything(), false);
  });
  it.each([
    ["demo", { demo: true }],
    ["AI not configured", { configured: false }],
    ["quota used up", { quotaOk: false }],
    ["rate limited", { limited: true }],
    ["STAFF without ai.use", { user: { ...owner, id: "s", roles: ["STAFF"] as SessionUser["roles"] } }],
  ])("%s: template, provider never called", async (_n, over) => {
    Object.assign(state, over);
    expect(await morningBriefAction()).toMatchObject({ ok: true, data: { lines: TEMPLATE, source: "auto" } });
    expect(writeBrief).not.toHaveBeenCalled();
  });
  it("signed out and renters are refused", async () => {
    state.user = null;
    expect(await morningBriefAction()).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    state.user = { ...owner, roles: ["TENANT"], ownerId: null };
    expect(await morningBriefAction()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
});
