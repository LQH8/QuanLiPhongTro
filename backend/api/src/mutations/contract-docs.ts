/**
 * Văn bản hợp đồng + chữ ký — migration 20261228000100 (spec 2026-12-25-contract-legal-compliance-design.md D1–D4).
 *  - collectContractDocInput  read every record the document prints (contract, parties, room, money) for one contract.
 *  - issueContractDocument    refuse while a legally required item is missing, else build + issue_contract_document.
 *  - getContractDocuments     documents with their signatures (RLS: the owner side or a renter on the contract).
 *  - signContractDocument     sign_contract_document: landlord in app / renter in the portal.
 *  - recordPaperSignature     record_paper_signature: the printed copy was signed (optional scan).
 *  - updateOwnerProfile       the landlord's name / phone / address printed on contracts.
 *  - updateMyProfile          a manager's or staff member's own name / phone.
 * `ownerId` always comes from the server session; writes are SECURITY DEFINER functions that re-check access.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActionResult,
  ContractDocument,
  ContractDocumentView,
  ContractSignature,
  RentPaymentMethod,
  UtilityRate,
} from "@smarthost/types";
import {
  issueContractDocumentSchema,
  myProfileSchema,
  ownerProfileSchema,
  paperSignatureSchema,
  signContractDocumentSchema,
  type IssueContractDocumentInput,
  type MyProfileInput,
  type OwnerProfileInput,
  type PaperSignatureInput,
  type SignContractDocumentInput,
} from "@smarthost/schemas";
import {
  buildContractDocument,
  contractDocumentGaps,
  formatNumber,
  ROOM_ASSET_CONDITION,
  todayVN,
  UTILITY_LABEL,
  type ContractDocInput,
  currentRent,
} from "@smarthost/shared";
import { fail, fromPostgrestError, isSchemaMissing, ok } from "../errors";

type Client = SupabaseClient;
type Id = { id: string };

const validationFail = (issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) => {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) (fieldErrors[issue.path.map(String).join(".") || "_form"] ??= []).push(issue.message);
  return fail("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", fieldErrors);
};
const notConfigured = () => fail("NOT_CONFIGURED", "Cơ sở dữ liệu chưa có bản cập nhật văn bản hợp đồng. Liên hệ quản trị.");
const dbFail = (error: { code?: string; message?: string }) => (isSchemaMissing(error) ? notConfigured() : fromPostgrestError(error));

/** The rate in force for that period: this property's own rate first, else the owner-wide default. */
function rateFor(rates: UtilityRate[], propertyId: string, type: "electricity" | "water", period: string): UtilityRate | undefined {
  const valid = rates
    .filter((r) => r.utility_type === type && r.effective_from <= period && (!r.effective_to || r.effective_to > period))
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return valid.find((r) => r.property_id === propertyId) ?? valid.find((r) => r.property_id === null);
}

/** "3.500 đ/kWh" · "bậc thang: 0–50 kWh 1.984 đ; từ 50 kWh 2.050 đ" · a sentence when no rate is set. */
export function rateText(rate: UtilityRate | undefined, type: "electricity" | "water"): string {
  const unit = UTILITY_LABEL[type].unit;
  if (!rate) return "theo đơn giá ghi trên phiếu báo hằng tháng";
  if (rate.pricing_model === "flat" && rate.unit_price_amount !== null) return `${formatNumber(rate.unit_price_amount)} đ/${unit}`;
  const tiers = rate.tiers ?? [];
  if (!tiers.length) return "theo đơn giá ghi trên phiếu báo hằng tháng";
  return `bậc thang: ${tiers
    .map((t) => (t.to === null ? `từ ${formatNumber(t.from)} ${unit} ${formatNumber(t.unit_price_amount)} đ` : `${formatNumber(t.from)}–${formatNumber(t.to)} ${unit} ${formatNumber(t.unit_price_amount)} đ`))
    .join("; ")}`;
}

type Row = Record<string, unknown>;

export async function collectContractDocInput(c: Client, ownerId: string, contractId: string, issuedOn: string): Promise<ActionResult<ContractDocInput>> {
  const k = await c
    .from("rental_contracts")
    .select("id, contract_no, room_id, start_date, end_date, rent_amount, next_rent_amount, next_rent_from, deposit_amount, billing_day, payment_due_days, terms, deposit_refund_days, notice_days, payment_method")
    .eq("owner_id", ownerId)
    .eq("id", contractId)
    .maybeSingle();
  if (k.error) return dbFail(k.error);
  if (!k.data) return fail("NOT_FOUND", "Không tìm thấy hợp đồng.");
  const contract = k.data as Row;
  const roomR = await c.from("rooms").select("id, code, area_m2, max_occupants, property_id, building_id, floor_id").eq("owner_id", ownerId).eq("id", String(contract.room_id)).maybeSingle();
  if (roomR.error || !roomR.data) return roomR.error ? dbFail(roomR.error) : fail("NOT_FOUND", "Không tìm thấy phòng.");
  const room = roomR.data as Row;
  const period = `${(String(contract.start_date) > issuedOn ? String(contract.start_date) : issuedOn).slice(0, 7)}-01`;

  const [prop, bld, flr, links, profile, assets, rates, roomSvc, bank] = await Promise.all([
    c.from("properties").select("name, address, ward, district, province").eq("owner_id", ownerId).eq("id", String(room.property_id)).maybeSingle(),
    c.from("buildings").select("name").eq("owner_id", ownerId).eq("id", String(room.building_id)).maybeSingle(),
    room.floor_id ? c.from("floors").select("name").eq("owner_id", ownerId).eq("id", String(room.floor_id)).maybeSingle() : Promise.resolve({ data: null, error: null }),
    c.from("contract_tenants").select("tenant_id, is_primary, left_at").eq("owner_id", ownerId).eq("contract_id", contractId),
    c.from("profiles").select("full_name, phone, address").eq("id", ownerId).maybeSingle(),
    c.from("room_assets").select("name, quantity, condition, sort_order").eq("owner_id", ownerId).eq("room_id", String(room.id)).order("sort_order"),
    c.from("utility_rates").select("*").eq("owner_id", ownerId),
    c.from("room_services").select("service_id, unit_price_amount, quantity, is_active").eq("owner_id", ownerId).eq("room_id", String(room.id)),
    c.from("bank_accounts").select("bank_name, account_number, account_name, is_default").eq("owner_id", ownerId).eq("is_default", true).limit(1),
  ]);
  for (const r of [prop, bld, flr, links, profile, assets, rates, roomSvc, bank]) if (r.error) return dbFail(r.error);
  const property = prop.data as Row | null;
  if (!property) return fail("NOT_FOUND", "Không tìm thấy khu trọ của phòng.");

  const current = ((links.data ?? []) as Row[]).filter((l) => !l.left_at);
  const tenantRows = current.length
    ? await c.from("tenants").select("id, full_name, phone, permanent_address, date_of_birth, id_number_last4").eq("owner_id", ownerId).in("id", current.map((l) => String(l.tenant_id)))
    : { data: [], error: null };
  if (tenantRows.error) return dbFail(tenantRows.error);
  const primary = new Set(current.filter((l) => l.is_primary).map((l) => String(l.tenant_id)));

  const svcLinks = ((roomSvc.data ?? []) as Row[]).filter((s) => s.is_active);
  const svcRows = svcLinks.length
    ? await c.from("services").select("id, name, unit_price_amount, pricing_type, is_active").eq("owner_id", ownerId).in("id", svcLinks.map((s) => String(s.service_id)))
    : { data: [], error: null };
  if (svcRows.error) return dbFail(svcRows.error);
  const services = svcLinks
    .map((l) => {
      const svc = ((svcRows.data ?? []) as Row[]).find((s) => s.id === l.service_id && s.is_active);
      if (!svc) return null;
      const each = Number(l.unit_price_amount ?? svc.unit_price_amount);
      return { name: svc.pricing_type === "per_person" ? `${String(svc.name)} (mỗi người)` : String(svc.name), amount: each * Number(l.quantity ?? 1) };
    })
    .filter((x): x is { name: string; amount: number } => x !== null);

  const owner = (profile.data ?? {}) as Row;
  const acct = ((bank.data ?? []) as Row[])[0];
  const allRates = (rates.data ?? []) as UtilityRate[];
  const propertyId = String(room.property_id);
  const addr = [property.address, property.ward, property.district].filter((x) => typeof x === "string" && x.trim()).join(", ");

  return ok({
    issuedOn,
    contract: {
      contractNo: String(contract.contract_no),
      startDate: String(contract.start_date),
      endDate: String(contract.end_date),
      rentAmount: currentRent(contract as Parameters<typeof currentRent>[0], issuedOn),
      depositAmount: Number(contract.deposit_amount),
      billingDay: Number(contract.billing_day),
      paymentDueDays: Number(contract.payment_due_days),
      depositRefundDays: Number(contract.deposit_refund_days ?? 30),
      noticeDays: Number(contract.notice_days ?? 30),
      paymentMethod: (contract.payment_method ?? "bank_transfer") as RentPaymentMethod,
      terms: (contract.terms as string | null) ?? null,
    },
    landlord: { fullName: String(owner.full_name ?? "").trim() || "Bên cho thuê", address: (owner.address as string | null) ?? null, phone: (owner.phone as string | null) ?? null },
    tenants: ((tenantRows.data ?? []) as Row[])
      .map((t) => ({
        fullName: String(t.full_name),
        address: (t.permanent_address as string | null) ?? null,
        phone: (t.phone as string | null) ?? null,
        dateOfBirth: (t.date_of_birth as string | null) ?? null,
        idLast4: (t.id_number_last4 as string | null) ?? null,
        isPrimary: primary.has(String(t.id)),
      }))
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.fullName.localeCompare(b.fullName, "vi")),
    premises: {
      propertyName: String(property.name),
      address: addr,
      province: (property.province as string | null) ?? null,
      buildingName: String((bld.data as Row | null)?.name ?? ""),
      floorName: ((flr.data as Row | null)?.name as string | undefined) ?? null,
      roomCode: String(room.code),
      areaM2: room.area_m2 === null || room.area_m2 === undefined ? null : Number(room.area_m2),
      maxOccupants: Number(room.max_occupants ?? 1),
      assets: ((assets.data ?? []) as Row[]).map((a) => ({
        name: String(a.name),
        quantity: Number(a.quantity),
        condition: ROOM_ASSET_CONDITION[a.condition as keyof typeof ROOM_ASSET_CONDITION]?.label ?? String(a.condition),
      })),
    },
    money: {
      bank: acct ? { bankName: String(acct.bank_name), accountNumber: String(acct.account_number), accountName: String(acct.account_name) } : null,
      electricity: rateText(rateFor(allRates, propertyId, "electricity", period), "electricity"),
      water: rateText(rateFor(allRates, propertyId, "water", period), "water"),
      services,
    },
  });
}

export async function issueContractDocument(c: Client, ownerId: string, input: IssueContractDocumentInput): Promise<ActionResult<Id>> {
  const p = issueContractDocumentSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const collected = await collectContractDocInput(c, ownerId, p.data.contractId, todayVN());
  if (!collected.ok) return collected;
  const gaps = contractDocumentGaps(collected.data);
  if (gaps.length) {
    return fail("VALIDATION_ERROR", `Hợp đồng còn thiếu thông tin bắt buộc: ${gaps.join(", ")}.`, { _form: gaps });
  }
  const content = buildContractDocument(collected.data);
  const r = await c.rpc("issue_contract_document", { p_contract_id: p.data.contractId, p_kind: "contract", p_content: content });
  if (r.error) return dbFail(r.error);
  return ok({ id: String(r.data) });
}

/** Every document of one contract, newest first, with its signatures. Empty when the migration is not applied. */
export async function getContractDocuments(c: Client, contractId: string): Promise<ActionResult<ContractDocumentView[]>> {
  const [docs, sigs, k] = await Promise.all([
    c.from("contract_documents").select("*").eq("contract_id", contractId).order("version", { ascending: false }),
    c.from("contract_signatures").select("*").eq("contract_id", contractId),
    c.from("rental_contracts").select("primary_tenant_id").eq("id", contractId).maybeSingle(),
  ]);
  if (docs.error) return isSchemaMissing(docs.error) ? ok([]) : fromPostgrestError(docs.error);
  if (sigs.error) return isSchemaMissing(sigs.error) ? ok([]) : fromPostgrestError(sigs.error);
  if (k.error) return fromPostgrestError(k.error);
  const primary = (k.data as Row | null)?.primary_tenant_id as string | undefined;
  const signatures = (sigs.data ?? []) as ContractSignature[];
  return ok(
    ((docs.data ?? []) as ContractDocument[]).map((d) => {
      const mine = signatures.filter((s) => s.document_id === d.id).sort((a, b) => a.signed_at.localeCompare(b.signed_at));
      return {
        id: d.id,
        contractId: d.contract_id,
        version: d.version,
        kind: d.kind,
        content: d.content,
        contentHash: d.content_hash,
        createdAt: d.created_at,
        signatures: mine.map((s) => ({
          id: s.id,
          party: s.party,
          tenantId: s.tenant_id,
          signerName: s.signer_name,
          method: s.method,
          signedAt: s.signed_at,
          documentHash: s.document_hash,
          evidencePath: s.evidence_path,
        })),
        fullySigned: mine.some((s) => s.party === "owner") && mine.some((s) => s.party === "tenant" && s.tenant_id === primary),
      };
    }),
  );
}

export async function signContractDocument(c: Client, input: SignContractDocumentInput): Promise<ActionResult<Id>> {
  const p = signContractDocumentSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const r = await c.rpc("sign_contract_document", { p_document_id: p.data.documentId });
  if (r.error) return dbFail(r.error);
  return ok({ id: String(r.data) });
}

export async function recordPaperSignature(c: Client, ownerId: string, input: PaperSignatureInput): Promise<ActionResult<Id>> {
  const p = paperSignatureSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  // the scan must sit in this owner's folder (the database re-checks the contract segment)
  if (p.data.evidencePath && !p.data.evidencePath.startsWith(`${ownerId}/`)) {
    return fail("VALIDATION_ERROR", "Ảnh bản ký không hợp lệ.", { evidencePath: ["Ảnh không thuộc hợp đồng này."] });
  }
  const r = await c.rpc("record_paper_signature", {
    p_document_id: p.data.documentId,
    p_party: p.data.party,
    p_tenant_id: p.data.tenantId ?? null,
    p_evidence_path: p.data.evidencePath ?? null,
  });
  if (r.error) return dbFail(r.error);
  return ok({ id: String(r.data) });
}

export async function updateMyProfile(c: Client, userId: string, input: MyProfileInput): Promise<ActionResult<Id>> {
  const p = myProfileSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const r = await c.from("profiles").update({ full_name: p.data.fullName, phone: p.data.phone }).eq("id", userId).select("id").single();
  if (r.error) return dbFail(r.error);
  return ok({ id: String((r.data as Row).id) });
}

export async function updateOwnerProfile(c: Client, userId: string, input: OwnerProfileInput): Promise<ActionResult<Id>> {
  const p = ownerProfileSchema.safeParse(input);
  if (!p.success) return validationFail(p.error.issues);
  const r = await c
    .from("profiles")
    .update({ full_name: p.data.fullName, phone: p.data.phone ?? null, address: p.data.address })
    .eq("id", userId)
    .select("id")
    .single();
  if (r.error) return dbFail(r.error);
  return ok({ id: String((r.data as Row).id) });
}
