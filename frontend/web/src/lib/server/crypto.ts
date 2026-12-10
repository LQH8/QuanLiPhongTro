import "server-only";
import { createHmac } from "node:crypto";
import { serverEnv } from "@/lib/env";

/** HMAC-SHA256 of a CCCD number. The raw number is discarded after hashing and never stored. */
export async function hashIdNumber(raw: string): Promise<string> {
  const key = serverEnv().ID_NUMBER_HMAC_KEY;
  if (!key) throw new Error("ID_NUMBER_HMAC_KEY chưa được cấu hình");
  return createHmac("sha256", key).update(raw.trim()).digest("hex");
}
