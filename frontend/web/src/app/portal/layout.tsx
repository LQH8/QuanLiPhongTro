import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { ShellFallback } from "@/components/layout/shell-fallback";
import { PORTAL_NAV } from "@/components/layout/nav";
import { requireTenantUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { shellNotifications } from "@/lib/page";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <TenantShell>{children}</TenantShell>
    </Suspense>
  );
}

async function TenantShell({ children }: { children: React.ReactNode }) {
  const user = await requireTenantUser();
  const notifications = await shellNotifications(user.id, "portal");
  return (
    <AppShell areaLabel="Cổng người thuê" nav={PORTAL_NAV} user={{ fullName: user.fullName, email: user.email, roleLabel: "Người thuê" }} demo={isDemoMode()} notifications={notifications} notificationsHref="/portal/notifications" switchTo={user.ownerId ? { href: "/dashboard", label: "Sang trang quản lý nhà trọ" } : undefined}>
      {children}
    </AppShell>
  );
}
