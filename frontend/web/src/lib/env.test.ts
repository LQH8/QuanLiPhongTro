import { describe, expect, it } from "vitest";
import { isSupabaseConfigured, parseServerEnv } from "./env";

describe("parseServerEnv", () => {
  it("defaults to supabase mode and boots without secrets", () => {
    const env = parseServerEnv({});
    expect(env.DATA_MODE).toBe("supabase");
    expect(isSupabaseConfigured(env)).toBe(false);
  });
  it("treats empty strings as unset", () => {
    const env = parseServerEnv({ DATA_MODE: "demo", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SECRET_KEY: "  " });
    expect(env.DATA_MODE).toBe("demo");
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
  });
  it("rejects malformed values without echoing them", () => {
    expect(() => parseServerEnv({ NEXT_PUBLIC_SUPABASE_URL: "not-a-url" })).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() => parseServerEnv({ DATA_MODE: "prod" })).toThrow(/DATA_MODE/);
  });
  it("requires a long HMAC key", () => {
    expect(() => parseServerEnv({ ID_NUMBER_HMAC_KEY: "short" })).toThrow(/ID_NUMBER_HMAC_KEY/);
  });
  it("refuses demo mode on a production server unless explicitly allowed (SEC-011)", () => {
    expect(() => parseServerEnv({ DATA_MODE: "demo", NODE_ENV: "production" })).toThrow(/ALLOW_DEMO_IN_PRODUCTION/);
    expect(parseServerEnv({ DATA_MODE: "demo", NODE_ENV: "production", ALLOW_DEMO_IN_PRODUCTION: "1" }).DATA_MODE).toBe("demo");
    expect(parseServerEnv({ DATA_MODE: "demo", NODE_ENV: "development" }).DATA_MODE).toBe("demo");
    expect(parseServerEnv({ DATA_MODE: "supabase", NODE_ENV: "production" }).DATA_MODE).toBe("supabase");
  });
});
