import type { AuditLog, ExpenseCategory, PaymentMethod, UtilityType } from "@smarthost/types";
import { formatDate, formatPeriodShort } from "./dates";
import { formatNumber, formatVND } from "./money";
import { EXPENSE_CATEGORY_LABEL, MAINTENANCE_STATUS, PAYMENT_METHOD_LABEL, ROLE_LABEL, UTILITY_LABEL } from "./status";

/** Audit rows the landlord's activity page asks for; everything else is technical. */
export const ACTIVITY_ENTITIES = [
  "invoices", "payments", "rental_contracts", "bank_accounts", "rooms", "expenses", "deposit_settlements", "utility_readings",
  "employees", "payment_webhook_events", "maintenance_requests", "utility_rates", "services", "subscriptions", "profiles", "owner_verifications",
] as const;

export interface ActivityLookup {
  /** room code by room id */
  room: (id: string) => string | undefined;
  /** invoice number and room by invoice id */
  invoice: (id: string) => { no: string; roomId: string } | undefined;
  /** employee name by employee id */
  employee: (id: string) => string | undefined;
  /** room id by contract id */
  contractRoom: (id: string) => string | undefined;
}

type Row = Record<string, unknown>;
const row = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const vnd = (v: unknown) => formatVND(Number(v ?? 0));

/** One plain sentence for an audit row, or null when it says nothing a landlord needs (follow-up changes, technical columns). */
export function describeActivity(log: Pick<AuditLog, "actor_id" | "action" | "entity_id" | "before" | "after">, look: ActivityLookup): string | null {
  const a = row(log.after);
  const b = row(log.before);
  const changed = (key: string) => key in a && JSON.stringify(a[key]) !== JSON.stringify(b[key]);
  const inRoom = (id: unknown) => {
    const code = str(id) ? look.room(id as string) : undefined;
    return code ? ` phòng ${code}` : "";
  };
  const because = (reason: unknown) => (str(reason) ? `. Lý do: ${str(reason)}` : "");
  const paidFor = (invoiceId: unknown) => {
    const inv = str(invoiceId) ? look.invoice(invoiceId as string) : undefined;
    return inv ? ` cho hóa đơn ${inv.no}${inRoom(inv.roomId)}` : "";
  };
  const who = (log.entity_id ? look.employee(log.entity_id) : undefined) ?? "một nhân viên";
  const contractRoom = inRoom(a.room_id ?? (log.entity_id ? look.contractRoom(log.entity_id) : undefined));

  switch (log.action) {
    case "invoices.insert":
      return `Lập hóa đơn ${str(a.invoice_no) ?? ""}${inRoom(a.room_id)}, ${vnd(a.total_amount)}`;
    case "invoices.update":
      if (changed("status") && a.status === "void") return `Hủy hóa đơn ${str(a.invoice_no) ?? ""}${inRoom(a.room_id)}${because(a.void_reason)}`;
      if (changed("status") && b.status === "draft") return `Phát hành hóa đơn ${str(a.invoice_no) ?? ""}${inRoom(a.room_id)}, ${vnd(a.total_amount)}`;
      if (changed("total_amount")) return `Sửa hóa đơn ${str(a.invoice_no) ?? ""}${inRoom(a.room_id)}: ${vnd(b.total_amount)} thành ${vnd(a.total_amount)}`;
      return null; // the payment itself has its own row
    case "payments.insert":
      // a person matched a bank transfer by hand (automatic matches have no actor)
      if (a.webhook_event_id && log.actor_id) return `Ghép tiền chuyển khoản ${vnd(a.amount)}${paidFor(a.invoice_id)}`;
      return `Ghi nhận ${vnd(a.amount)} (${(PAYMENT_METHOD_LABEL[a.method as PaymentMethod] ?? "khác").toLowerCase()})${paidFor(a.invoice_id)}`;
    case "payments.update":
      return changed("status") && a.status === "reversed" ? `Hủy khoản thu ${vnd(a.amount)}${paidFor(a.invoice_id)}${because(a.reverse_reason)}` : null;
    case "payment_webhook_events.dismiss":
      return `Bỏ qua một khoản chuyển khoản chưa khớp${because(a.reason)}`;
    case "rental_contracts.insert":
      return `Lập hợp đồng${contractRoom}, ${vnd(a.rent_amount)}/tháng`;
    case "rental_contracts.update":
      return changed("status") && (a.status === "terminated" || a.status === "expired") ? `Kết thúc hợp đồng${contractRoom}${because(a.termination_reason)}` : null;
    case "rental_contracts.renew":
    case "rental_contracts.amend":
      return `Gia hạn hợp đồng${contractRoom}${str(a.end_date) ? ` đến ${formatDate(a.end_date as string)}` : ""}`;
    case "contract_tenants.add":
      return `Thêm người ở cùng${contractRoom}`;
    case "contract_tenants.end":
      return `Ghi nhận người ở cùng chuyển đi${contractRoom}`;
    case "bank_accounts.insert":
      return `Thêm tài khoản nhận tiền ${str(a.bank_code) ?? ""} đuôi ${String(a.account_number ?? "").slice(-4)}`;
    case "bank_accounts.update":
      if (changed("account_number") || changed("bank_bin") || changed("account_name")) return `Sửa tài khoản nhận tiền ${str(a.bank_code) ?? ""} đuôi ${String(a.account_number ?? "").slice(-4)}`;
      return changed("is_default") && a.is_default === true ? `Chọn tài khoản đuôi ${String(a.account_number ?? "").slice(-4)} làm tài khoản nhận tiền chính` : null;
    case "bank_accounts.delete":
      return `Xóa tài khoản nhận tiền ${str(b.bank_code) ?? ""} đuôi ${String(b.account_number ?? "").slice(-4)}`;
    case "rooms.insert":
      return `Thêm phòng ${str(a.code) ?? ""}`;
    case "rooms.update":
      if (changed("archived_at")) return a.archived_at ? `Cất phòng ${str(a.code) ?? ""}` : `Dùng lại phòng ${str(a.code) ?? ""}`;
      if (changed("base_rent_amount")) return `Đổi giá phòng ${str(a.code) ?? ""}: ${vnd(b.base_rent_amount)} thành ${vnd(a.base_rent_amount)}`;
      return changed("code") ? `Đổi tên phòng ${str(b.code) ?? ""} thành ${str(a.code) ?? ""}` : null;
    case "rooms.delete":
      return `Xóa phòng ${str(b.code) ?? ""}`;
    case "expenses.insert":
      return `Ghi khoản chi ${vnd(a.amount)} (${(EXPENSE_CATEGORY_LABEL[a.category as ExpenseCategory] ?? "khác").toLowerCase()})`;
    case "expenses.update":
      return changed("voided_at") && a.voided_at ? `Hủy khoản chi ${vnd(a.amount)}${because(a.void_reason)}` : null;
    case "deposit_settlements.insert":
      return `Quyết toán cọc${inRoom(a.room_id)}, trả lại khách ${vnd(a.refund_amount)}`;
    case "utility_readings.insert":
    case "utility_readings.update": {
      const what = `số ${(UTILITY_LABEL[a.utility_type as UtilityType]?.label ?? "điện nước").toLowerCase()}${inRoom(a.room_id)} ${str(a.period) ? formatPeriodShort(a.period as string) : ""}`;
      if (log.action === "utility_readings.insert") return `Ghi ${what}: ${formatNumber(Number(a.current_value ?? 0))}`;
      if (changed("current_value")) return `Sửa ${what}: ${formatNumber(Number(b.current_value ?? 0))} thành ${formatNumber(Number(a.current_value ?? 0))}`;
      return changed("confirmed_at") && a.confirmed_at ? `Duyệt ${what}` : null;
    }
    case "maintenance_requests.insert":
      return `Tạo yêu cầu sửa chữa${inRoom(a.room_id)}: ${str(a.title) ?? ""}`;
    case "maintenance_requests.update": {
      const what = `${inRoom(a.room_id)}: ${str(a.title) ?? ""}`;
      if (changed("status") && a.status !== "assigned" && a.status !== "open") return `Chuyển việc sửa chữa${what} sang “${MAINTENANCE_STATUS[a.status as keyof typeof MAINTENANCE_STATUS]?.label ?? ""}”`;
      if (changed("assigned_employee_id")) return a.assigned_employee_id ? `Giao việc sửa chữa${what}` : `Gỡ người phụ trách việc sửa chữa${what}`;
      return changed("cost_amount") ? `Ghi chi phí sửa chữa ${vnd(a.cost_amount)}${what}` : null;
    }
    case "employees.update":
      return changed("role") ? `Đổi vai trò của ${who} thành ${ROLE_LABEL[a.role as keyof typeof ROLE_LABEL]?.toLowerCase() ?? ""}` : changed("property_ids") ? `Đổi khu trọ giao cho ${who}` : null;
    case "employees.lock":
      return `Khóa ${who}${because(a.reason)}`;
    case "employees.unlock":
      return `Mở khóa ${who}`;
    case "employees.cancel_invite":
      return `Hủy lời mời ${who}`;
    case "utility_rates.set":
      return `Đổi giá ${(UTILITY_LABEL[a.utility_type as UtilityType]?.label ?? "điện nước").toLowerCase()}`;
    case "services.save":
      return "Sửa danh sách dịch vụ";
    case "subscription.assigned":
      return "Cập nhật gói dịch vụ";
    case "account.locked":
      return "Khóa tài khoản chủ nhà";
    case "account.unlocked":
      return "Mở khóa tài khoản chủ nhà";
    case "verification.approved":
      return "Duyệt hồ sơ xác minh của bạn";
    case "verification.rejected":
      return "Từ chối hồ sơ xác minh của bạn";
    default:
      return null;
  }
}

const ENTITY_LABEL: Record<string, string> = {
  invoices: "hóa đơn", payments: "khoản thu", rental_contracts: "hợp đồng", bank_accounts: "tài khoản nhận tiền", rooms: "phòng", contract_requests: "yêu cầu về hợp đồng",
  room_assets: "đồ trong phòng", utility_readings: "số điện nước", meter_handovers: "số đồng hồ bàn giao", handover_reports: "biên bản bàn giao", handover_items: "mục bàn giao",
  deposit_settlements: "quyết toán cọc", contract_documents: "bản hợp đồng", contract_signatures: "chữ ký hợp đồng", contract_amendments: "phụ lục hợp đồng",
  consent_records: "đồng ý xử lý dữ liệu", property_listings: "tin phòng trống", expenses: "khoản chi", maintenance_requests: "yêu cầu sửa chữa", subscription_plans: "gói dịch vụ",
};
const VERB: Record<string, string> = { insert: "Thêm", update: "Sửa", delete: "Xóa" };
const ACTION_LABEL: Record<string, string> = {
  "account.locked": "Khóa tài khoản chủ nhà",
  "account.unlocked": "Mở khóa tài khoản chủ nhà",
  "subscription.assigned": "Gán gói dịch vụ",
  "verification.approved": "Duyệt hồ sơ xác minh",
  "verification.rejected": "Từ chối hồ sơ xác minh",
  "contract_tenants.add": "Thêm người ở cùng",
  "contract_tenants.end": "Ghi nhận người ở cùng chuyển đi",
  "employees.cancel_invite": "Hủy lời mời nhân viên",
  "employees.lock": "Khóa nhân viên",
  "employees.unlock": "Mở khóa nhân viên",
  "employees.update": "Đổi vai trò hoặc khu của nhân viên",
  "employees.update_invited_email": "Đổi email lời mời nhân viên",
  "payment.confirmed": "Ghi nhận khoản thu",
  "payment_webhook_events.dismiss": "Bỏ qua giao dịch ngân hàng",
  "payment_webhook_events.manual_match": "Ghép tay giao dịch ngân hàng",
  "rental_contracts.amend": "Gia hạn hợp đồng",
  "rental_contracts.renew": "Gia hạn hợp đồng",
  "room_services.save": "Đổi dịch vụ của phòng",
  "rooms.bulk_create": "Tạo nhiều phòng",
  "services.save": "Sửa danh sách dịch vụ",
  "user_roles.owner_to_employee": "Đổi tài khoản chủ nhà trống thành nhân viên",
  "utility_rates.set": "Đổi giá điện nước",
};

/** The kind of change in words, for the platform admin's log (which never holds the content of the record). */
export function auditActionLabel(action: string): string {
  if (ACTION_LABEL[action]) return ACTION_LABEL[action];
  const [entity = "", verb = ""] = action.split(".");
  return VERB[verb] && ENTITY_LABEL[entity] ? `${VERB[verb]} ${ENTITY_LABEL[entity]}` : action;
}
