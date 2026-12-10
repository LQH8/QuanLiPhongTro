import type { ActionResult, AppErrorShape, ErrorCode } from "@smarthost/types";

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(code: ErrorCode, message: string, fieldErrors?: Record<string, string[]>): { ok: false; error: AppErrorShape } {
  return { ok: false, error: fieldErrors ? { code, message, fieldErrors } : { code, message } };
}

/** Map a PostgREST / Postgres error to a user-safe AppError. Raw DB messages never reach the UI. */
export function fromPostgrestError(error: { code?: string; message?: string } | null | undefined): { ok: false; error: AppErrorShape } {
  const code = error?.code ?? "";
  const msg = error?.message ?? "";
  // Stable business codes raised by our DB functions (errcode P0001, message = CODE)
  const business: Record<string, [ErrorCode, string]> = {
    INVALID_AMOUNT: ["VALIDATION_ERROR", "Số tiền không hợp lệ."],
    INVOICE_NOT_FOUND: ["NOT_FOUND", "Không tìm thấy hóa đơn."],
    INVOICE_NOT_PAYABLE: ["CONFLICT", "Hóa đơn này không thể ghi nhận thanh toán."],
    INVOICE_HAS_PAYMENTS: ["CONFLICT", "Hóa đơn đã có thanh toán, không thể hủy."],
    ROOM_NOT_AVAILABLE: ["CONFLICT", "Phòng không còn trống cho thời gian này."],
    CONTRACT_NOT_ACTIVE: ["CONFLICT", "Hợp đồng không ở trạng thái hiệu lực."],
    PLAN_LIMIT_REACHED: ["PLAN_LIMIT_REACHED", "Bạn đã đạt giới hạn của gói dịch vụ hiện tại."],
    FORBIDDEN: ["FORBIDDEN", "Bạn không có quyền thực hiện thao tác này."],
    // codes raised by backend/supabase/migrations/*_business_functions.sql and triggers
    INVOICE_NOT_DRAFT: ["CONFLICT", "Chỉ phát hành được hóa đơn đang ở trạng thái nháp."],
    ROOM_STATUS_MANAGED: ["CONFLICT", "Trạng thái 'Đang thuê' được cập nhật tự động theo hợp đồng."],
    ACCOUNT_NOT_FOUND: ["NOT_FOUND", "Không tìm thấy tài khoản đã xác thực email này."],
    INVITATION_NOT_FOUND: ["NOT_FOUND", "Lời mời không tồn tại, đã hết hạn hoặc không dành cho tài khoản này."],
    TENANT_ALREADY_LINKED: ["CONFLICT", "Người thuê này đã có tài khoản cổng thông tin."],
    INVALID_STATE: ["CONFLICT", "Dữ liệu đã thay đổi trạng thái, vui lòng tải lại."],
    INVALID_INPUT: ["VALIDATION_ERROR", "Dữ liệu không hợp lệ."],
  };
  const hit = Object.keys(business).find((k) => msg.includes(k));
  if (hit) {
    const [c, m] = business[hit] as [ErrorCode, string];
    return fail(c, m);
  }
  switch (code) {
    case "23505":
      return fail("CONFLICT", "Dữ liệu đã tồn tại.");
    case "23503":
      return fail("VALIDATION_ERROR", "Dữ liệu liên kết không hợp lệ.");
    case "23514":
    case "22023":
      return fail("VALIDATION_ERROR", "Dữ liệu không hợp lệ.");
    case "23P01":
      return fail("CONFLICT", "Bị trùng thời gian với bản ghi khác.");
    case "42501":
      return fail("FORBIDDEN", "Bạn không có quyền thực hiện thao tác này.");
    case "PGRST116":
      return fail("NOT_FOUND", "Không tìm thấy dữ liệu.");
    default:
      return fail("INTERNAL_ERROR", "Đã có lỗi xảy ra. Vui lòng thử lại.");
  }
}

export class NotImplementedError extends Error {
  constructor(what: string) {
    super(`${what} chưa được triển khai`);
    this.name = "NotImplementedError";
  }
}
