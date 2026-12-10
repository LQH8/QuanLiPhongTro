import { Bell } from "lucide-react";
import { formatRelative } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/states";
import { PortalTitle } from "@/components/portal/portal-ui";
import { MarkReadButton } from "./mark-read-button";
import { tenantContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Thông báo" };

export default async function PortalNotificationsPage() {
  const { user, ds } = await tenantContext();
  const items = await ds.listNotifications(user.id);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PortalTitle title="Thông báo" icon={Bell} tone="navy" sub={unread ? `${unread} chưa đọc` : undefined} />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={Bell} title="Không có thông báo" />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {items.map((n) => (
              <li key={n.id} className={cn("flex flex-wrap items-start gap-3 px-4 py-4 sm:flex-nowrap sm:px-5", !n.read_at && "bg-secondary-soft/50")}>
                <IconTile icon={Bell} tone={n.read_at ? "gray" : "navy"} />
                <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
                  <p className="text-[17px] font-semibold">
                    {n.title}
                    {!n.read_at ? <span className="sr-only"> (chưa đọc)</span> : null}
                  </p>
                  <p className="mt-0.5 text-[15px] text-foreground">{n.body}</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">{formatRelative(n.created_at)}</p>
                </div>
                {!n.read_at ? <MarkReadButton notificationId={n.id} /> : null}
              </li>
            ))}
          </Stagger>
        )}
      </Card>
    </>
  );
}
