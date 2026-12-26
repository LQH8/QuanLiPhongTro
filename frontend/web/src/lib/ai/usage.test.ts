import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { quotaExceededMessage, usageMeterFor } from "./usage";

vi.mock("@/lib/observability/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn() } }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));

const OWNER = "a0000000-0000-4000-8000-00000000000a";
const stats = (inputTokens: number) => ({ rounds: 1, inputTokens, outputTokens: 40, cacheReadTokens: 0, stopReason: "end_turn" });

function fakeClient(result: { data?: unknown; error?: { code?: string; message?: string } | null }) {
  const rpc = vi.fn(async () => ({ data: result.data ?? null, error: result.error ?? null }));
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("usageMeterFor", () => {
  it("reports a used-up quota as not allowed", async () => {
    const { client, rpc } = fakeClient({ data: { used: 20, quota: 20, allowed: false } });
    await expect(usageMeterFor(client, OWNER).check()).resolves.toEqual({ used: 20, quota: 20, allowed: false });
    expect(rpc).toHaveBeenCalledWith("ai_quota_status", { p_owner_id: OWNER });
  });

  it("fails open when the quota functions are not deployed yet", async () => {
    const { client } = fakeClient({ error: { code: "PGRST202", message: "Could not find the function" } });
    await expect(usageMeterFor(client, OWNER).check()).resolves.toBeNull();
  });

  it("records billed questions with their tokens, and skips calls that never reached the model", async () => {
    const { client, rpc } = fakeClient({ data: 3 });
    const meter = usageMeterFor(client, OWNER);
    await meter.record(stats(0), false);
    expect(rpc).not.toHaveBeenCalled();
    await meter.record(stats(1200), true);
    expect(rpc).toHaveBeenCalledWith("record_ai_usage", { p_owner_id: OWNER, p_tokens_in: 1200, p_tokens_out: 40, p_answered: true });
  });

  it("names the plan limit in the refusal", () => {
    expect(quotaExceededMessage({ used: 500, quota: 500, allowed: false })).toContain("500 lượt");
  });
});
