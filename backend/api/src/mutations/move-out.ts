/**
 * Trả phòng & người ở ghép — migration 20261226000100.
 *  - moveOutInfo     read-only: what the "Trả phòng" dialog shows (deposit, open debt, last meter values, occupants).
 *  - settleMoveOut   terminate_rental_contract(…, final readings) → the final month's invoice for this contract only
 *                    (draft, owner issues it); when that month was already issued, the units used since its reading go on
 *                    a supplementary draft instead → a settlement summary. The deposit balance is an estimate shown to the
 *                    owner; no money moves here (refunds stay outside the ledger until a refund flow exists).
 *  - transferContract  "Chuyển phòng" (20270105000100): transfer_rental_contract, then the old room's final invoice as above.
 *  - addContractTenant / endContractTenant   a roommate moves in / out of an active contract.
 * `ownerId` always comes from the server session; every write is one SECURITY DEFINER function that re-checks access.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, MeterHandover, UtilityReading, UtilityType } from "@smarthost/types";
import {
  contractTenantChangeSchema,
  terminateContractSchema,
  transferContractSchema,
  type ContractTenantChangeInput,
  type TerminateContractInput,
  type TransferContractInput,
} from "@smarthost/schemas";
import { currentRent } from "@smarthost/shared";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";
import { generateInvoices, terminateContract } from "./index";
import { vacantRoomMeter } from "./meter-split";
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
  lastReadings: Partial<Record<UtilityType, { period: string; value: number; /** the value on this renter's move-in report */ movedIn?: boolean }>>;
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
  const [room, links, invoices, elec, water, starts] = await Promise.all([
    c.from("rooms").select("id, code").eq("owner_id", ownerId).eq("id", contract.room_id).maybeSingle(),
    c.from("contract_tenants").select("tenant_id, is_primary, joined_at, left_at").eq("owner_id", ownerId).eq("contract_id", id),
    c.from("invoices").select("id, status, total_amount, paid_amount").eq("owner_id", ownerId).eq("contract_id", id),
    lastReading(c, ownerId, contract.room_id, "electricity"),
    lastReading(c, ownerId, contract.room_id, "water"),
    c.from("meter_handovers").select("*").eq("owner_id", ownerId).eq("contract_id", id),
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
  // a database without meter_handovers has no starting values
  for (const h of (starts.error ? [] : (starts.data ?? [])) as MeterHandover[]) {
    const last = lastReadings[h.utility_type];
    if (h.kind === "move_in" && (!last || Number(h.reading_value) > last.value)) {
      lastReadings[h.utility_type] = { period: h.read_on, value: Number(h.reading_value), movedIn: true };
    }
  }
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
  if (!p.success) return invalid(p.error.issues);
  const owned = await c.from("rental_contracts").select("id").eq("owner_id", ownerId).eq("id", p.data.contractId).maybeSingle();
  if (owned.error) return fromPostgrestError(owned.error);
  if (!owned.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");

  const t = await terminateContract(c, ownerId, p.data);
  if (!t.ok) return t;
  return billEndedContract(c, ownerId, p.data.contractId);
}

const invalid = (issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) => {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
  return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", fieldErrors);
};

/** The contract has just ended: its last month's invoice (or the units used after it was sent) and what is still owed. */
async function billEndedContract(c: Client, ownerId: string, contractId: string): Promise<ActionResult<MoveOutResult>> {
  const ct = await c.from("rental_contracts").select("end_date, deposit_amount").eq("owner_id", ownerId).eq("id", contractId).maybeSingle();
  if (ct.error || !ct.data) return fromPostgrestError(ct.error);
  const { end_date: endDate, deposit_amount: deposit } = ct.data as { end_date: string; deposit_amount: number };
  const period = `${endDate.slice(0, 7)}-01`;

  let finalInvoiceError: string | null = null;
  const g = await generateInvoices(c, ownerId, { period, contractId });
  if (!g.ok) finalInvoiceError = g.error.message;

  let supplementaryError: string | null = null;
  const extra = await moveOutExtraUsage(c, ownerId, { contractId, period });
  if (!extra.ok) supplementaryError = extra.error.message;
  else if (extra.data.length > 0) {
    const s = await createSupplementaryInvoice(c, ownerId, { contractId, period, includeMeters: true });
    if (!s.ok) supplementaryError = s.error.message;
  }

  // every column: `kind` is missing on a database without 20270104000100
  const invoices = await c.from("invoices").select("*").eq("owner_id", ownerId).eq("contract_id", contractId);
  if (invoices.error) return fromPostgrestError(invoices.error);
  const rows = (invoices.data ?? []) as Array<{ id: string; period: string; kind?: string; status: string; total_amount: number; paid_amount: number }>;
  const final = rows.find((i) => i.period === period && i.status !== "void" && i.kind !== "supplementary") ?? null;
  const supplementary = rows.find((i) => i.period === period && i.status === "draft" && i.kind === "supplementary") ?? null;
  const owed = rows
    .filter((i) => OPEN.includes(i.status) || (i.status === "draft" && (i.id === final?.id || i.id === supplementary?.id)))
    .reduce((s, i) => s + Math.max(0, Number(i.total_amount) - Number(i.paid_amount)), 0);
  return ok({
    contractId,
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

export interface TransferResult {
  newContractId: string;
  newContractNo: string;
  newRoomCode: string;
  /** deposit held for the old room, now on the new contract */
  carriedDeposit: number;
  /** still to collect because the new room asks for a larger deposit */
  extraDeposit: number;
  /** the old room's final bill; null when it could not be made (the move itself is done) */
  old: MoveOutResult | null;
  oldError: string | null;
}

/** Moves the renter(s) of a contract to a vacant room; the deposit goes with them, the old room is billed to the day before. */
export async function transferContract(c: Client, ownerId: string, input: TransferContractInput): Promise<ActionResult<TransferResult>> {
  const p = transferContractSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  const d = p.data;
  const [old, room] = await Promise.all([
    c.from("rental_contracts").select("id, deposit_amount").eq("owner_id", ownerId).eq("id", d.contractId).maybeSingle(),
    c.from("rooms").select("id, code").eq("owner_id", ownerId).eq("id", d.newRoomId).maybeSingle(),
  ]);
  if (old.error) return fromPostgrestError(old.error);
  if (room.error) return fromPostgrestError(room.error);
  if (!old.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");
  if (!room.data) return fail("NOT_FOUND", "Không tìm thấy phòng chuyển đến.");
  const toDb = (xs: Array<{ utilityType: UtilityType; value: number }>) => xs.map((x) => ({ utility_type: x.utilityType, value: x.value }));
  const moved = await c.rpc("transfer_rental_contract", {
    p_contract_id: d.contractId,
    p_new_room_id: d.newRoomId,
    p_moved_on: d.movedOn,
    p_end_date: d.endDate,
    p_rent_amount: d.rentAmount,
    p_deposit_amount: d.depositAmount,
    p_final_readings: toDb(d.finalReadings),
    p_start_readings: toDb(d.startReadings),
  });
  if (moved.error) return fromPostgrestError(moved.error);
  const newId = String(moved.data);
  // from here the move is saved: a failure below is reported next to the result, never as "nothing happened"
  const [next, bill] = await Promise.all([
    c.from("rental_contracts").select("contract_no").eq("owner_id", ownerId).eq("id", newId).maybeSingle(),
    billEndedContract(c, ownerId, d.contractId),
  ]);
  const carried = Number((old.data as { deposit_amount: number }).deposit_amount);
  return ok({
    newContractId: newId,
    newContractNo: (next.data as { contract_no?: string } | null)?.contract_no ?? "",
    newRoomCode: (room.data as { code: string }).code,
    carriedDeposit: carried,
    extraDeposit: d.depositAmount - carried,
    old: bill.ok ? bill.data : null,
    oldError: bill.ok ? null : bill.error.message,
  });
}

/**
 * What a room's meters should show on the day someone moves in (default: now), so the landlord only corrects it;
 * missing = never recorded.
 */
export async function roomMeters(c: Client, ownerId: string, input: { roomId: string; movedInOn?: string }): Promise<ActionResult<Partial<Record<UtilityType, number>>>> {
  const id = String(input?.roomId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail("VALIDATION_ERROR", "Phòng không hợp lệ.");
  const day = input.movedInOn ?? "9999-12-31";
  const [readings, handovers] = await Promise.all([
    c.from("utility_readings").select("*").eq("owner_id", ownerId).eq("room_id", id).lt("period", `${day.slice(0, 7)}-01`)
      .order("period", { ascending: false }).limit(24),
    c.from("meter_handovers").select("*").eq("owner_id", ownerId).eq("room_id", id).lte("read_on", day).order("read_on", { ascending: false }).limit(24),
  ]);
  if (readings.error) return fromPostgrestError(readings.error);
  if (handovers.error && !isSchemaMissing(handovers.error)) return fromPostgrestError(handovers.error);
  const out: Partial<Record<UtilityType, number>> = {};
  for (const type of ["electricity", "water"] as const) {
    const v = vacantRoomMeter(type, (readings.data ?? []) as UtilityReading[], (handovers.error ? [] : (handovers.data ?? [])) as MeterHandover[]);
    if (v !== null) out[type] = v;
  }
  return ok(out);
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
