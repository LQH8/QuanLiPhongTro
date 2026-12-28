import "server-only";
import { createHash } from "node:crypto";
import { logger } from "@/lib/observability/logger";

const RANGE_URL = "https://api.pwnedpasswords.com/range/";
const TIMEOUT_MS = 2000;

/**
 * Is this password in the public lists of leaked passwords (Have I Been Pwned)? Same check as Supabase's "leaked password
 * protection", which needs a paid plan. Only the first 5 of the 40 characters of the password's SHA-1 leave the server
 * (every answer covers hundreds of passwords); never the password, the whole hash or who is asking.
 * The service being slow or down never blocks a sign-up: the answer is then "not known to be leaked".
 */
export async function isLeakedPassword(password: string): Promise<boolean> {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  try {
    const res = await fetch(RANGE_URL + hash.slice(0, 5), {
      headers: { "Add-Padding": "true" }, // same answer size for every prefix
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const rest = hash.slice(5);
    // "SUFFIX:COUNT" per line; padding lines have count 0
    return (await res.text()).split("\n").some((line) => {
      const [suffix, count] = line.trim().split(":");
      return suffix === rest && Number(count) > 0;
    });
  } catch (e) {
    logger.warn("auth.leaked_password_check_unavailable", { reason: e instanceof Error ? e.name : "unknown" });
    return false;
  }
}
