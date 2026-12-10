import { CalendarDays, FileSignature } from "lucide-react";
import { CONTRACT_STATUS, formatDate, formatVND } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { VerifiedBadge } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { Fact, PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Hợp đồng" };

export default async function PortalContractPage() {
  const { user, ds } = await tenantContext();
  const c = await ds.getTenantContract(user.id);
  if (!c) return <EmptyState icon={FileSignature} title="Chưa có hợp đồng" />;
  const signed = c.status === "active" && c.signed_at;
  return (
    <>
      <PortalTitle title="Hợp đồng" icon={FileSignature} tone="navy" sub={`${c.contract_no} · Phòng ${c.roomCode}`} />
      <Card>
        <CardHeader>
          <CardTitle>
            <IconTile icon={CalendarDays} tone="navy" size="sm" /> Thời hạn
          </CardTitle>
          {signed ? (
            <VerifiedBadge tone="primary" label={`Hợp đồng ${c.contract_no} đã ký, hiệu lực đến ${formatDate(c.end_date)}`}>
              Đã ký · hiệu lực đến {formatDate(c.end_date)}
            </VerifiedBadge>
          ) : (
            <StatusBadge status={c.status} map={CONTRACT_STATUS} />
          )}
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
            <Fact label="Bắt đầu" value={formatDate(c.start_date)} />
            <Fact label="Kết thúc" value={formatDate(c.end_date)} />
            <Fact label="Còn lại" value={`${c.daysUntilEnd} ngày`} />
            <Fact label="Tiền thuê" value={`${formatVND(c.rent_amount)}/tháng`} />
            <Fact label="Tiền cọc" value={formatVND(c.deposit_amount)} />
            <Fact label="Ngày lập hóa đơn" value={`Ngày ${c.billing_day}`} />
            <Fact label="Hạn đóng tiền" value={`${c.payment_due_days} ngày sau khi có hóa đơn`} className="col-span-2 sm:col-span-1" />
          </dl>
        </CardContent>
      </Card>
      {c.terms ? (
        <Card className="mt-5">
          <CardHeader>
            <CardTitle>
              <IconTile icon={FileSignature} tone="gray" size="sm" /> Điều khoản
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-line text-base leading-relaxed">{c.terms}</p>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
