import type { Capability } from "@smarthost/shared";

export interface NavItem {
  href: string;
  label: string;
  icon: string; // lucide icon key resolved in the client shell (bottom tab bar only)
  capability?: Capability;
  /** shown in the phone bottom tab bar; the rest live under "Thêm" */
  primary?: boolean;
  /** sidebar group heading (sentence case) */
  group?: string;
}

export const OWNER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", icon: "House", capability: "dashboard.view", primary: true },
  { href: "/dashboard/utilities", label: "Điện nước", icon: "Gauge", capability: "utility.record", group: "Hằng tháng" },
  { href: "/dashboard/invoices", label: "Hóa đơn", icon: "ReceiptText", capability: "invoice.view", primary: true, group: "Hằng tháng" },
  { href: "/dashboard/payments", label: "Thu tiền", icon: "Wallet", capability: "payment.view", group: "Hằng tháng" },
  { href: "/dashboard/rooms", label: "Phòng", icon: "DoorOpen", capability: "room.view", primary: true, group: "Nhà & khách" },
  { href: "/dashboard/tenants", label: "Khách thuê", icon: "Users", capability: "tenant.view", group: "Nhà & khách" },
  { href: "/dashboard/contracts", label: "Hợp đồng", icon: "FileSignature", capability: "contract.manage", group: "Nhà & khách" },
  { href: "/dashboard/maintenance", label: "Sửa chữa", icon: "Wrench", capability: "maintenance.view", primary: true, group: "Nhà & khách" },
  { href: "/dashboard/vacancy", label: "Cho thuê phòng trống", icon: "CalendarCheck", capability: "property.manage", group: "Nhà & khách" },
  { href: "/dashboard/properties", label: "Khu nhà trọ", icon: "MapPinned", capability: "property.manage", group: "Quản lý" },
  { href: "/dashboard/buildings", label: "Tòa nhà", icon: "Building2", capability: "room.view", group: "Quản lý" },
  { href: "/dashboard/employees", label: "Nhân viên", icon: "UserCog", capability: "employee.manage", group: "Quản lý" },
  { href: "/dashboard/reports", label: "Báo cáo", icon: "ChartColumn", capability: "report.view", group: "Quản lý" },
  { href: "/dashboard/ai", label: "Trợ lý AI", icon: "MessageSquare", capability: "ai.use", group: "Quản lý" },
  { href: "/dashboard/subscription", label: "Gói dịch vụ", icon: "BadgeCheck", capability: "subscription.manage", group: "Quản lý" },
  { href: "/dashboard/settings", label: "Cài đặt", icon: "Settings", capability: "settings.manage", group: "Quản lý" },
];

export const PORTAL_NAV: NavItem[] = [
  { href: "/portal", label: "Tổng quan", icon: "House", primary: true },
  { href: "/portal/invoices", label: "Hóa đơn", icon: "ReceiptText", primary: true },
  { href: "/portal/maintenance", label: "Sửa chữa", icon: "Wrench", primary: true },
  { href: "/portal/notifications", label: "Thông báo", icon: "Bell", primary: true },
  { href: "/portal/assistant", label: "Trợ lý Homi", icon: "MessageSquare" },
  { href: "/portal/room", label: "Phòng của tôi", icon: "DoorOpen" },
  { href: "/portal/contract", label: "Hợp đồng", icon: "FileSignature" },
  { href: "/portal/payments", label: "Lịch sử trả tiền", icon: "Wallet" },
  { href: "/portal/utilities", label: "Điện nước", icon: "Gauge" },
  { href: "/portal/profile", label: "Tài khoản", icon: "UserRound" },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin", label: "Tổng quan", icon: "LayoutDashboard", primary: true },
  { href: "/admin/owners", label: "Chủ nhà", icon: "Building2", primary: true },
  { href: "/admin/verifications", label: "Xác minh", icon: "ShieldCheck", primary: true },
  { href: "/admin/transactions", label: "Giao dịch", icon: "Wallet", primary: true },
  { href: "/admin/accounts", label: "Tài khoản", icon: "Users" },
  { href: "/admin/plans", label: "Gói dịch vụ", icon: "BadgeCheck" },
  { href: "/admin/reports", label: "Báo cáo", icon: "ChartColumn" },
  { href: "/admin/monitoring", label: "Theo dõi hệ thống", icon: "Activity" },
  { href: "/admin/audit-logs", label: "Nhật ký", icon: "ScrollText" },
  { href: "/admin/settings", label: "Cấu hình", icon: "Settings" },
];
