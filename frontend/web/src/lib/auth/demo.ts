import { DEMO_IDS } from "@smarthost/api-client";
import type { AppRole, SessionUser } from "@smarthost/types";

export const DEMO_ROLE_COOKIE = "sh_demo_role";
export const DEMO_ROLES = ["OWNER", "MANAGER", "TENANT", "SUPER_ADMIN"] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];

export function isDemoRole(value: string | undefined | null): value is DemoRole {
  return !!value && (DEMO_ROLES as readonly string[]).includes(value);
}

/** Sample identities that exist in the demo dataset (backend/api/src/demo/dataset.ts). */
export function demoSessionUser(role: DemoRole): SessionUser {
  const map: Record<DemoRole, SessionUser> = {
    OWNER: { id: DEMO_IDS.owner, email: "chunha.demo@smarthost.vn", fullName: "Nguyễn Minh Khoa", roles: ["OWNER"], ownerId: DEMO_IDS.owner },
    MANAGER: { id: DEMO_IDS.managerUser, email: "quanly.demo@smarthost.vn", fullName: "Lê Quốc Hưng", roles: ["MANAGER"], ownerId: DEMO_IDS.owner },
    TENANT: { id: DEMO_IDS.tenantUser, email: "nguoithue.demo@smarthost.vn", fullName: "Trần Thu Hà", roles: ["TENANT"], ownerId: null },
    SUPER_ADMIN: { id: DEMO_IDS.admin, email: "admin.demo@smarthost.vn", fullName: "Quản trị SmartHost", roles: ["SUPER_ADMIN"], ownerId: null },
  };
  return map[role];
}

export const DEMO_ROLE_INFO: Record<DemoRole, { label: string; description: string; role: AppRole }> = {
  OWNER: { label: "Chủ nhà", description: "Toàn quyền quản lý khu trọ, hóa đơn, nhân viên.", role: "OWNER" },
  MANAGER: { label: "Quản lý", description: "Vận hành hằng ngày, không quản lý nhân viên và gói dịch vụ.", role: "MANAGER" },
  TENANT: { label: "Người thuê", description: "Xem phòng, hóa đơn, thanh toán và gửi yêu cầu sửa chữa.", role: "TENANT" },
  SUPER_ADMIN: { label: "Quản trị nền tảng", description: "Theo dõi chủ nhà, xác minh hồ sơ, giao dịch toàn hệ thống.", role: "SUPER_ADMIN" },
};
