import { Bell, FileSignature, Megaphone, ReceiptText, Wallet, Wrench } from "lucide-react";
import { formatRelative } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/states";
import { PushToggle } from "@/components/shared/push-toggle";
import { PortalTitle } from "@/components/portal/portal-ui";
import { notificationHref } from "@/lib/notification-link";
import { MarkReadButton, NotificationLink } from "./mark-read-button";
import { tenantContext } from "@/lib/page";
import { cn } from "@/lib/utils";

export const metadata = { title: "Thông báo" };

/** Icon + colour by notification type prefix (invoice_*, payment_*, maintenance_*, contract_*, announcement). */
function lookOf(type: string): { icon: typeof Bell; tone: TileTone } {
  if (type.startsWith("invoice")) return { icon: ReceiptText, tone: "teal" };
  if (type.startsWith("payment")) return { icon: Wallet, tone: "green" };
  if (type.startsWith("maintenance")) return { icon: Wrench, tone: "red" };
  if (type.startsWith("contract")) return { icon: FileSignature, tone: "sky" };
  if (type.startsWith("announcement")) return { icon: Megaphone, tone: "amber" };
  return { icon: Bell, tone: "navy" };
}

export default async function PortalNotificationsPage() {
  const { user, ds } = await tenantContext();
  const items = await ds.listNotifications(user.id);
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      <PortalTitle title="Thông báo" icon={Bell} tone="amber" sub={unread ? `${unread} chưa đọc` : items.length ? "Bạn đã đọc hết" : undefined} />
      <Card>
        <PushToggle className="border-b border-border" />
        {items.length === 0 ? (
          <EmptyState icon={Bell} title="Không có thông báo" description="Hóa đơn mới, nhắc hạn đóng tiền và tiến độ sửa chữa sẽ hiện ở đây." />
        ) : (
          <Stagger as="ul" className="divide-y divide-border">
            {items.map((n) => {
              const look = lookOf(n.type);
              const href = notificationHref("portal", n);
              return (
                <li key={n.id} className={cn("relative flex flex-wrap items-start gap-3 px-4 py-4 sm:flex-nowrap sm:px-5", href && "hover:bg-surface-muted", !n.read_at && "bg-brand-soft/50")}>
                  {!n.read_at ? <span aria-hidden className="absolute left-0 top-4 bottom-4 w-1 rounded-r-full bg-brand" /> : null}
                  <IconTile icon={look.icon} tone={n.read_at ? "gray" : look.tone} />
                  <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
                    <p className="text-[17px] font-semibold">
                      {href ? (
                        <NotificationLink id={n.id} href={href} read={Boolean(n.read_at)}>
                          {n.title}
                        </NotificationLink>
                      ) : (
                        n.title
                      )}
                      {!n.read_at ? <span className="sr-only"> (chưa đọc)</span> : null}
                    </p>
                    <p className="mt-0.5 text-[15px] text-foreground">{n.body}</p>
                    <p className="mt-1 text-[13px] text-muted-foreground">{formatRelative(n.created_at)}</p>
                  </div>
                  {!n.read_at ? <MarkReadButton notificationId={n.id} /> : null}
                </li>
              );
            })}
          </Stagger>
        )}
      </Card>
    </>
  );
}
