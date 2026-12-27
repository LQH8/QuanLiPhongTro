/**
 * Trả phòng & người ở ghép — migration 20261226000100.
 *  - moveOutInfo     read-only: what the "Trả phòng" dialog shows (deposit, open debt, last meter values, occupants).
 *  - settleMoveOut   terminate_rental_contract(…, final readings) → the final month's invoice for this contract only
 *                    (draft, owner issues it); when that month was already issued, the units used since its reading go on
 *                    a supplementary draft instead → a settlement summary. The deposit balance is an estimate shown to the
 *                    owner; no money moves here (refunds stay outside the ledger until a refund flow exists).
 *  - addContractTenant / endContractTenant   a roommate moves in / out of an active contract.
 * `ownerId` always comes from the server session; every write is one SECURITY DEFINER function that re-checks access.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, UtilityType } from "@smarthost/types";
import {
  contractTenantChangeSchema,
  terminateContractSchema,
  type ContractTenantChangeInput,
  type TerminateContractInput,
} from "@smarthost/schemas";
import { currentRent } from "@smarthost/shared";
import { fail, fromPostgrestError, ok } from "../errors";
import { generateInvoices, terminateContract } from "./index";
import { createSupplementaryInvoice, moveOutExtraUsage } from "./supplementary";

type Client = SupabaseClient;

const OPEN = ["issued", "partially_paid", "overdue"];

export interface MoveOutInfo {
  contractId: string;
  contractNo: string;
  roomId: string;
  roomCode: string;
  startDate: string;
  endDate: string;
  status: string;
  rentAmount: number;
  depositAmount: number;
  /** days of notice a unilateral end needs (contract.notice_days, Luật Nhà ở 2023 Đ.172 k4) */
  noticeDays: number;
  occupants: Array<{ tenantId: string; fullName: string; phone: string | null; isPrimary: boolean; joinedAt: string }>;
  /** the latest recorded meter value per utility — the move-out value cannot be lower */
  lastReadings: Partial<Record<UtilityType, { period: string; value: number }>>;
  /** issued / partially paid / overdue invoices of this contract */
  open: { count: number; amount: number };
  drafts: number;
}

export async function moveOutInfo(c: Client, ownerId: string, input: { contractId: string }): Promise<ActionResult<MoveOutInfo>> {
  const id = String(input?.contractId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("VALIDATION_ERROR", "Hợp đồng không hợp lệ.");
  const ct = await c.from("rental_contracts").select("*").eq("owner_id", ownerId).eq("id", id).maybeSingle();
  if (ct.error) return fromPostgrestError(ct.error);
  if (!ct.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");
  const contract = ct.data as {
    id: string; contract_no: string; room_id: string; start_date: string; end_date: string; status: string;
    rent_amount: number; next_rent_amount?: number | null; next_rent_from?: string | null; deposit_amount: number;
  };
  const [room, links, invoices, elec, water] = await Promise.all([
    c.from("rooms").select("id, code").eq("owner_id", ownerId).eq("id", contract.room_id).maybeSingle(),
    c.from("contract_tenants").select("tenant_id, is_primary, joined_at, left_at").eq("owner_id", ownerId).eq("contract_id", id),
    c.from("invoices").select("id, status, total_amount, paid_amount").eq("owner_id", ownerId).eq("contract_id", id),
    lastReading(c, ownerId, contract.room_id, "electricity"),
    lastReading(c, ownerId, contract.room_id, "water"),
  ]);
  for (const r of [room, links, invoices]) if (r.error) return fromPostgrestError(r.error);
  const linkRows = (links.data ?? []) as Array<{ tenant_id: string; is_primary: boolean; joined_at: string; left_at: string | null }>;
  const current = linkRows.filter((l) => !l.left_at);
  const people = current.length
    ? await c.from("tenants").select("id, full_name, phone").eq("owner_id", ownerId).in("id", current.map((l) => l.tenant_id))
    : { data: [], error: null };
  if (people.error) return fromPostgrestError(people.error);
  const byId = new Map(((people.data ?? []) as Array<{ id: string; full_name: string; phone: string | null }>).map((p) => [p.id, p]));
  const inv = (invoices.data ?? []) as Array<{ status: string; total_amount: number; paid_amount: number }>;
  const open = inv.filter((i) => OPEN.includes(i.status));
  const lastReadings: MoveOutInfo["lastReadings"] = {};
  if (elec) lastReadings.electricity = elec;
  if (water) lastReadings.water = water;
  return ok({
    contractId: contract.id,
    contractNo: contract.contract_no,
    roomId: contract.room_id,
    roomCode: (room.data as { code?: string } | null)?.code ?? "",
    startDate: contract.start_date,
    endDate: contract.end_date,
    status: contract.status,
    rentAmount: currentRent(contract),
    depositAmount: Number(contract.deposit_amount),
    noticeDays: Number((contract as { notice_days?: number | null }).notice_days ?? 30),
    occupants: current
      .map((l) => ({
        tenantId: l.tenant_id,
        fullName: byId.get(l.tenant_id)?.full_name ?? "Người thuê",
        phone: byId.get(l.tenant_id)?.phone ?? null,
        isPrimary: l.is_primary,
        joinedAt: l.joined_at,
      }))
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.joinedAt.localeCompare(b.joinedAt)),
    lastReadings,
    open: { count: open.length, amount: open.reduce((s, i) => s + Math.max(0, Number(i.total_amount) - Number(i.paid_amount)), 0) },
    drafts: inv.filter((i) => i.status === "draft").length,
  });
}

async function lastReading(c: Client, ownerId: string, roomId: string, type: UtilityType) {
  const r = await c
    .from("utility_readings")
    .select("period, current_value")
    .eq("owner_id", ownerId)
    .eq("room_id", roomId)
    .eq("utility_type", type)
    .order("period", { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = r.data as { period: string; current_value: number } | null;
  return row ? { period: row.period, value: Number(row.current_value) } : null;
}

export interface MoveOutResult {
  contractId: string;
  endDate: string;
  /** the final month's invoice (draft when just created); null when it could not be made */
  finalInvoice: { id: string; created: boolean; totalAmount: number; status: string } | null;
  /** why no final invoice was made (e.g. no electricity price) — the contract is terminated regardless */
  finalInvoiceError: string | null;
  /** the month's invoice was already issued: a draft for the electricity / water used after its reading */
  supplementary: { id: string; totalAmount: number } | null;
  supplementaryError: string | null;
  depositAmount: number;
  /** still owed after move-out: open invoices + this month's drafts */
  owedAmount: number;
  /** deposit − owed: > 0 → refund to the renter, < 0 → still to collect (estimate, nothing is recorded) */
  balance: number;
}

export async function settleMoveOut(c: Client, ownerId: string, input: TerminateContractInput): Promise<ActionResult<MoveOutResult>> {
  const p = terminateContractSchema.safeParse(input);
  if (!p.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of p.error.issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
    return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", fieldErrors);
  }
  const owned = await c.from("rental_contracts").select("id").eq("owner_id", ownerId).eq("id", p.data.contractId).maybeSingle();
  if (owned.error) return fromPostgrestError(owned.error);
  if (!owned.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");

  const t = await terminateContract(c, ownerId, p.data);
  if (!t.ok) return t;

  const ct = await c.from("rental_contracts").select("end_date, deposit_amount").eq("owner_id", ownerId).eq("id", p.data.contractId).maybeSingle();
  if (ct.error || !ct.data) return fromPostgrestError(ct.error);
  const { end_date: endDate, deposit_amount: deposit } = ct.data as { end_date: string; deposit_amount: number };
  const period = `${endDate.slice(0, 7)}-01`;

  let finalInvoiceError: string | null = null;
  const g = await generateInvoices(c, ownerId, { period, contractId: p.data.contractId });
  if (!g.ok) finalInvoiceError = g.error.message;

  let supplementaryError: string | null = null;
  const extra = await moveOutExtraUsage(c, ownerId, { contractId: p.data.contractId, period });
  if (!extra.ok) supplementaryError = extra.error.message;
  else if (extra.data.length > 0) {
    const s = await createSupplementaryInvoice(c, ownerId, { contractId: p.data.contractId, period, includeMeters: true });
    if (!s.ok) supplementaryError = s.error.message;
  }

  // every column: `kind` is missing on a database without 20270104000100
  const invoices = await c.from("invoices").select("*").eq("owner_id", ownerId).eq("contract_id", p.data.contractId);
  if (invoices.error) return fromPostgrestError(invoices.error);
  const rows = (invoices.data ?? []) as Array<{ id: string; period: string; kind?: string; status: string; total_amount: number; paid_amount: number }>;
  const final = rows.find((i) => i.period === period && i.status !== "void" && i.kind !== "supplementary") ?? null;
  const supplementary = rows.find((i) => i.period === period && i.status === "draft" && i.kind === "supplementary") ?? null;
  const owed = rows
    .filter((i) => OPEN.includes(i.status) || (i.status === "draft" && (i.id === final?.id || i.id === supplementary?.id)))
    .reduce((s, i) => s + Math.max(0, Number(i.total_amount) - Number(i.paid_amount)), 0);
  return ok({
    contractId: p.data.contractId,
    endDate,
    finalInvoice: final
      ? { id: final.id, created: g.ok ? g.data.created > 0 : false, totalAmount: Number(final.total_amount), status: final.status }
      : null,
    finalInvoiceError,
    supplementary: supplementary ? { id: supplementary.id, totalAmount: Number(supplementary.total_amount) } : null,
    supplementaryError,
    depositAmount: Number(deposit),
    owedAmount: owed,
    balance: Number(deposit) - owed,
  });
}

type Id = { id: string };

async function tenantChange(
  c: Client,
  ownerId: string,
  fn: "add_contract_tenant" | "end_contract_tenant",
  input: ContractTenantChangeInput,
): Promise<ActionResult<Id>> {
  const p = contractTenantChangeSchema.safeParse(input);
  if (!p.success) return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.");
  const owned = await c.from("rental_contracts").select("id").eq("owner_id", ownerId).eq("id", p.data.contractId).maybeSingle();
  if (owned.error) return fromPostgrestError(owned.error);
  if (!owned.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");
  const args =
    fn === "add_contract_tenant"
      ? { p_contract_id: p.data.contractId, p_tenant_id: p.data.tenantId, p_joined_on: p.data.date }
      : { p_contract_id: p.data.contractId, p_tenant_id: p.data.tenantId, p_left_on: p.data.date };
  const { error } = await c.rpc(fn, args);
  if (error) return fromPostgrestError(error);
  return ok({ id: p.data.contractId });
}

export const addContractTenant = (c: Client, ownerId: string, input: ContractTenantChangeInput) =>
  tenantChange(c, ownerId, "add_contract_tenant", input);
export const endContractTenant = (c: Client, ownerId: string, input: ContractTenantChangeInput) =>
  tenantChange(c, ownerId, "end_contract_tenant", input);
