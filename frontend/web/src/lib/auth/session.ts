import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { AppRole, SessionUser, Workplace } from "@smarthost/types";
import { APP_ROLES } from "@smarthost/types";
import { can, homePathFor, type Capability } from "@smarthost/shared";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEMO_ROLE_COOKIE, demoSessionUser, isDemoRole } from "./demo";
import { parseWorkplaces, pickWorkplace, WORKPLACE_COOKIE } from "./workplace";

/**
 * Resolve the signed-in user (request-scoped). ownerId is derived here from the DB/session —
 * it is never accepted from forms, URLs or request bodies.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  if (isDemoMode()) {
    const role = (await cookies()).get(DEMO_ROLE_COOKIE)?.value;
    return isDemoRole(role) ? demoSessionUser(role) : null;
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return null;

  const [profileRes, rolesRes, employeeRes, lockRes, workplacesRes] = await Promise.all([
    supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    // Deterministic owner context (SEC-001): earliest ACCEPTED employment. joined_at is set only when the user
    // accepts an invitation (DB function), so a later invitation can never take over the session.
    supabase.from("employees").select("owner_id, role").eq("user_id", user.id).eq("status", "active")
      .order("joined_at", { ascending: true, nullsFirst: false }).order("id", { ascending: true }).limit(1).maybeSingle(),
    // Owner context locked by a platform admin (own OWNER account, or the employer). The DB already denies every
    // owner-side read/write for a locked owner (access helpers, 20261216000700); the session mirrors it for the UI.
    supabase.rpc("my_account_lock").maybeSingle(),
    // Every landlord this person works for. An error (older database) falls back to the single employment above.
    supabase.rpc("my_workplaces"),
  ]);

  const allRoles = ((rolesRes.data ?? []) as Array<{ role: string }>)
    .map((r) => r.role)
    .filter((r): r is AppRole => (APP_ROLES as readonly string[]).includes(r));
  const isOwner = allRoles.includes("OWNER");
  // Owner-side capability comes ONLY from the context actually in use: your own account (OWNER) first,
  // otherwise the role of that one employment — never the union of every employer's role.
  const roles: AppRole[] = allRoles.filter((r) => r !== "MANAGER" && r !== "STAFF");
  const workplaces: Workplace[] = isOwner ? [] : parseWorkplaces(workplacesRes.data);
  // the cookie only chooses among the employments the database just returned — it grants nothing by itself
  const chosen = pickWorkplace(workplaces, (await cookies()).get(WORKPLACE_COOKIE)?.value);
  const employee = isOwner ? null : chosen ? { owner_id: chosen.ownerId, role: chosen.role } : (employeeRes.data as { owner_id: string; role: AppRole } | null);
  if (employee && !roles.includes(employee.role)) roles.push(employee.role);

  const profile = profileRes.data as { full_name: string | null; email: string | null } | null;
  const locked = chosen ? chosen.locked : (lockRes.data as { locked?: boolean } | null)?.locked === true && (isOwner || !!employee);
  if (locked) {
    // no owner-side role and no owner scope: every capability check fails; owner pages show /account-locked
    return {
      id: user.id,
      email: profile?.email ?? user.email ?? null,
      fullName: profile?.full_name || user.email || "Người dùng",
      roles: roles.filter((r) => r !== "OWNER" && r !== "MANAGER" && r !== "STAFF"),
      ownerId: null,
      accountLocked: true,
    };
  }
  return {
    id: user.id,
    email: profile?.email ?? user.email ?? null,
    fullName: profile?.full_name || user.email || "Người dùng",
    roles,
    ownerId: isOwner ? user.id : (employee?.owner_id ?? null),
    ...(workplaces.length > 1 ? { workplaces } : {}),
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** OWNER / MANAGER / STAFF area. Optionally require a capability for the page. */
export async function requireOwnerUser(capability?: Capability): Promise<SessionUser & { ownerId: string }> {
  const user = await requireUser();
  if (user.accountLocked) redirect("/account-locked");
  const isOwnerSide = user.roles.some((r) => r === "OWNER" || r === "MANAGER" || r === "STAFF");
  if (!isOwnerSide || !user.ownerId) redirect(homePathFor(user.roles));
  if (capability && !can(user.roles, capability)) redirect("/dashboard?forbidden=1");
  return user as SessionUser & { ownerId: string };
}

export async function requireTenantUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.roles.includes("TENANT")) redirect(user.accountLocked ? "/account-locked" : homePathFor(user.roles));
  return user;
}

export async function requireAdminUser(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.roles.includes("SUPER_ADMIN")) redirect(homePathFor(user.roles));
  return user;
}
