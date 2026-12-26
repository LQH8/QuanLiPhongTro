import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { ShellFallback } from "@/components/layout/shell-fallback";
import { ADMIN_NAV } from "@/components/layout/nav";
import { requireAdminUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { shellNotifications } from "@/lib/page";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: React.ReactNode }) {
  const user = await requireAdminUser();
  const notifications = await shellNotifications(user.id, "admin");
  return (
    <AppShell areaLabel="Quản trị nền tảng" nav={ADMIN_NAV} user={{ fullName: user.fullName, email: user.email, roleLabel: "Quản trị nền tảng" }} demo={isDemoMode()} notifications={notifications}>
      {children}
    </AppShell>
  );
}
