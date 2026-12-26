/**
 * Phụ lục gia hạn / đổi giá thuê (20261228000200, Luật Nhà ở 2023 Đ.170):
 *  - proposeAmendment        owner / manager proposes a new end date (and optionally a new rent from a day)
 *  - respondAmendment        the primary renter accepts or declines in the portal
 *  - confirmPaperAmendment   owner records that the renter signed the paper annex
 *  - cancelAmendment         owner withdraws a proposal still waiting
 * Nothing changes on the contract before acceptance; the database re-checks every caller.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActionResult, ContractAmendment } from "@smarthost/types";
import {
  amendmentIdSchema,
  proposeAmendmentSchema,
  respondAmendmentSchema,
  type ProposeAmendmentInput,
  type RespondAmendmentInput,
} from "@smarthost/schemas";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };

const invalid = (issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) => {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
  return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", fieldErrors);
};
const dbFail = (error: { code?: string; message?: string }) =>
  isSchemaMissing(error) ? fail("NOT_CONFIGURED", "Cơ sở dữ liệu chưa có bản cập nhật phụ lục hợp đồng. Liên hệ quản trị.") : fromPostgrestError(error);

async function call(c: Client, fn: string, args: Record<string, unknown>): Promise<ActionResult<Id>> {
  const r = await c.rpc(fn, args);
  if (r.error) return dbFail(r.error);
  return ok({ id: String(r.data) });
}

export async function proposeAmendment(c: Client, ownerId: string, input: ProposeAmendmentInput): Promise<ActionResult<Id>> {
  void ownerId; // the database derives the owner from the contract and checks the caller's role
  const p = proposeAmendmentSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  return call(c, "propose_contract_amendment", {
    p_contract_id: p.data.contractId,
    p_new_end_date: p.data.newEndDate,
    p_new_rent_amount: p.data.newRentAmount ?? null,
    p_rent_from: p.data.newRentAmount === undefined ? null : (p.data.rentFrom ?? null),
    p_note: p.data.note ?? null,
  });
}

export async function respondAmendment(c: Client, input: RespondAmendmentInput): Promise<ActionResult<Id>> {
  const p = respondAmendmentSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  return call(c, "respond_contract_amendment", { p_amendment_id: p.data.amendmentId, p_accept: p.data.accept });
}

export async function confirmPaperAmendment(c: Client, ownerId: string, input: { amendmentId: string }): Promise<ActionResult<Id>> {
  void ownerId;
  const p = amendmentIdSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  return call(c, "confirm_paper_amendment", { p_amendment_id: p.data.amendmentId });
}

export async function cancelAmendment(c: Client, ownerId: string, input: { amendmentId: string }): Promise<ActionResult<Id>> {
  void ownerId;
  const p = amendmentIdSchema.safeParse(input);
  if (!p.success) return invalid(p.error.issues);
  return call(c, "cancel_contract_amendment", { p_amendment_id: p.data.amendmentId });
}

/** Annexes of these contracts, newest first (RLS limits them to the caller's). No table yet = none. */
export async function listContractAmendments(c: Client, contractIds: string[]): Promise<ActionResult<ContractAmendment[]>> {
  if (contractIds.length === 0) return ok([]);
  const r = await c.from("contract_amendments").select("*").in("contract_id", contractIds).order("created_at", { ascending: false });
  if (r.error) return isSchemaMissing(r.error) ? ok([]) : fromPostgrestError(r.error);
  return ok((r.data ?? []) as ContractAmendment[]);
}
