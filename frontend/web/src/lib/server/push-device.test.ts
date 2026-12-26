import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
}));
import { forgetPushDevice, rememberPushDevice } from "./push-device";

const eq = vi.fn(async () => ({ error: null }));
const from = vi.fn(() => ({ delete: () => ({ eq }) }));
const supabase = { from } as unknown as SupabaseClient;
beforeEach(() => {
  jar.clear();
  vi.clearAllMocks();
});

it("signing out removes only the device of this browser", async () => {
  await rememberPushDevice("d1");
  await forgetPushDevice(supabase);
  expect(from).toHaveBeenCalledWith("push_subscriptions");
  expect(eq).toHaveBeenCalledWith("id", "d1");
  expect(jar.size).toBe(0);
});

it("does nothing in a browser that never turned notifications on", async () => {
  await forgetPushDevice(supabase);
  expect(from).not.toHaveBeenCalled();
});
