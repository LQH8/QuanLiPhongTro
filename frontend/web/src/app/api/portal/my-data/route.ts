import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { errorResponse } from "@/lib/server/http";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  MY_CONSENT_COLUMNS,
  MY_CONTRACT_COLUMNS,
  MY_INVOICE_COLUMNS,
  MY_PAYMENT_COLUMNS,
  MY_TENANT_COLUMNS,
  shapeMyDataExport,
} from "@/lib/my-data-export";

/**
 * GET /api/portal/my-data — the signed-in renter downloads their own data as JSON (Luật 91/2025, quyền truy cập).
 * Session client only: RLS limits every query to the caller's own rows. No CCCD hash. Not cached.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return errorResponse(401, "UNAUTHENTICATED", "Bạn cần đăng nhập để tải dữ liệu.");
  if (!user.roles.includes("TENANT")) return errorResponse(403, "FORBIDDEN", "Chỉ người thuê mới tải được dữ liệu của mình ở đây.");
  if (isDemoMode()) return errorResponse(403, "DEMO_READ_ONLY", "Bản demo không có dữ liệu cá nhân thật để tải.");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return errorResponse(503, "NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");

  const tenants = await supabase.from("tenants").select(MY_TENANT_COLUMNS).eq("user_id", user.id);
  if (tenants.error) return errorResponse(500, "INTERNAL_ERROR", "Không đọc được dữ liệu. Thử lại sau.");
  const tenantIds = (tenants.data ?? []).map((t) => (t as { id: string }).id);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const links = await supabase.from("contract_tenants").select("contract_id").in("tenant_id", tenantIds.length ? tenantIds : none);
  const contractIds = [...new Set((links.data ?? []).map((l) => (l as { contract_id: string }).contract_id))];
  const [contracts, invoices, consents] = await Promise.all([
    supabase.from("rental_contracts").select(MY_CONTRACT_COLUMNS).in("id", contractIds.length ? contractIds : none),
    supabase.from("invoices").select(MY_INVOICE_COLUMNS).in("contract_id", contractIds.length ? contractIds : none).order("period"),
    supabase.from("consent_records").select(MY_CONSENT_COLUMNS).in("tenant_id", tenantIds.length ? tenantIds : none),
  ]);
  const invoiceIds = (invoices.data ?? []).map((i) => (i as { id: string }).id);
  const payments = await supabase.from("payments").select(MY_PAYMENT_COLUMNS).in("invoice_id", invoiceIds.length ? invoiceIds : none);

  const body = shapeMyDataExport({
    exportedAt: new Date().toISOString(),
    tenants: (tenants.data ?? []) as Record<string, unknown>[],
    contracts: (contracts.data ?? []) as Record<string, unknown>[],
    invoices: (invoices.data ?? []) as Record<string, unknown>[],
    payments: (payments.data ?? []) as Record<string, unknown>[],
    // consent_records exists only after 20261228000300; an older database yields none instead of failing the export
    consents: (consents.error ? [] : (consents.data ?? [])) as Record<string, unknown>[],
  });
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="homi-du-lieu-cua-toi-${body.exported_at.slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
