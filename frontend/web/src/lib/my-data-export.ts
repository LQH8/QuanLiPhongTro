/**
 * "Tải dữ liệu của tôi" (Luật Bảo vệ dữ liệu cá nhân 91/2025, quyền được truy cập dữ liệu): the renter's own rows as
 * one JSON file. Read through the session client, so RLS decides what is included. The CCCD hash never leaves.
 */
export const MY_TENANT_COLUMNS =
  "id, full_name, phone, email, date_of_birth, gender, id_number_last4, id_consent_at, permanent_address, occupation, emergency_contact_name, emergency_contact_phone, status, residence_registered_on, residence_expires_on, created_at, updated_at";
export const MY_CONTRACT_COLUMNS =
  "id, contract_no, start_date, end_date, rent_amount, next_rent_amount, next_rent_from, prev_rents, deposit_amount, billing_day, payment_due_days, status, terms, notice_days, deposit_refund_days, payment_method, terminated_at, created_at";
export const MY_INVOICE_COLUMNS = "id, contract_id, invoice_no, period, issue_date, due_date, status, subtotal_amount, discount_amount, total_amount, paid_amount, created_at";
export const MY_PAYMENT_COLUMNS = "id, invoice_id, amount, method, status, paid_at, reference, reversed_at";
export const MY_CONSENT_COLUMNS = "id, tenant_id, purpose, content_version, channel, granted_at, withdrawn_at";

type Row = Record<string, unknown>;
const FORBIDDEN_KEYS = ["id_number_hash"];
const clean = (rows: readonly Row[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !FORBIDDEN_KEYS.includes(k))));

export function shapeMyDataExport(input: {
  exportedAt: string;
  tenants: readonly Row[];
  contracts: readonly Row[];
  invoices: readonly Row[];
  payments: readonly Row[];
  consents: readonly Row[];
}) {
  return {
    format: "homi-my-data-v1",
    exported_at: input.exportedAt,
    note: "Dữ liệu cá nhân của bạn trên Homi. CCCD chỉ lưu 4 số cuối; mã đối chiếu không được xuất.",
    profiles: clean(input.tenants),
    contracts: clean(input.contracts),
    invoices: clean(input.invoices),
    payments: clean(input.payments),
    consents: clean(input.consents),
  };
}
