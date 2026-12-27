import type { ActionResult, AppErrorShape, ErrorCode } from "@smarthost/types";

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(code: ErrorCode, message: string, fieldErrors?: Record<string, string[]>): { ok: false; error: AppErrorShape } {
  return { ok: false, error: fieldErrors ? { code, message, fieldErrors } : { code, message } };
}

/**
 * The table / function does not exist yet (a migration not applied on this database): PostgREST schema-cache misses
 * (PGRST202 function, PGRST204 column, PGRST205 table) or Postgres undefined_table / _column / _function.
 */
export function isSchemaMissing(error: { code?: string } | null | undefined): boolean {
  return ["PGRST202", "PGRST204", "PGRST205", "42P01", "42703", "42883"].includes(error?.code ?? "");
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
    INVITATION_STAFF_ACCOUNT: ["FORBIDDEN", "Tài khoản chủ nhà hoặc nhân viên không nhận được lời mời của người thuê. Hãy dùng email riêng của người thuê."],
    EMPLOYEE_NOT_ASSIGNABLE: ["VALIDATION_ERROR", "Người này đang bị khóa hoặc không phụ trách khu của phòng này. Chọn người khác hoặc giao khu cho họ trước."],
    INVITATION_OWNER_ACCOUNT: ["FORBIDDEN", "Tài khoản này đang quản lý khu trọ của riêng bạn nên không nhận được việc nhân viên. Nhờ chủ nhà đổi lời mời sang một email khác của bạn."],
    INVALID_STATE: ["CONFLICT", "Dữ liệu đã thay đổi trạng thái, vui lòng tải lại."],
    INVALID_INPUT: ["VALIDATION_ERROR", "Dữ liệu không hợp lệ."],
    // owner operations (20261216000100 … 0400)
    EVENT_ALREADY_MATCHED: ["CONFLICT", "Giao dịch này đã được ghép vào một hóa đơn."],
    EVENT_NOT_MATCHABLE: ["VALIDATION_ERROR", "Chỉ ghép được tiền chuyển vào có số tiền lớn hơn 0."],
    RENEWAL_END_DATE_INVALID: ["VALIDATION_ERROR", "Ngày kết thúc mới phải sau ngày kết thúc hiện tại."],
    INVALID_TIERS: ["VALIDATION_ERROR", "Bậc giá chưa hợp lệ: các bậc phải nối tiếp nhau từ 0, bậc cuối không giới hạn."],
    // bulk rooms + handover equipment (20261224000100)
    ROOM_CODE_TAKEN: ["CONFLICT", "Mã phòng đã tồn tại trong tòa nhà này hoặc bị trùng trong danh sách."],
    ASSET_FIELD_FORBIDDEN: ["FORBIDDEN", "Bạn chỉ được cập nhật tình trạng và ghi chú của thiết bị."],
    READING_BILLED: ["CONFLICT", "Chỉ số này đã được lập hóa đơn. Hủy hóa đơn trước khi sửa chỉ số."],
    // room lifecycle (20261225000100)
    ROOM_HAS_HISTORY: ["CONFLICT", "Phòng đã có hợp đồng, hóa đơn, chỉ số hoặc sửa chữa nên không xóa được. Hãy chuyển sang \"Ngừng sử dụng\"."],
    ROOM_IN_USE: ["CONFLICT", "Phòng đang có người thuê, đã cọc hoặc còn hợp đồng. Hãy kết thúc hợp đồng trước."],
    ROOM_ARCHIVED: ["CONFLICT", "Phòng đã ngừng sử dụng. Mở lại phòng trước khi tạo hợp đồng hoặc ghi chỉ số."],
    ROOM_ARCHIVE_MANAGED: ["FORBIDDEN", "Dùng nút Ngừng sử dụng / Mở lại phòng để đổi trạng thái này."],
    // move-out settlement + co-tenants (20261226000100)
    READING_BELOW_PREVIOUS: ["VALIDATION_ERROR", "Chỉ số khi trả phòng nhỏ hơn số đã chốt trước đó hoặc số lúc nhận phòng. Kiểm tra lại đồng hồ."],
    TENANT_HAS_ACTIVE_CONTRACT: ["CONFLICT", "Người này đang ở trong một hợp đồng khác còn hiệu lực."],
    TENANT_ALREADY_ON_CONTRACT: ["CONFLICT", "Người này đã có trong hợp đồng."],
    TENANT_NOT_ON_CONTRACT: ["NOT_FOUND", "Người này không còn ở trong hợp đồng."],
    PRIMARY_TENANT_LOCKED: ["CONFLICT", "Người đứng tên hợp đồng chuyển đi thì hãy chấm dứt hợp đồng (quyết toán trả phòng)."],
    // handover reports + deposit settlement (20261227000100)
    HANDOVER_LOCKED: ["CONFLICT", "Biên bản đã ký nên không sửa được nữa."],
    DOCUMENT_ALREADY_SIGNED: ["CONFLICT", "Hợp đồng đã được hai bên ký. Thay đổi nội dung bằng phụ lục hợp đồng."],
    DOCUMENT_SUPERSEDED: ["CONFLICT", "Văn bản này đã có bản mới hơn. Mở bản mới nhất để ký."],
    ALREADY_SIGNED: ["CONFLICT", "Bên này đã ký văn bản rồi."],
    ROOM_FULL: ["CONFLICT", "Phòng đã đủ số người ở tối đa. Tăng số người tối đa của phòng hoặc bớt người ở cùng."],
    CONTRACT_NOT_ENDED: ["VALIDATION_ERROR", "Hợp đồng chưa hết hạn. Chọn \"Hai bên thỏa thuận\" hoặc đơn phương chấm dứt."],
    INVALID_GROUND: ["VALIDATION_ERROR", "Căn cứ chấm dứt không phù hợp với loại chấm dứt đã chọn."],
    NOTICE_REQUIRED: ["VALIDATION_ERROR", "Đơn phương chấm dứt phải ghi ngày đã báo cho bên kia."],
    NOTICE_TOO_SHORT: ["VALIDATION_ERROR", "Chưa đủ thời gian báo trước theo hợp đồng (Luật Nhà ở 2023 Điều 172)."],
    ARREARS_NOT_MET: ["VALIDATION_ERROR", "Chưa đủ 3 tháng chưa trả tiền thuê tại ngày báo — chưa đủ căn cứ đơn phương chấm dứt."],
    CONSENT_REQUIRED: ["VALIDATION_ERROR", "Cần đồng ý để chủ nhà liên hệ lại bạn."],
    LISTING_NOT_FOUND: ["NOT_FOUND", "Link này không còn mở. Liên hệ trực tiếp chủ nhà."],
    ROOM_NOT_VACANT: ["CONFLICT", "Phòng này vừa có người thuê. Tải lại trang để xem phòng còn trống."],
    VIEWING_LIMIT: ["RATE_LIMITED", "Đã nhận đủ yêu cầu xem phòng hôm nay. Bạn gọi trực tiếp cho chủ nhà nhé."],
    AMENDMENT_PENDING: ["CONFLICT", "Hợp đồng đang có phụ lục chờ người thuê trả lời. Hủy phụ lục đó trước khi lập phụ lục mới."],
    AMENDMENT_STALE: ["CONFLICT", "Hợp đồng đã thay đổi sau khi lập phụ lục. Hủy phụ lục này và lập lại."],
    RENT_FROM_INVALID: ["VALIDATION_ERROR", "Ngày áp dụng giá mới phải từ hôm nay trở đi và trong thời hạn hợp đồng."],
    RENT_CHANGE_SCHEDULED: ["CONFLICT", "Đã có một mức giá mới chờ áp dụng. Đợi tới ngày áp dụng rồi mới đổi giá tiếp."],
    HANDOVER_REQUIRED: ["CONFLICT", "Cần ký biên bản trả phòng trước khi quyết toán cọc."],
    CONTRACT_NOT_TERMINATED: ["CONFLICT", "Hợp đồng chưa chấm dứt. Dùng nút Trả phòng trước."],
    DRAFT_INVOICE_PENDING: ["CONFLICT", "Hợp đồng còn hóa đơn nháp. Phát hành hoặc hủy hóa đơn đó trước khi quyết toán cọc."],
    DEPOSIT_OFFSET_LOCKED: ["CONFLICT", "Khoản trừ tiền cọc thuộc bản quyết toán nên không đảo được."],
    TERMINATION_IN_FUTURE: ["VALIDATION_ERROR", "Ngày trả phòng chưa tới. Ghi nhận trả phòng vào đúng ngày khách trả."],
    AMENDMENT_RENT_DATE_PASSED: ["CONFLICT", "Ngày áp dụng giá mới đã qua. Chủ nhà cần gửi lại phụ lục với ngày mới."],
    // owner workflow fixes (20270103000100)
    AMOUNT_EXCEEDS_REMAINING: ["VALIDATION_ERROR", "Số tiền lớn hơn số còn phải thu của hóa đơn. Tải lại trang để xem số còn thiếu."],
    INVOICE_LOCKED: ["CONFLICT", "Chỉ sửa được hóa đơn nháp. Hóa đơn đã phát hành thì hủy rồi lập lại."],
    DISCOUNT_TOO_LARGE: ["VALIDATION_ERROR", "Số tiền giảm lớn hơn tổng hóa đơn."],
    FLOOR_HAS_ROOMS: ["CONFLICT", "Tầng bị bỏ đang có phòng. Chuyển hoặc xóa các phòng đó trước khi giảm số tầng."],
    // supplementary invoices (20270104000100)
    MONTHLY_INVOICE_MISSING: ["CONFLICT", "Tháng này chưa có hóa đơn. Lập hóa đơn tháng trước, rồi thêm khoản thu vào đó."],
    MONTHLY_INVOICE_DRAFT: ["CONFLICT", "Hóa đơn tháng này còn là bản nháp. Bấm “Sửa khoản” để thêm thẳng vào hóa đơn đó."],
    SUPPLEMENTARY_DRAFT_EXISTS: ["CONFLICT", "Tháng này đang có một hóa đơn bổ sung nháp. Sửa, phát hành hoặc hủy hóa đơn đó trước."],
    SUPPLEMENTARY_METER_BILLED: ["CONFLICT", "Điện nước dùng thêm của tháng này đã nằm trong một hóa đơn bổ sung."],
    SUPPLEMENTARY_EXISTS: ["CONFLICT", "Tháng này có hóa đơn bổ sung thu tiền điện nước. Hủy hóa đơn bổ sung trước, rồi mới hủy hóa đơn tháng."],
    // room transfer + starting meter values (20270105000100)
    MOVE_IN_READING_LOW: ["VALIDATION_ERROR", "Số lúc nhận phòng nhỏ hơn số đã chốt trước đó của phòng. Nếu đã thay đồng hồ, để trống ô này và ghi ở mục Điện nước."],
    DEPOSIT_TRANSFERRED: ["CONFLICT", "Tiền cọc đã chuyển sang hợp đồng phòng mới, sẽ quyết toán khi hợp đồng đó kết thúc."],
    DEPOSIT_BELOW_CARRIED: ["VALIDATION_ERROR", "Tiền cọc phòng mới không được nhỏ hơn tiền cọc đang giữ. Muốn trả lại một phần thì làm Trả phòng."],
    TRANSFER_DATE_INVALID: ["VALIDATION_ERROR", "Ngày chuyển phải từ ngày thứ ba của hợp đồng cũ đến hôm nay, và trước ngày kết thúc của cả hai hợp đồng."],
    BANK_ACCOUNT_TAKEN: ["CONFLICT", "Số tài khoản này đã được đăng ký trên Homi. Liên hệ hỗ trợ nếu đây là tài khoản của bạn."],
  };
  if (isSchemaMissing(error)) {
    return fail("NOT_CONFIGURED", "Tính năng này cần cập nhật cơ sở dữ liệu (migration mới) trước khi dùng.");
  }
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
