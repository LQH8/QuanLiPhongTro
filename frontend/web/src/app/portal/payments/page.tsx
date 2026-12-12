import { Banknote, Landmark, Undo2, Wallet } from "lucide-react";
import { formatDateTime, formatVND, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Stagger } from "@/components/motion/stagger";
import { IconTile } from "@/components/ui/icon-tile";
import { Badge } from "@/components/ui/badge";
import { MatchedMarker } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";
import { isBankMatched } from "@/lib/payments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Lịch sử trả tiền" };

export default async function PortalPaymentsPage() {
  const { user, ds } = await tenantContext();
  const payments = await ds.listTenantPayments(user.id);
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const total = confirmed.reduce((s, p) => s + p.amount, 0);
  const bank = confirmed.filter(isBankMatched).length;
  return (
    <>
      <PortalTitle title="Lịch sử trả tiền" icon={Wallet} tone="green" />
      {payments.length === 0 ? (
        <Card>
          <EmptyState icon={Wallet} title="Chưa có giao dịch" description="Sau khi bạn chuyển khoản, giao dịch sẽ hiện ở đây kèm dấu xác minh ngân hàng." />
        </Card>
      ) : (
        <div className="space-y-5">
          <HeroCard className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[14px] text-hero-muted">Bạn đã trả qua Homi</p>
              <p className="font-display text-[36px] font-extrabold leading-tight tabular-nums text-hero-foreground">
                <AnimatedNumber value={total} />
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <HeroChip>{confirmed.length} giao dịch</HeroChip>
              {bank ? <HeroChip>{bank} khớp ngân hàng tự động</HeroChip> : null}
            </div>
          </HeroCard>
          <Card>
            <Stagger as="ul" className="divide-y divide-border">
              {payments.map((p) => {
                const reversed = p.status === "reversed";
                return (
                  <li key={p.id} className="flex items-center gap-3 px-4 py-4 sm:px-5">
                    <IconTile icon={reversed ? Undo2 : p.method === "cash" ? Banknote : Landmark} tone={reversed ? "gray" : p.method === "cash" ? "amber" : "sky"} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-semibold">{PAYMENT_METHOD_LABEL[p.method]}</span>
                      <span className="block text-[15px] text-muted-foreground-subtle">
                        {formatDateTime(p.paid_at)} · {p.invoiceNo}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {isBankMatched(p) ? <MatchedMarker /> : null}
                        {reversed ? <Badge tone="danger">Đã đảo giao dịch</Badge> : null}
                      </span>
                    </span>
                    <span className={cn("shrink-0 whitespace-nowrap text-[17px] font-bold tabular-nums", reversed ? "text-muted-foreground line-through" : "text-success-strong")}>
                      +{formatVND(p.amount)}
                    </span>
                  </li>
                );
              })}
            </Stagger>
          </Card>
        </div>
      )}
    </>
  );
}
