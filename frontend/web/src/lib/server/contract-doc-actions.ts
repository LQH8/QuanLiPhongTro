"use server";

/**
 * Văn bản hợp đồng + chữ ký (20261228000100). Writes through guardedAction (session, capability, Zod, demo read-only);
 * the landlord side needs contract.manage + an owner context, the renter signs only their own contract (the database
 * re-checks both). Reads use the session client, so RLS decides what a caller can see.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, mutations, ok } from "@smarthost/api-client";
import {
  amendmentIdSchema,
  issueContractDocumentSchema,
  myProfileSchema,
  ownerProfileSchema,
  paperSignatureSchema,
  proposeAmendmentSchema,
  respondAmendmentSchema,
  signContractDocumentSchema,
} from "@smarthost/schemas";
import { can } from "@smarthost/shared";
import type { ActionResult, ContractDocumentView } from "@smarthost/types";
import { getSessionUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { guardedAction, requireOwnerId } from "./action";

const PATHS = ["/dashboard/contracts", "/portal/contract", "/portal"];
const revalidate = <T,>(r: ActionResult<T>): ActionResult<T> => {
  if (r.ok) PATHS.forEach((p) => revalidatePath(p));
  return r;
};
const ownerSide = (u: { roles: readonly string[]; ownerId: string | null }) => can(u.roles as Parameters<typeof can>[0], "contract.manage") && !!u.ownerId;

/** Documents of one contract for the dialog / portal. Demo: none (nothing is ever issued in demo). */
export async function contractDocumentsAction(input: unknown): Promise<ActionResult<ContractDocumentView[]>> {
  const user = await getSessionUser();
  if (!user) return fail("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  const parsed = z.object({ contractId: z.uuid() }).safeParse(input);
  if (!parsed.success) return fail("VALIDATION_ERROR", "Hợp đồng không hợp lệ.");
  if (!ownerSide(user) && !user.roles.includes("TENANT")) return fail("FORBIDDEN", "Bạn không có quyền xem hợp đồng này.");
  if (isDemoMode()) return ok([]);
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail("NOT_CONFIGURED", "Hệ thống chưa kết nối cơ sở dữ liệu.");
  return mutations.getContractDocuments(supabase, parsed.data.contractId);
}

export async function issueContractDocumentAction(input: unknown) {
  return guardedAction({ capability: (u) => ownerSide(u), schema: issueContractDocumentSchema, input }, async ({ user, supabase }, data) =>
    revalidate(await mutations.issueContractDocument(supabase, requireOwnerId(user), data)),
  );
}

/** Landlord (in app) or renter (portal) signs with their own account. */
export async function signContractDocumentAction(input: unknown) {
  return guardedAction(
    { capability: (u) => ownerSide(u) || u.roles.includes("TENANT"), schema: signContractDocumentSchema, input },
    async ({ supabase }, data) => revalidate(await mutations.signContractDocument(supabase, data)),
  );
}

export async function recordPaperSignatureAction(input: unknown) {
  return guardedAction({ capability: (u) => ownerSide(u), schema: paperSignatureSchema, input }, async ({ user, supabase }, data) =>
    revalidate(await mutations.recordPaperSignature(supabase, requireOwnerId(user), data)),
  );
}

/** The landlord's own name / phone / address printed on contracts. */
export async function updateOwnerProfileAction(input: unknown) {
  return guardedAction({ capability: (u) => u.roles.includes("OWNER"), schema: ownerProfileSchema, input }, async ({ user, supabase }, data) => {
    const r = await mutations.updateOwnerProfile(supabase, user.id, data);
    if (r.ok) revalidatePath("/dashboard", "layout"); // the name is in the header too
    return r;
  });
}

/** A manager or staff member edits their own name / phone; the landlord's list follows (20270106000200). */
export async function updateMyProfileAction(input: unknown) {
  return guardedAction({ capability: (u) => u.roles.includes("MANAGER") || u.roles.includes("STAFF"), schema: myProfileSchema, input }, async ({ user, supabase }, data) => {
    const r = await mutations.updateMyProfile(supabase, user.id, data);
    if (r.ok) revalidatePath("/dashboard", "layout");
    return r;
  });
}

// ── Phụ lục gia hạn (20261228000200) ───────────────────────────────────────
const AMEND_PATHS = ["/dashboard/contracts", "/dashboard", "/portal/contract", "/portal"];
const amendRevalidate = <T,>(r: ActionResult<T>): ActionResult<T> => {
  if (r.ok) AMEND_PATHS.forEach((p) => revalidatePath(p));
  return r;
};

/** Owner / manager proposes the annex; the renter accepts it in the portal (or the owner confirms a paper copy). */
export async function proposeAmendmentAction(input: unknown) {
  return guardedAction({ capability: (u) => ownerSide(u), schema: proposeAmendmentSchema, input }, async ({ user, supabase }, data) =>
    amendRevalidate(await mutations.proposeAmendment(supabase, requireOwnerId(user), data)),
  );
}

export async function respondAmendmentAction(input: unknown) {
  return guardedAction({ capability: (u) => u.roles.includes("TENANT"), schema: respondAmendmentSchema, input }, async ({ supabase }, data) =>
    amendRevalidate(await mutations.respondAmendment(supabase, data)),
  );
}

export async function confirmPaperAmendmentAction(input: unknown) {
  return guardedAction({ capability: (u) => ownerSide(u), schema: amendmentIdSchema, input }, async ({ user, supabase }, data) =>
    amendRevalidate(await mutations.confirmPaperAmendment(supabase, requireOwnerId(user), data)),
  );
}

export async function cancelAmendmentAction(input: unknown) {
  return guardedAction({ capability: (u) => ownerSide(u), schema: amendmentIdSchema, input }, async ({ user, supabase }, data) =>
    amendRevalidate(await mutations.cancelAmendment(supabase, requireOwnerId(user), data)),
  );
}

// ── quyền dữ liệu của người thuê (Luật BVDLCN 91/2025, 20261228000300) ──
const PRIVACY_PATHS = ["/portal/profile", "/dashboard/tenants"];
const privacyRevalidate = <T,>(r: ActionResult<T>): ActionResult<T> => {
  if (r.ok) PRIVACY_PATHS.forEach((p) => revalidatePath(p));
  return r;
};
const tenantOnly = (u: { roles: readonly string[] }) => u.roles.includes("TENANT");

export async function grantMyIdConsentAction() {
  return guardedAction({ capability: tenantOnly, schema: z.object({}), input: {} }, async ({ supabase }) =>
    privacyRevalidate(await mutations.grantMyIdConsent(supabase)),
  );
}

export async function withdrawMyIdConsentAction() {
  return guardedAction({ capability: tenantOnly, schema: z.object({}), input: {} }, async ({ supabase }) =>
    privacyRevalidate(await mutations.withdrawMyIdConsent(supabase)),
  );
}
