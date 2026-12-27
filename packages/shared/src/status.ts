/**
 * Vietnamese labels + semantic tone for every status enum. Web and mobile map `tone` to colors
 * from @smarthost/config — status is never shown by color alone (always with the label).
 */
import type {
  ContractRequestStatus,
  ContractRequestType,
  ContractStatus,
  CronRunStatus,
  EmployeeStatus,
  InvoiceStatus,
  MaintenancePriority,
  SignatureMethod,
  MaintenanceStatus,
  ViewingStatus,
  RoomStatus,
  SubscriptionStatus,
  VerificationStatus,
  WebhookMatchStatus,
  AppRole,
  ExpenseCategory,
  MaintenanceCategory,
  PaymentMethod,
  PropertyStatus,
  UtilityType,
} from "@smarthost/types";
import { formatNumber } from "./money";

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";
export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

export const ROOM_STATUS: Record<RoomStatus, StatusMeta> = {
  // One name + tone per status everywhere (web chips/tiles/tables/legend, mobile): vacant grey, occupied emerald,
  // deposit amber, maintenance ruby (+ wrench icon) — ruby keeps "Bảo trì" clearly apart from amber "Đã cọc".
  vacant: { label: "Trống", tone: "neutral" },
  occupied: { label: "Đang thuê", tone: "success" },
  reserved: { label: "Đã cọc", tone: "info" }, // sky: clearly apart from coral "Còn nợ" on a projector
  maintenance: { label: "Bảo trì", tone: "danger" },
};

export const INVOICE_STATUS: Record<InvoiceStatus, StatusMeta> = {
  draft: { label: "Nháp", tone: "neutral" },
  issued: { label: "Chờ thanh toán", tone: "info" },
  partially_paid: { label: "Thanh toán một phần", tone: "warning" },
  paid: { label: "Đã thanh toán", tone: "success" },
  overdue: { label: "Quá hạn", tone: "danger" },
  void: { label: "Đã hủy", tone: "neutral" },
};

export const CONTRACT_STATUS: Record<ContractStatus, StatusMeta> = {
  draft: { label: "Bản nháp", tone: "neutral" },
  active: { label: "Đang hiệu lực", tone: "success" },
  expired: { label: "Hết hạn", tone: "warning" },
  terminated: { label: "Đã thanh lý", tone: "neutral" },
};

export const VIEWING_STATUS: Record<ViewingStatus, StatusMeta> = {
  new: { label: "Mới", tone: "info" },
  confirmed: { label: "Đã chốt giờ", tone: "success" },
  done: { label: "Đã xem", tone: "neutral" },
  cancelled: { label: "Đã hủy", tone: "neutral" },
};

export const MAINTENANCE_STATUS: Record<MaintenanceStatus, StatusMeta> = {
  open: { label: "Mới", tone: "info" },
  assigned: { label: "Đã phân công", tone: "info" },
  in_progress: { label: "Đang xử lý", tone: "warning" },
  resolved: { label: "Đã xử lý", tone: "success" },
  closed: { label: "Đã đóng", tone: "neutral" },
  cancelled: { label: "Đã hủy", tone: "neutral" },
};

export const MAINTENANCE_PRIORITY: Record<MaintenancePriority, StatusMeta> = {
  low: { label: "Thấp", tone: "neutral" },
  normal: { label: "Bình thường", tone: "info" },
  high: { label: "Cao", tone: "warning" },
  urgent: { label: "Khẩn cấp", tone: "danger" },
};

export const MAINTENANCE_CATEGORY_LABEL: Record<MaintenanceCategory, string> = {
  electric: "Điện",
  plumbing: "Nước / ống",
  furniture: "Nội thất",
  appliance: "Thiết bị",
  internet: "Internet / Wi-Fi",
  other: "Khác",
};

export const EMPLOYEE_STATUS: Record<EmployeeStatus, StatusMeta> = {
  invited: { label: "Đã mời", tone: "info" },
  active: { label: "Đang làm việc", tone: "success" },
  disabled: { label: "Đã khóa", tone: "neutral" },
};

export const VERIFICATION_STATUS: Record<VerificationStatus, StatusMeta> = {
  pending: { label: "Chờ duyệt", tone: "warning" },
  approved: { label: "Đã xác minh", tone: "success" },
  rejected: { label: "Từ chối", tone: "danger" },
};

export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, StatusMeta> = {
  trialing: { label: "Dùng thử", tone: "info" },
  active: { label: "Đang hoạt động", tone: "success" },
  past_due: { label: "Quá hạn gia hạn", tone: "danger" },
  cancelled: { label: "Đã hủy", tone: "neutral" },
  expired: { label: "Hết hạn", tone: "neutral" },
};

export const WEBHOOK_MATCH_STATUS: Record<WebhookMatchStatus, StatusMeta> = {
  unmatched: { label: "Chưa khớp", tone: "warning" },
  matched: { label: "Đã khớp", tone: "success" },
  partial: { label: "Thanh toán thiếu", tone: "warning" },
  overpaid: { label: "Thanh toán thừa", tone: "warning" },
  ignored: { label: "Bỏ qua", tone: "neutral" },
  manual: { label: "Cần xử lý tay", tone: "danger" },
};

export const ROLE_LABEL: Record<AppRole, string> = {
  SUPER_ADMIN: "Quản trị nền tảng",
  OWNER: "Chủ nhà",
  MANAGER: "Quản lý",
  STAFF: "Nhân viên",
  TENANT: "Người thuê",
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  bank_transfer: "Chuyển khoản",
  cash: "Tiền mặt",
  other: "Khác",
  deposit: "Trừ tiền cọc",
};

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  utilities: "Điện nước tổng",
  internet: "Internet",
  repair: "Sửa chữa",
  cleaning: "Vệ sinh, rác",
  salary: "Lương nhân viên",
  lease: "Tiền thuê nhà",
  tax: "Thuế, phí",
  other: "Khác",
};

/** "Điện 120 kWh · Nước 35 m³" */
export function meterValuesText(values: ReadonlyArray<{ utility_type: UtilityType; value: number }>): string {
  return values.map((v) => `${UTILITY_LABEL[v.utility_type].label} ${formatNumber(Number(v.value))} ${UTILITY_LABEL[v.utility_type].unit}`).join(" · ");
}

export const UTILITY_LABEL: Record<UtilityType, { label: string; unit: string }> = {
  electricity: { label: "Điện", unit: "kWh" },
  water: { label: "Nước", unit: "m³" },
};

export const PROPERTY_STATUS: Record<PropertyStatus, StatusMeta> = {
  active: { label: "Đang hoạt động", tone: "success" },
  archived: { label: "Đã lưu trữ", tone: "neutral" },
};

/** Renter's residency on the owner's tenant list: has an active contract or not (derived, not a DB enum). */
export type TenantResidency = "renting" | "none";
export const TENANT_RESIDENCY: Record<TenantResidency, StatusMeta> = {
  renting: { label: "Đang thuê", tone: "success" },
  none: { label: "Không có hợp đồng", tone: "neutral" },
};

export const CRON_STATUS: Record<CronRunStatus, StatusMeta> = {
  running: { label: "Đang chạy", tone: "info" },
  succeeded: { label: "Thành công", tone: "success" },
  failed: { label: "Lỗi", tone: "danger" },
};

/** How a contract document was signed */
export const SIGNATURE_METHOD_LABEL: Record<SignatureMethod, string> = {
  in_app: "Đã ký bằng tài khoản Homi",
  portal: "Đã xác nhận trong cổng người thuê",
  paper: "Đã ký trên bản giấy",
};

export const CONTRACT_REQUEST_TYPE_LABEL: Record<ContractRequestType, string> = {
  renewal: "Gia hạn hợp đồng",
  move_out: "Báo chuyển đi",
};

export const CONTRACT_REQUEST_STATUS: Record<ContractRequestStatus, StatusMeta> = {
  pending: { label: "Chờ chủ nhà phản hồi", tone: "warning" },
  accepted: { label: "Chủ nhà đã đồng ý", tone: "success" },
  declined: { label: "Chủ nhà chưa đồng ý", tone: "danger" },
};

/** Star labels for the 1–5 repair rating (screen readers + caption under the stars). */
export const RATING_LABEL: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Rất tệ",
  2: "Chưa tốt",
  3: "Tạm được",
  4: "Tốt",
  5: "Rất tốt",
};
