/**
 * Where a notification leads. Types are written by the database functions (`invoice_issued`, `contract_amendment_proposed`…);
 * each app maps the screen to its own route. null = nothing to open.
 */
export type NotificationScreen = "invoice" | "contract" | "maintenance" | "viewings" | "tenants" | "subscription" | "payments" | "plan_requests" | "employees" | "my_account" | "utilities" | "verification";
export interface NotificationTarget {
  screen: NotificationScreen;
  /** invoice or contract id, or the period (YYYY-MM-01) of meter readings, when the notification carries one */
  id: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function notificationTarget(n: { type: string; data?: unknown }): NotificationTarget | null {
  const data = (n.data && typeof n.data === "object" ? n.data : {}) as Record<string, unknown>;
  const idOf = (key: string) => (typeof data[key] === "string" && UUID.test(data[key]) ? data[key] : null);
  const is = (...prefixes: string[]) => prefixes.some((p) => n.type.startsWith(p));
  if (is("invoice", "payment", "owner_payment")) return { screen: "invoice", id: idOf("invoiceId") };
  if (is("contract", "handover", "deposit")) return { screen: "contract", id: idOf("contractId") };
  if (is("maintenance")) return { screen: "maintenance", id: null };
  if (is("verification")) return { screen: "verification", id: null };
  if (is("viewing")) return { screen: "viewings", id: null };
  if (is("consent")) return { screen: "tenants", id: null };
  if (is("readings_waiting")) {
    const period = data["period"];
    return { screen: "utilities", id: typeof period === "string" && /^\d{4}-\d{2}-01$/.test(period) ? period : null };
  }
  if (is("transfer_needs_match")) return { screen: "payments", id: null };
  if (is("plan_change")) return { screen: "plan_requests", id: null };
  if (is("employee_joined")) return { screen: "employees", id: null };
  if (is("employee_updated")) return { screen: "my_account", id: null };
  if (is("subscription")) return { screen: "subscription", id: null };
  return null;
}
