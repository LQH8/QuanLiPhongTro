import { Suspense } from "react";
import { can, ROLE_LABEL } from "@smarthost/shared";
import { AppShell } from "@/components/layout/app-shell";
import { ShellFallback } from "@/components/layout/shell-fallback";
import { OWNER_NAV } from "@/components/layout/nav";
import { requireOwnerUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { shellNotifications } from "@/lib/page";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <OwnerShell>{children}</OwnerShell>
    </Suspense>
  );
}

async function OwnerShell({ children }: { children: React.ReactNode }) {
  const user = await requireOwnerUser();
  const nav = OWNER_NAV.filter((i) => !i.capability || can(user.roles, i.capability));
  const notifications = await shellNotifications(user.id, "dashboard");
  const role = user.roles.find((r) => r === "OWNER" || r === "MANAGER" || r === "STAFF") ?? "OWNER";
  const here = user.workplaces?.find((w) => w.ownerId === user.ownerId);
  return (
    <AppShell areaLabel="Quản lý nhà trọ" nav={nav} user={{ fullName: user.fullName, email: user.email, roleLabel: here ? `${ROLE_LABEL[role]} · ${here.ownerName}` : ROLE_LABEL[role] }} demo={isDemoMode()} notifications={notifications} switchTo={user.roles.includes("TENANT") ? { href: "/portal", label: "Sang cổng người thuê" } : undefined} accountHref={role === "OWNER" ? "/dashboard/settings" : "/dashboard/account"} workplaces={user.workplaces?.map((w) => ({ ownerId: w.ownerId, ownerName: w.ownerName, roleLabel: ROLE_LABEL[w.role], current: w.ownerId === user.ownerId, locked: w.locked }))}>
      {children}
    </AppShell>
  );
}
