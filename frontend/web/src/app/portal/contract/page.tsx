import { CalendarClock, CalendarDays, FileSignature, HandCoins, Home, ReceiptText, ScrollText } from "lucide-react";
import { CONTRACT_REQUEST_STATUS, CONTRACT_REQUEST_TYPE_LABEL, CONTRACT_STATUS, formatDate, formatRelative, formatVND } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { VerifiedBadge } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { ContractDaysLeft, ContractTimeline } from "@/components/owner/contract-timeline";
import { FactTile, PortalTitle, SectionTitle } from "@/components/portal/portal-ui";
import { ContractRequestDialog } from "@/components/portal/contract-request-dialog";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Hợp đồng" };

export default async function PortalContractPage() {
  const { user, ds } = await tenantContext();
  const [c, requests] = await Promise.all([ds.getTenantContract(user.id), ds.listTenantContractRequests(user.id)]);
  if (!c) return <EmptyState icon={FileSignature} title="Chưa có hợp đồng" description="Khi chủ nhà tạo hợp đồng cho bạn, bạn sẽ xem được thời hạn và điều khoản ở đây." />;
  const signed = c.status === "active" && c.signed_at;
  const expiring = c.status === "active" && c.daysUntilEnd <= 30;
  const mine = requests.filter((r) => r.contract_id === c.id);
  const pendingOf = (type: "renewal" | "move_out") => mine.some((r) => r.type === type && r.status === "pending");
  // Defaults: renewal → one year after the current end; move-out → the current end date (or 30 days ahead if sooner).
  const renewalDefault = addDays(c.end_date, 365);
  const moveOutDefault = c.daysUntilEnd > 30 ? addDays(todayIso(), 30) : c.end_date;
  return (
    <>
      <PortalTitle
        title="Hợp đồng"
        icon={FileSignature}
        tone="sky"
        sub={`${c.contract_no} · Phòng ${c.roomCode}`}
        actions={
          c.status === "active" ? (
            <div className="flex flex-wrap gap-2">
              <ContractRequestDialog contractId={c.id} type="renewal" defaultDate={renewalDefault} disabled={pendingOf("renewal")} />
              <ContractRequestDialog contractId={c.id} type="move_out" defaultDate={moveOutDefault} disabled={pendingOf("move_out")} />
            </div>
          ) : null
        }
      />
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
              <p className="rounded-2xl bg-coral-soft px-4 py-3 text-[15px] font-semibold text-coral-strong">
                Hợp đồng sắp hết hạn. Bấm &ldquo;Yêu cầu gia hạn&rdquo; để báo chủ nhà nếu bạn muốn ở tiếp.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FactTile icon={Home} tone="teal" label="Tiền thuê" value={`${formatVND(c.rent_amount)}/tháng`} />
          <FactTile icon={HandCoins} tone="amber" label="Tiền cọc" value={formatVND(c.deposit_amount)} />
          <FactTile icon={ReceiptText} tone="sky" label="Ngày lập hóa đơn" value={`Ngày ${c.billing_day} hằng tháng`} />
          <FactTile icon={CalendarClock} tone="coral" label="Hạn đóng tiền" value={`${c.payment_due_days} ngày sau khi có hóa đơn`} />
        </div>

        {mine.length ? (
          <section aria-label="Yêu cầu đã gửi">
            <SectionTitle>Yêu cầu đã gửi</SectionTitle>
            <Card>
              <ul className="divide-y divide-border">
                {mine.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] font-semibold">{CONTRACT_REQUEST_TYPE_LABEL[r.type]}</span>
                      <span className="block text-[15px] text-muted-foreground-subtle">
                        {r.type === "renewal" ? "Đến ngày" : "Trả phòng ngày"} {formatDate(r.desired_date)} · gửi {formatRelative(r.created_at)}
                      </span>
                      {r.response_note ? <span className="mt-1 block text-[15px]">Chủ nhà: {r.response_note}</span> : null}
                    </span>
                    <StatusBadge status={r.status} map={CONTRACT_REQUEST_STATUS} />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ) : null}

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

function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
