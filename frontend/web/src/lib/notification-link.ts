import { notificationTarget, type NotificationScreen } from "@smarthost/shared";

export type ShellArea = "portal" | "dashboard" | "admin";

const DASHBOARD: Record<Exclude<NotificationScreen, "plan_requests">, string> = {
  invoice: "/dashboard/invoices",
  contract: "/dashboard/contracts",
  maintenance: "/dashboard/maintenance",
  viewings: "/dashboard/vacancy",
  tenants: "/dashboard/tenants",
  subscription: "/dashboard/subscription",
  payments: "/dashboard/payments",
  employees: "/dashboard/employees",
  my_account: "/dashboard/account",
  utilities: "/dashboard/utilities",
  verification: "/dashboard/settings#ho-so-xac-minh",
};

/** The page a notification opens in this area, or null when there is nothing to open. */
export function notificationHref(area: ShellArea, n: { type: string; data?: unknown }): string | null {
  const t = notificationTarget(n);
  if (!t) return null;
  // written for platform admins only
  if (t.screen === "plan_requests") return area === "admin" ? "/admin/owners" : null;
  if (area === "admin") return t.screen === "verification" ? "/admin/verifications" : null;
  if (area === "dashboard" && t.screen === "utilities" && t.id) return `${DASHBOARD.utilities}?period=${t.id}`;
  if (area === "dashboard") return t.screen === "invoice" && t.id ? `${DASHBOARD.invoice}/${t.id}` : DASHBOARD[t.screen];
  if (t.screen === "invoice") return t.id ? `/portal/invoices/${t.id}` : "/portal/invoices";
  if (t.screen === "contract") return t.id ? `/portal/contract?c=${t.id}` : "/portal/contract";
  return t.screen === "maintenance" ? "/portal/maintenance" : null;
}
