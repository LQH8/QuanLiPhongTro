import { describe, expect, it } from "vitest";
import { aiKeyName, aiProviderOf, isAiConfigured, isSupabaseConfigured, parseServerEnv } from "./env";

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
  it("refuses the fake OCR engine on a production server; reads SITE_URL", () => {
    expect(() => parseServerEnv({ OCR_ENGINE: "fake", NODE_ENV: "production" })).toThrow(/OCR_ENGINE/);
    expect(parseServerEnv({ OCR_ENGINE: "fake", NODE_ENV: "test" }).OCR_ENGINE).toBe("fake");
    expect(parseServerEnv({ OCR_ENGINE: "ai", NODE_ENV: "production" }).OCR_ENGINE).toBe("ai");
    expect(parseServerEnv({ SITE_URL: "https://homi.example" }).SITE_URL).toBe("https://homi.example");
    expect(() => parseServerEnv({ SITE_URL: "homi" })).toThrow(/SITE_URL/);
  });
  it("picks the AI provider: explicit AI_PROVIDER, else Gemini when its key is set, else Claude", () => {
    const none = parseServerEnv({});
    expect(aiProviderOf(none)).toBe("anthropic");
    expect(isAiConfigured(none)).toBe(false);
    const gemini = parseServerEnv({ GEMINI_API_KEY: "g-key" });
    expect(aiProviderOf(gemini)).toBe("gemini");
    expect(isAiConfigured(gemini)).toBe(true);
    expect(aiKeyName(gemini)).toBe("GEMINI_API_KEY");
    // explicit provider without its key = not configured (no silent switch to the other provider)
    const forced = parseServerEnv({ AI_PROVIDER: "anthropic", GEMINI_API_KEY: "g-key" });
    expect(aiProviderOf(forced)).toBe("anthropic");
    expect(isAiConfigured(forced)).toBe(false);
    expect(aiKeyName(forced)).toBe("ANTHROPIC_API_KEY");
    expect(() => parseServerEnv({ AI_PROVIDER: "openai" })).toThrow(/AI_PROVIDER/);
    expect(parseServerEnv({ AI_MODEL_DEFAULT: "gemini-3.8-flash" }).AI_MODEL_DEFAULT).toBe("gemini-3.8-flash");
    expect(() => parseServerEnv({ AI_MODEL_DEFAULT: "gpt-5" })).toThrow(/AI_MODEL_DEFAULT/);
  });
});
