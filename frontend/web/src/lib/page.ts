import "server-only";
import type { Capability } from "@smarthost/shared";
import { getDataSource } from "@/lib/data";
import { requireAdminUser, requireOwnerUser, requireTenantUser } from "@/lib/auth/session";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function sp(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() !== "" ? s : undefined;
}

export async function ownerContext(capability?: Capability) {
  const user = await requireOwnerUser(capability);
  const ds = await getDataSource();
  return { user, ds, ownerId: user.ownerId };
}

export async function tenantContext() {
  const user = await requireTenantUser();
  const ds = await getDataSource();
  return { user, ds };
}

export async function adminContext() {
  const user = await requireAdminUser();
  const ds = await getDataSource();
  return { user, ds };
}
