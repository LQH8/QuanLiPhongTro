/**
 * The renter's own data rights (Luật Bảo vệ dữ liệu cá nhân 91/2025, 20261228000300): grant / withdraw the CCCD
 * consent in the portal. Withdrawing erases the stored hash + last 4 digits and tells the landlord.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult } from "@smarthost/types";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";

async function count(c: SupabaseClient, fn: string): Promise<ActionResult<{ count: number }>> {
  const r = await c.rpc(fn);
  if (r.error) {
    return isSchemaMissing(r.error) ? fail("NOT_CONFIGURED", "Cơ sở dữ liệu chưa có bản cập nhật quyền dữ liệu. Liên hệ quản trị.") : fromPostgrestError(r.error);
  }
  return ok({ count: Number(r.data ?? 0) });
}

export const grantMyIdConsent = (c: SupabaseClient) => count(c, "grant_my_id_consent");
export const withdrawMyIdConsent = (c: SupabaseClient) => count(c, "withdraw_my_id_consent");
