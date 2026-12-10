/**
 * Role → capability matrix (UX gating only). The real enforcement is server-side authorization
 * + Postgres RLS. Never rely on this to protect data.
 */
import type { AppRole } from "@smarthost/types";

export const CAPABILITIES = [
  "dashboard.view",
  "property.manage",
  "room.view",
  "room.manage",
  "tenant.view",
  "tenant.manage",
  "contract.manage",
  "utility.record",
  "utility.confirm",
  "invoice.view",
  "invoice.manage",
  "payment.record",
  "payment.view",
  "maintenance.view",
  "maintenance.manage",
  "employee.manage",
  "report.view",
  "subscription.manage",
  "settings.manage",
  "ai.use",
  "portal.view",
  "admin.view",
  "admin.manage",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

const OWNER_CAPS: Capability[] = CAPABILITIES.filter(
  (c) => !c.startsWith("admin.") && c !== "portal.view",
);

export const ROLE_CAPABILITIES: Record<AppRole, readonly Capability[]> = {
  SUPER_ADMIN: ["admin.view", "admin.manage"],
  OWNER: OWNER_CAPS,
  MANAGER: OWNER_CAPS.filter((c) => !["employee.manage", "subscription.manage", "settings.manage"].includes(c)),
  STAFF: [
    "dashboard.view",
    "room.view",
    "tenant.view",
    "utility.record",
    "invoice.view",
    "maintenance.view",
    "maintenance.manage",
  ],
  TENANT: ["portal.view"],
};

export function can(roles: readonly AppRole[], capability: Capability): boolean {
  return roles.some((r) => ROLE_CAPABILITIES[r].includes(capability));
}

/** Where a user lands after login. */
export function homePathFor(roles: readonly AppRole[]): "/admin" | "/dashboard" | "/portal" | "/onboarding" {
  if (roles.includes("SUPER_ADMIN")) return "/admin";
  if (roles.some((r) => r === "OWNER" || r === "MANAGER" || r === "STAFF")) return "/dashboard";
  if (roles.includes("TENANT")) return "/portal";
  return "/onboarding";
}
