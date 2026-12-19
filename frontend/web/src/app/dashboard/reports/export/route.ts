import { type NextRequest } from "next/server";
import { can, formatDateTime } from "@smarthost/shared";
import { getSessionUser } from "@/lib/auth/session";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { errorResponse } from "@/lib/server/http";
import { reportCsvRows, reportFileName, toCsv } from "@/lib/reports";
import { loadOwnerReport } from "@/lib/reports-server";

/**
 * GET /dashboard/reports/export?from=YYYY-MM&to=YYYY-MM[&property=<uuid>] → CSV (UTF-8 with BOM, opens in Excel).
 * Generated server-side for the signed-in owner only: report.view capability, ownerId from the session, reads through the
 * owner-scoped data source (RLS). Never cached (owner data). Monthly revenue + per-room debt table.
 */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return errorResponse(401, "UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn.");
  if (!user.ownerId || !can(user.roles, "report.view")) return errorResponse(403, "FORBIDDEN", "Bạn không có quyền xuất báo cáo.");

  const q = request.nextUrl.searchParams;
  const ds = await getDataSource();
  const loaded = await loadOwnerReport(ds, user.ownerId, { from: q.get("from") ?? undefined, to: q.get("to") ?? undefined, property: q.get("property") ?? undefined });
  if (!loaded.ok) return errorResponse(loaded.code === "NOT_FOUND" ? 404 : 400, loaded.code, loaded.message);

  const csv = toCsv(reportCsvRows(loaded.report, { generatedAt: formatDateTime(new Date()), demo: isDemoMode() }));
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${reportFileName(loaded.report)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
