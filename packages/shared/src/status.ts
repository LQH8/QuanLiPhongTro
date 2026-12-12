/**
 * Vietnamese labels + semantic tone for every status enum. Web and mobile map `tone` to colors
 * from @smarthost/config — status is never shown by color alone (always with the label).
 */
import type {
  ContractStatus,
  EmployeeStatus,
  InvoiceStatus,
  MaintenancePriority,
  MaintenanceStatus,
  RoomStatus,
  SubscriptionStatus,
  VerificationStatus,
  WebhookMatchStatus,
  AppRole,
  MaintenanceCategory,
  PaymentMethod,
  UtilityType,
} from "@smarthost/types";

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";
export interface StatusMeta {
  label: string;
  tone: StatusTone;
}

export const ROOM_STATUS: Record<RoomStatus, StatusMeta> = {
  // One name per status everywhere (web chips/tiles/tables/legend, mobile). Tones: vacant grey, occupied emerald,
  // deposit amber, maintenance sky — sky keeps "Bảo trì" apart from amber (Đã cọc) and ruby (Còn nợ on the map).
  vacant: { label: "Trống", tone: "neutral" },
  occupied: { label: "Đang thuê", tone: "success" },
  reserved: { label: "Đã cọc", tone: "warning" },
  maintenance: { label: "Bảo trì", tone: "info" },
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
};

export const UTILITY_LABEL: Record<UtilityType, { label: string; unit: string }> = {
  electricity: { label: "Điện", unit: "kWh" },
  water: { label: "Nước", unit: "m³" },
};
