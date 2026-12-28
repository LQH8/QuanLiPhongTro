/**
 * Biên bản bàn giao (nhận / trả phòng) + quyết toán cọc — migration 20261227000100.
 *  - getHandoverBundle       read: contract, room equipment, both reports (with items), the settlement, open debts.
 *  - saveHandoverReport      save_handover_report: create / overwrite a DRAFT (photos are uploaded by the browser first).
 *  - completeHandoverReport  complete_handover_report: both signatures → locked.
 *  - settleDeposit           settle_deposit: the deposit pays open invoices (payments method 'deposit'), then damages.
 *  - previewSettlement       the same money rule, pure, for the screen only — the DB result is the one that counts.
 * `ownerId` always comes from the server session; every write is one SECURITY DEFINER function that re-checks access.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, DepositSettlement, HandoverItem, HandoverReport, RoomAsset, UtilityType } from "@smarthost/types";
import {
  completeHandoverSchema,
  saveHandoverSchema,
  settleDepositSchema,
  type CompleteHandoverInput,
  type SaveHandoverInput,
  type SettleDepositInput,
} from "@smarthost/schemas";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";
import { roomMeters } from "./move-out";

type Client = SupabaseClient;
type Id = { id: string };

const OPEN = ["issued", "partially_paid", "overdue"];
const UUID = /^[0-9a-f-]{36}$/i;

export type HandoverReportView = HandoverReport & { items: HandoverItem[] };

export interface HandoverBundle {
  /** false while migration 20261227000100 is not applied: reads are empty, writes return NOT_CONFIGURED */
  configured: boolean;
  contract: {
    id: string;
    contractNo: string;
    roomId: string;
    roomCode: string;
    status: string;
    depositAmount: number;
    primaryTenantName: string;
    startDate: string;
    /** the renter changed rooms: the deposit is on this contract now, nothing to settle here */
    transferredTo: { contractId: string; contractNo: string } | null;
  };
  /** what the room's meters should show when the renter moves in; missing = never recorded */
  roomMeters: Partial<Record<UtilityType, number>>;
  assets: RoomAsset[];
  moveIn: HandoverReportView | null;
  moveOut: HandoverReportView | null;
  settlement: DepositSettlement | null;
  /** issued / partially paid / overdue invoices with money left, oldest due first (the order settle_deposit pays) */
  openInvoices: Array<{ id: string; invoiceNo: string; dueDate: string | null; remaining: number }>;
  draftInvoices: number;
}

/** Same money rule as settle_deposit, pure (lives in @smarthost/shared so the browser can preview it). */
export { previewSettlement, type SettlementPreview } from "@smarthost/shared";

const validationFail = (issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) => {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
  return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", fieldErrors);
};

type OwnedContract = { id: string; contract_no: string; room_id: string; start_date: string; status: string; deposit_amount: number; primary_tenant_id: string };

async function ownedContract(c: Client, ownerId: string, contractId: string): Promise<ActionResult<OwnedContract>> {
  const r = await c.from("rental_contracts").select("*").eq("owner_id", ownerId).eq("id", contractId).maybeSingle();
  if (r.error) return fromPostgrestError(r.error);
  if (!r.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng hoặc bạn không có quyền.");
  return ok(r.data as OwnedContract);
}

export async function getHandoverBundle(c: Client, ownerId: string, input: { contractId: string }): Promise<ActionResult<HandoverBundle>> {
  const id = String(input?.contractId ?? "");
  if (!UUID.test(id)) return fail("VALIDATION_ERROR", "Hợp đồng không hợp lệ.");
  const owned = await ownedContract(c, ownerId, id);
  if (!owned.ok) return owned;
  const ct = owned.data;

  const [room, tenant, assets, invoices, next, meters] = await Promise.all([
    c.from("rooms").select("id, code").eq("owner_id", ownerId).eq("id", ct.room_id).maybeSingle(),
    c.from("tenants").select("id, full_name").eq("owner_id", ownerId).eq("id", ct.primary_tenant_id).maybeSingle(),
    c.from("room_assets").select("*").eq("owner_id", ownerId).eq("room_id", ct.room_id).order("sort_order"),
    c.from("invoices").select("id, invoice_no, status, due_date, period, total_amount, paid_amount").eq("owner_id", ownerId).eq("contract_id", id),
    // column from 20270105000100: an older database has no room changes
    c.from("rental_contracts").select("id, contract_no").eq("owner_id", ownerId).eq("transferred_from", id).maybeSingle(),
    roomMeters(c, ownerId, { roomId: ct.room_id, movedInOn: ct.start_date }),
  ]);
  for (const r of [room, tenant, invoices]) if (r.error) return fromPostgrestError(r.error);
  // room_assets comes from 20261224000100 — an older database simply has no equipment list
  if (assets.error && !isSchemaMissing(assets.error)) return fromPostgrestError(assets.error);

  let configured = true;
  let reports: HandoverReport[] = [];
  let items: HandoverItem[] = [];
  let settlement: DepositSettlement | null = null;
  const rep = await c.from("handover_reports").select("*").eq("owner_id", ownerId).eq("contract_id", id);
  if (rep.error) {
    if (!isSchemaMissing(rep.error)) return fromPostgrestError(rep.error);
    configured = false;
  } else {
    reports = (rep.data ?? []) as HandoverReport[];
    if (reports.length) {
      const it = await c.from("handover_items").select("*").eq("owner_id", ownerId).in("report_id", reports.map((r) => r.id)).order("sort_order");
      if (it.error) return fromPostgrestError(it.error);
      items = (it.data ?? []) as HandoverItem[];
    }
    const st = await c.from("deposit_settlements").select("*").eq("owner_id", ownerId).eq("contract_id", id).maybeSingle();
    if (st.error) return fromPostgrestError(st.error);
    settlement = (st.data as DepositSettlement | null) ?? null;
  }

  const view = (kind: HandoverReport["kind"]): HandoverReportView | null => {
    const r = reports.find((x) => x.kind === kind);
    return r ? { ...r, items: items.filter((i) => i.report_id === r.id).sort((a, b) => a.sort_order - b.sort_order) } : null;
  };
  type Inv = { id: string; invoice_no: string; status: string; due_date: string | null; period: string; total_amount: number; paid_amount: number };
  const inv = (invoices.data ?? []) as Inv[];
  const openInvoices = inv
    .filter((i) => OPEN.includes(i.status) && Number(i.total_amount) > Number(i.paid_amount))
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || String(a.period ?? "").localeCompare(String(b.period ?? "")))
    .map((i) => ({ id: i.id, invoiceNo: i.invoice_no, dueDate: i.due_date, remaining: Number(i.total_amount) - Number(i.paid_amount) }));

  return ok({
    configured,
    contract: {
      id: ct.id,
      contractNo: ct.contract_no,
      roomId: ct.room_id,
      roomCode: (room.data as { code?: string } | null)?.code ?? "",
      status: ct.status,
      depositAmount: Number(ct.deposit_amount),
      primaryTenantName: (tenant.data as { full_name?: string } | null)?.full_name ?? "Người thuê",
      startDate: ct.start_date,
      transferredTo: next.data
        ? { contractId: (next.data as { id: string }).id, contractNo: (next.data as { contract_no: string }).contract_no }
        : null,
    },
    roomMeters: meters.ok ? meters.data : {},
    assets: assets.error ? [] : ((assets.data ?? []) as RoomAsset[]),
    moveIn: view("move_in"),
    moveOut: view("move_out"),
    settlement,
    openInvoices,
    draftInvoices: inv.filter((i) => i.status === "draft").length,
  });
}

export async function saveHandoverReport(c: Client, ownerId: string, input: SaveHandoverInput): Promise<ActionResult<Id>> {
  const p = saveHandoverSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const owned = await ownedContract(c, ownerId, p.data.contractId);
  if (!owned.ok) return owned;
  const { data, error } = await c.rpc("save_handover_report", {
    p_contract_id: p.data.contractId,
    p_kind: p.data.kind,
    p_note: p.data.note,
    p_items: p.data.items.map((i) => ({
      asset_id: i.assetId ?? null,
      name: i.name,
      quantity: i.quantity,
      condition: i.condition,
      unit_compensation_amount: i.unitCompensationAmount,
      damaged_quantity: i.damagedQuantity,
      // a move-in report never charges anything (the DB stores 0 as well)
      charge_amount: p.data.kind === "move_in" ? 0 : i.chargeAmount,
      note: i.note,
      photo_paths: i.photoPaths,
    })),
    // sent only when used, so saving a report keeps working on a database without 20270105000100
    ...(p.data.kind === "move_in" && p.data.meters
      ? { p_meters: p.data.meters.map((m) => ({ utility_type: m.utilityType, value: m.value })) }
      : {}),
  });
  if (error) return fromPostgrestError(error);
  return ok({ id: String(data) });
}

export async function completeHandoverReport(c: Client, ownerId: string, input: CompleteHandoverInput): Promise<ActionResult<Id>> {
  const p = completeHandoverSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const r = await c.from("handover_reports").select("id").eq("owner_id", ownerId).eq("id", p.data.reportId).maybeSingle();
  if (r.error) return fromPostgrestError(r.error);
  if (!r.data) return fail("NOT_FOUND", "Không tìm thấy biên bản hoặc bạn không có quyền.");
  const own = `${ownerId}/${p.data.reportId}/`;
  if (!p.data.tenantSignaturePath.startsWith(own) || !p.data.ownerSignaturePath.startsWith(own)) {
    return fail("VALIDATION_ERROR", "Chữ ký chưa được tải lên đúng biên bản. Ký lại giúp mình.");
  }
  const { error } = await c.rpc("complete_handover_report", {
    p_report_id: p.data.reportId,
    p_tenant_signed_name: p.data.tenantSignedName,
    p_tenant_signature_path: p.data.tenantSignaturePath,
    p_owner_signature_path: p.data.ownerSignaturePath,
  });
  if (error) return fromPostgrestError(error);
  return ok({ id: p.data.reportId });
}

export async function settleDeposit(c: Client, ownerId: string, input: SettleDepositInput): Promise<ActionResult<DepositSettlement>> {
  const p = settleDepositSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const owned = await ownedContract(c, ownerId, p.data.contractId);
  if (!owned.ok) return owned;
  const { data, error } = await c.rpc("settle_deposit", {
    p_contract_id: p.data.contractId,
    p_refund_method: p.data.refundMethod ?? null,
    p_note: p.data.note,
  });
  if (error) return fromPostgrestError(error);
  return ok(data as DepositSettlement);
}

export interface LandlordContact {
  contractId: string;
  ownerName: string;
  phone: string | null;
}

/** Renter side: name and phone of the landlord of the renter's own contracts (my_landlord_contacts, 20270105000200). */
export async function landlordContacts(c: Client): Promise<ActionResult<LandlordContact[]>> {
  const r = await c.rpc("my_landlord_contacts");
  if (r.error) return isSchemaMissing(r.error) ? ok([]) : fromPostgrestError(r.error);
  return ok(
    ((r.data ?? []) as Array<{ contract_id: string; owner_name: string; phone: string | null }>).map((x) => ({
      contractId: x.contract_id,
      ownerName: x.owner_name,
      phone: x.phone,
    })),
  );
}

export interface TenantHandover {
  contractId: string;
  moveIn: HandoverReportView | null;
  moveOut: HandoverReportView | null;
  settlement: DepositSettlement | null;
}

/**
 * Renter side (TENANT session): the handover reports and settlement of the renter's own contracts. No owner filter —
 * RLS (`private.my_contract_ids()`) decides what is visible; another contract simply returns nothing.
 */
export async function getTenantHandovers(c: Client): Promise<ActionResult<TenantHandover[]>> {
  const rep = await c.from("handover_reports").select("*").order("created_at");
  if (rep.error) return isSchemaMissing(rep.error) ? ok([]) : fromPostgrestError(rep.error);
  const reports = (rep.data ?? []) as HandoverReport[];
  if (!reports.length) return ok([]);
  const contractIds = [...new Set(reports.map((r) => r.contract_id))];
  const [it, st] = await Promise.all([
    c.from("handover_items").select("*").in("report_id", reports.map((r) => r.id)).order("sort_order"),
    c.from("deposit_settlements").select("*").in("contract_id", contractIds),
  ]);
  if (it.error) return fromPostgrestError(it.error);
  if (st.error) return fromPostgrestError(st.error);
  const items = (it.data ?? []) as HandoverItem[];
  const settlements = (st.data ?? []) as DepositSettlement[];
  const view = (contractId: string, kind: HandoverReport["kind"]): HandoverReportView | null => {
    const r = reports.find((x) => x.contract_id === contractId && x.kind === kind);
    return r ? { ...r, items: items.filter((i) => i.report_id === r.id) } : null;
  };
  return ok(
    contractIds.map((id) => ({
      contractId: id,
      moveIn: view(id, "move_in"),
      moveOut: view(id, "move_out"),
      settlement: settlements.find((s) => s.contract_id === id) ?? null,
    })),
  );
}
