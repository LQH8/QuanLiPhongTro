import { DEMO_IDS } from "@smarthost/api-client";
import type { AppRole, SessionUser } from "@smarthost/types";

export const DEMO_ROLE_COOKIE = "sh_demo_role";
export const DEMO_ROLES = ["OWNER", "MANAGER", "TENANT", "SUPER_ADMIN"] as const;
/** STAFF works through the cookie only (automated tests); the /login picker lists DEMO_ROLES. */
export type DemoRole = (typeof DEMO_ROLES)[number] | "STAFF";

export function isDemoRole(value: string | undefined | null): value is DemoRole {
  return value === "STAFF" || (!!value && (DEMO_ROLES as readonly string[]).includes(value));
}

/** Sample identities that exist in the demo dataset (backend/api/src/demo/dataset.ts). */
export function demoSessionUser(role: DemoRole): SessionUser {
  const map: Record<DemoRole, SessionUser> = {
    OWNER: { id: DEMO_IDS.owner, email: "chunha.demo@homi.example", fullName: "Nguyễn Minh Khoa", roles: ["OWNER"], ownerId: DEMO_IDS.owner },
    MANAGER: { id: DEMO_IDS.managerUser, email: "quanly.demo@homi.example", fullName: "Lê Quốc Hưng", roles: ["MANAGER"], ownerId: DEMO_IDS.owner },
    STAFF: { id: "00000000-0000-4000-8000-000000000302", email: "kythuat.demo@homi.example", fullName: "Phạm Văn Tâm", roles: ["STAFF"], ownerId: DEMO_IDS.owner },
    TENANT: { id: DEMO_IDS.tenantUser, email: "nguoithue.demo@homi.example", fullName: "Trần Thu Hà", roles: ["TENANT"], ownerId: null },
    SUPER_ADMIN: { id: DEMO_IDS.admin, email: "admin.demo@homi.example", fullName: "Quản trị Homi", roles: ["SUPER_ADMIN"], ownerId: null },
  };
  return map[role];
}

export const DEMO_ROLE_INFO: Record<DemoRole, { label: string; description: string; role: AppRole }> = {
  OWNER: { label: "Chủ nhà", description: "Toàn quyền quản lý khu trọ, hóa đơn, nhân viên.", role: "OWNER" },
  MANAGER: { label: "Quản lý", description: "Vận hành hằng ngày, không quản lý nhân viên và gói dịch vụ.", role: "MANAGER" },
  STAFF: { label: "Nhân viên", description: "Ghi điện nước và xử lý sửa chữa ở khu được giao.", role: "STAFF" },
  TENANT: { label: "Người thuê", description: "Xem phòng, hóa đơn, thanh toán và gửi yêu cầu sửa chữa.", role: "TENANT" },
  SUPER_ADMIN: { label: "Quản trị nền tảng", description: "Theo dõi chủ nhà, xác minh hồ sơ, giao dịch toàn hệ thống.", role: "SUPER_ADMIN" },
};
