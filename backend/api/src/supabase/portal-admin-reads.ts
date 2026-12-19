/**
 * Supabase reads for the renter portal (contract requests) and the platform admin (Homi revenue, all plans, monitoring).
 * Spread into SupabaseDataSource. RLS scopes every query to the caller; owner/user filters are explicit as well.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ContractRequest,
  ContractRequestListItem,
  ContractRequestStatus,
  PlatformRevenue,
  RentalContract,
  Room,
  SmartHostDataSource,
  Subscription,
  SubscriptionPlan,
  SystemMonitoring,
  Tenant,
} from "@smarthost/types";
import { computePlatformRevenue, estimateAiCostAmount } from "@smarthost/shared";
import { byId, manyAll, manyAllIn, maybeOne, num } from "./query";

type Reads = Pick<
  SmartHostDataSource,
  "listContractRequests" | "listTenantContractRequests" | "getPlatformRevenue" | "listAllSubscriptionPlans" | "getSystemMonitoring"
>;

function normPlan(p: SubscriptionPlan): SubscriptionPlan {
  return { ...p, price_monthly_amount: num(p.price_monthly_amount), price_yearly_amount: num(p.price_yearly_amount) };
}

export function portalAdminReads(db: SupabaseClient): Reads {
  const allPlans = async () =>
    (await manyAll<SubscriptionPlan>(() => db.from("subscription_plans").select("*").order("sort_order").order("id"), "gói dịch vụ")).map(normPlan);

  return {
    async listContractRequests(ownerId, filters?: { status?: ContractRequestStatus }): Promise<ContractRequestListItem[]> {
      const rows = await manyAll<ContractRequest>(() => {
        let q = db.from("contract_requests").select("*").eq("owner_id", ownerId);
        if (filters?.status) q = q.eq("status", filters.status);
        return q.order("created_at", { ascending: false }).order("id");
      }, "yêu cầu hợp đồng");
      if (rows.length === 0) return [];
      const contracts = await manyAllIn<Pick<RentalContract, "id" | "contract_no" | "room_id" | "end_date">>(
        rows.map((r) => r.contract_id),
        (chunk) => db.from("rental_contracts").select("id, contract_no, room_id, end_date").eq("owner_id", ownerId).in("id", chunk).order("id"),
        "hợp đồng",
      );
      const [rooms, tenants] = await Promise.all([
        manyAllIn<Pick<Room, "id" | "code">>(
          contracts.map((c) => c.room_id),
          (chunk) => db.from("rooms").select("id, code").eq("owner_id", ownerId).in("id", chunk).order("id"),
          "phòng",
        ),
        manyAllIn<Pick<Tenant, "id" | "full_name">>(
          rows.map((r) => r.tenant_id),
          (chunk) => db.from("tenants").select("id, full_name").eq("owner_id", ownerId).in("id", chunk).order("id"),
          "người thuê",
        ),
      ]);
      const cMap = byId(contracts);
      const rMap = byId(rooms);
      const tMap = byId(tenants);
      return rows.map((r) => {
        const c = cMap.get(r.contract_id);
        return {
          ...r,
          contractNo: c?.contract_no ?? "",
          roomCode: c ? (rMap.get(c.room_id)?.code ?? "") : "",
          tenantName: tMap.get(r.tenant_id)?.full_name ?? "",
          contractEndDate: c?.end_date ?? r.desired_date,
        };
      });
    },

    async listTenantContractRequests(userId) {
      const tenants = await manyAll<Pick<Tenant, "id">>(() => db.from("tenants").select("id").eq("user_id", userId).order("id"), "người thuê");
      if (tenants.length === 0) return [];
      return (
        await manyAllIn<ContractRequest>(
          tenants.map((t) => t.id),
          (chunk) => db.from("contract_requests").select("*").in("tenant_id", chunk).order("id"),
          "yêu cầu hợp đồng",
        )
      ).sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
    },

    // SUPER_ADMIN: subscriptions_select / plans select policies allow the platform admin to read every row.
    async getPlatformRevenue(): Promise<PlatformRevenue> {
      const [subs, plans] = await Promise.all([
        manyAll<Pick<Subscription, "id" | "plan_id" | "status" | "current_period_start" | "current_period_end">>(
          () =>
            db
              .from("subscriptions")
              .select("id, plan_id, status, current_period_start, current_period_end")
              .in("status", ["trialing", "active", "past_due"])
              .order("id"),
          "thuê bao",
        ),
        allPlans(),
      ]);
      return computePlatformRevenue(subs, plans);
    },

    async listAllSubscriptionPlans() {
      return allPlans();
    },

    async getSystemMonitoring(filters?: { days?: number }): Promise<SystemMonitoring> {
      const days = Math.min(Math.max(filters?.days ?? 7, 1), 90);
      const raw = await maybeOne<Omit<SystemMonitoring, "ai"> & { ai: Omit<SystemMonitoring["ai"], "estimatedCostAmount"> }>(
        db.rpc("admin_system_monitoring", { p_days: days }),
        "giám sát hệ thống",
      );
      if (!raw) throw new Error("Không tải được dữ liệu giám sát.");
      const tokensIn = num(raw.ai.tokensIn);
      const tokensOut = num(raw.ai.tokensOut);
      return {
        ...raw,
        webhooks: {
          byStatus: Object.fromEntries(Object.entries(raw.webhooks.byStatus ?? {}).map(([k, v]) => [k, num(v)])),
          withError: num(raw.webhooks.withError),
          problems: (raw.webhooks.problems ?? []).map((p) => ({ ...p, amount: num(p.amount) })),
        },
        ai: {
          ...raw.ai,
          conversations: num(raw.ai.conversations),
          userMessages: num(raw.ai.userMessages),
          assistantMessages: num(raw.ai.assistantMessages),
          activeOwners: num(raw.ai.activeOwners),
          tokensIn,
          tokensOut,
          byDay: (raw.ai.byDay ?? []).map((d) => ({ day: d.day, messages: num(d.messages), tokensIn: num(d.tokensIn), tokensOut: num(d.tokensOut) })),
          estimatedCostAmount: estimateAiCostAmount(tokensIn, tokensOut),
        },
        cron: { latest: raw.cron.latest ?? [], failures: raw.cron.failures ?? [], runs: num(raw.cron.runs) },
      };
    },
  };
}
