import { CalendarClock, CalendarDays, FileSignature, HandCoins, Home, ReceiptText, ScrollText } from "lucide-react";
import { CONTRACT_STATUS, formatDate, formatVND } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { VerifiedBadge } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { ContractDaysLeft, ContractTimeline } from "@/components/owner/contract-timeline";
import { FactTile, PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Hợp đồng" };

export default async function PortalContractPage() {
  const { user, ds } = await tenantContext();
  const c = await ds.getTenantContract(user.id);
  if (!c) return <EmptyState icon={FileSignature} title="Chưa có hợp đồng" description="Khi chủ nhà tạo hợp đồng cho bạn, bạn sẽ xem được thời hạn và điều khoản ở đây." />;
  const signed = c.status === "active" && c.signed_at;
  const expiring = c.status === "active" && c.daysUntilEnd <= 30;
  return (
    <>
      <PortalTitle title="Hợp đồng" icon={FileSignature} tone="sky" sub={`${c.contract_no} · Phòng ${c.roomCode}`} />
      <div className="space-y-5">
        <Card accent={expiring ? "coral" : "info"}>
          <CardHeader>
            <CardTitle>
              <IconTile icon={CalendarDays} tone={expiring ? "coral" : "sky"} size="sm" /> Thời hạn
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {signed ? (
                <VerifiedBadge tone="info" shine={false} label={`Hợp đồng ${c.contract_no} đã ký, hiệu lực đến ${formatDate(c.end_date)}`}>
                  Đã ký · đang hiệu lực
                </VerifiedBadge>
              ) : (
                <StatusBadge status={c.status} map={CONTRACT_STATUS} />
              )}
              <ContractDaysLeft contract={c} />
            </div>
          </CardHeader>
          <CardContent className="space-y-6 pb-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[14px] text-muted-foreground-subtle">Từ ngày → đến ngày</p>
                <p className="font-display text-[24px] font-extrabold tabular-nums text-primary sm:text-[28px]">
                  {formatDate(c.start_date)} <span className="text-muted-foreground">→</span> {formatDate(c.end_date)}
                </p>
              </div>
              {c.status === "active" ? (
                <p className="text-right">
                  <span className={expiring ? "block font-display text-[32px] font-extrabold leading-none text-coral-strong" : "block font-display text-[32px] font-extrabold leading-none text-info-strong"}>
                    {Math.max(0, c.daysUntilEnd)}
                  </span>
                  <span className="text-[14px] text-muted-foreground-subtle">ngày còn lại</span>
                </p>
              ) : null}
            </div>
            <ContractTimeline contract={c} />
            {expiring ? (
              <p className="rounded-2xl bg-coral-soft px-4 py-3 text-[15px] font-semibold text-coral-strong">Hợp đồng sắp hết hạn. Liên hệ chủ nhà nếu bạn muốn gia hạn.</p>
            ) : null}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FactTile icon={Home} tone="teal" label="Tiền thuê" value={`${formatVND(c.rent_amount)}/tháng`} />
          <FactTile icon={HandCoins} tone="amber" label="Tiền cọc" value={formatVND(c.deposit_amount)} />
          <FactTile icon={ReceiptText} tone="sky" label="Ngày lập hóa đơn" value={`Ngày ${c.billing_day} hằng tháng`} />
          <FactTile icon={CalendarClock} tone="coral" label="Hạn đóng tiền" value={`${c.payment_due_days} ngày sau khi có hóa đơn`} />
        </div>

        {c.terms ? (
          <Card>
            <CardHeader>
              <CardTitle>
                <IconTile icon={ScrollText} tone="gray" size="sm" /> Điều khoản
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-line text-base leading-relaxed">{c.terms}</p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
