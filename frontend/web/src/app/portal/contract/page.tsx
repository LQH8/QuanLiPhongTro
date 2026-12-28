import Link from "next/link";
import { CalendarClock, CalendarDays, ClipboardCheck, FileSignature, HandCoins, Home, Printer, ReceiptText, ScrollText } from "lucide-react";
import { addDays, CONTRACT_REQUEST_STATUS, CONTRACT_REQUEST_TYPE_LABEL, CONTRACT_STATUS, currentRent, extendEndDate, formatDate, formatRelative, formatVND, meterValuesText, todayVN } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { VerifiedBadge } from "@/components/ui/seal";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { ContractDaysLeft, ContractTimeline } from "@/components/owner/contract-timeline";
import { FactTile, PortalTitle, SectionTitle } from "@/components/portal/portal-ui";
import { ContractRequestDialog } from "@/components/portal/contract-request-dialog";
import { LandlordCard } from "@/components/portal/landlord-card";
import { FilterChips } from "@/components/owner/filter-chips";
import { sp, tenantContext, type SearchParams } from "@/lib/page";
import { landlordContactsAction, tenantHandoversAction } from "@/lib/server/handover-actions";
import type { ContractDocumentView } from "@smarthost/types";
import { contractDocumentsAction } from "@/lib/server/contract-doc-actions";
import { ContractSignForm } from "@/components/portal/contract-sign-form";
import { AmendmentAnswer } from "@/components/portal/amendment-answer";
import { amendmentsFor } from "@/lib/amendments";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Hợp đồng" };

export default async function PortalContractPage({ searchParams }: { searchParams: SearchParams }) {
  const wanted = sp(await searchParams, "c");
  const { user, ds } = await tenantContext();
  const [contracts, requests, contacts] = await Promise.all([ds.listTenantContracts(user.id), ds.listTenantContractRequests(user.id), landlordContactsAction()]);
  const c = contracts.find((x) => x.id === wanted) ?? contracts[0];
  if (!c) return <EmptyState icon={FileSignature} title="Chưa có hợp đồng" description="Khi chủ nhà tạo hợp đồng cho bạn, bạn sẽ xem được thời hạn và điều khoản ở đây." />;
  const living = c.status === "active" && !c.leftAt;
  const docs = await contractDocumentsAction({ contractId: c.id });
  const doc = docs.ok ? docs.data.find((d) => d.kind === "contract") : undefined;
  // signed_at stays from an earlier version (or from before documents existed): the newest document decides when there is one
  const signed = living && docs.ok && (doc ? doc.fullySigned : !!c.signed_at);
  const lapsed = living && c.daysUntilEnd < 0;
  const expiring = living && c.daysUntilEnd <= 30;
  const mine = requests.filter((r) => r.contract_id === c.id);
  const pendingOf = (type: "renewal" | "move_out") => mine.some((r) => r.type === type && r.status === "pending");
  // Defaults: renewal → one year after the current end; move-out → the current end date (or notice_days ahead if sooner).
  const renewalDefault = extendEndDate(lapsed ? todayVN() : c.end_date, 12);
  const notice = c.notice_days ?? 30;
  const moveOutDefault = c.daysUntilEnd > notice || lapsed ? addDays(todayVN(), notice) : c.end_date;
  return (
    <>
      <PortalTitle
        title="Hợp đồng"
        icon={FileSignature}
        tone="sky"
        sub={`${c.contract_no} · Phòng ${c.roomCode}`}
        actions={
          living ? (
            <div className="flex flex-wrap gap-2">
              <ContractRequestDialog contractId={c.id} type="renewal" defaultDate={renewalDefault} disabled={pendingOf("renewal")} />
              <ContractRequestDialog contractId={c.id} type="move_out" defaultDate={moveOutDefault} disabled={pendingOf("move_out")} endDate={c.end_date} noticeDays={notice} />
            </div>
          ) : null
        }
      />
      {contracts.length > 1 ? (
        <FilterChips
          label="Chọn hợp đồng"
          className="mb-4"
          items={contracts.map((x) => ({
            href: `/portal/contract?c=${x.id}`,
            label: `Phòng ${x.roomCode} · ${x.status === "active" && !x.leftAt ? "đang ở" : `đến ${formatDate(x.leftAt ?? x.terminated_at ?? x.end_date)}`}`,
            active: x.id === c.id,
          }))}
        />
      ) : null}
      <div className="space-y-5">
        {c.leftAt && c.status === "active" ? (
          <p className="rounded-2xl bg-surface-muted px-4 py-3 text-[15px]">Bạn đã rời phòng này ngày {formatDate(c.leftAt)}. Hợp đồng vẫn hiệu lực với những người còn ở.</p>
        ) : null}
        <Card accent={expiring ? "coral" : "info"}>
          <CardHeader>
            <CardTitle>
              <IconTile icon={CalendarDays} tone={expiring ? "coral" : "sky"} size="sm" /> Thời hạn
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {signed ? (
                <VerifiedBadge tone="info" shine={false} label={`Hợp đồng ${c.contract_no} đã đủ chữ ký, hiệu lực đến ${formatDate(c.end_date)}`}>
                  Đã đủ chữ ký · đang hiệu lực
                </VerifiedBadge>
              ) : (
                <StatusBadge status={c.status} map={CONTRACT_STATUS} />
              )}
              {living ? <ContractDaysLeft contract={c} /> : null}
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
              {living && !lapsed ? (
                <p className="text-right">
                  <span className={expiring ? "block font-display text-[32px] font-extrabold leading-none text-coral-strong" : "block font-display text-[32px] font-extrabold leading-none text-info-strong"}>
                    {c.daysUntilEnd}
                  </span>
                  <span className="text-[14px] text-muted-foreground-subtle">ngày còn lại</span>
                </p>
              ) : null}
            </div>
            <ContractTimeline contract={c} />
            {expiring ? (
              <p className="rounded-2xl bg-coral-soft px-4 py-3 text-[15px] font-semibold text-coral-strong">
                {lapsed ? "Hợp đồng đã hết hạn." : "Hợp đồng sắp hết hạn."} Bấm &ldquo;Yêu cầu gia hạn&rdquo; để báo chủ nhà nếu bạn muốn ở tiếp.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <FactTile icon={Home} tone="teal" label="Tiền thuê" value={`${formatVND(currentRent(c))}/tháng`} />
          <FactTile icon={HandCoins} tone="amber" label="Tiền cọc" value={formatVND(c.deposit_amount)} />
          <FactTile icon={ReceiptText} tone="sky" label="Ngày lập hóa đơn" value={`Ngày ${c.billing_day} hằng tháng`} />
          <FactTile icon={CalendarClock} tone="coral" label="Hạn đóng tiền" value={`${c.payment_due_days} ngày sau khi có hóa đơn`} />
        </div>

        <LandlordCard contact={contacts.ok ? contacts.data.find((x) => x.contractId === c.id) : undefined} />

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

        {living ? <AmendmentCard contractId={c.id} primary={c.primary_tenant_id} userId={user.id} /> : null}

        <ContractDocumentCard doc={doc} userId={user.id} canSign={living} />

        <HandoverCard contractId={c.id} />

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

/** Biên bản bàn giao + quyết toán cọc of this contract (read-only; signed with the owner on their device). */
async function HandoverCard({ contractId }: { contractId: string }) {
  const r = await tenantHandoversAction();
  const h = r.ok ? r.data.find((x) => x.contractId === contractId) : undefined;
  if (!h || (!h.moveIn && !h.moveOut)) return null;
  const line = (label: string, signedAt: string | null | undefined) =>
    signedAt ? `${label}: đã ký ${formatDate(signedAt)}` : `${label}: chưa ký`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <IconTile icon={ClipboardCheck} tone="gray" size="sm" /> Biên bản bàn giao
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-base">
        <ul className="space-y-1">
          {h.moveIn ? <li>{line("Nhận phòng", h.moveIn.completed_at)} · {h.moveIn.items.length} thiết bị{h.moveIn.meter_values?.length ? ` · ${meterValuesText(h.moveIn.meter_values)}` : ""}</li> : null}
          {h.moveOut ? <li>{line("Trả phòng", h.moveOut.completed_at)} · {h.moveOut.items.length} thiết bị</li> : null}
          {h.settlement ? (
            <li className="font-semibold">
              Quyết toán cọc: hoàn lại {formatVND(h.settlement.refund_amount)}
              {h.settlement.damage_unpaid_amount ? `, còn nợ đền bù ${formatVND(h.settlement.damage_unpaid_amount)}` : ""}
            </li>
          ) : null}
        </ul>
        <Link href={`/print/handover/${contractId}`} className={buttonVariants({ variant: "secondary" })}>
          <Printer aria-hidden /> Xem biên bản và ảnh
        </Link>
      </CardContent>
    </Card>
  );
}

/** Văn bản hợp đồng the landlord issued: read it, print it, and sign it with this account. */
async function ContractDocumentCard({ doc, userId, canSign }: { doc: ContractDocumentView | undefined; userId: string; canSign: boolean }) {
  if (!doc) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>
            <IconTile icon={FileSignature} tone="gray" size="sm" /> Văn bản hợp đồng
          </CardTitle>
        </CardHeader>
        <CardContent className="text-base text-muted-foreground-subtle">
          {canSign ? "Chủ nhà chưa lập văn bản hợp đồng trên Homi. Khi có, bạn sẽ đọc và ký ngay tại đây." : "Hợp đồng này không có văn bản trên Homi."}
        </CardContent>
      </Card>
    );
  }
  // which renter rows are mine (one account can be a renter of more than one landlord)
  const supabase = await createSupabaseServerClient();
  const mine = supabase ? ((await supabase.from("tenants").select("id").eq("user_id", userId)).data ?? []).map((t) => String(t.id)) : [];
  const mySignature = doc.signatures.find((s) => s.party === "tenant" && s.tenantId && mine.includes(s.tenantId));
  const ownerSigned = doc.signatures.some((s) => s.party === "owner");
  return (
    <Card accent={mySignature || !canSign ? undefined : "coral"}>
      <CardHeader>
        <CardTitle>
          <IconTile icon={FileSignature} tone={mySignature ? "sky" : "coral"} size="sm" /> Văn bản hợp đồng
        </CardTitle>
        <span className="text-[14px] text-muted-foreground-subtle">Phiên bản {doc.version} · lập {formatDate(doc.createdAt)}</span>
      </CardHeader>
      <CardContent className="space-y-4 text-base">
        <ul className="space-y-1">
          <li>Bên cho thuê: {ownerSigned ? "đã ký" : "chưa ký"}</li>
          <li>Bạn: {mySignature ? `đã ký ${formatDate(mySignature.signedAt)}` : "chưa ký"}</li>
        </ul>
        <Link href={`/print/contract/${doc.contractId}?doc=${doc.id}`} className={buttonVariants({ variant: "secondary" })}>
          <ScrollText aria-hidden /> Đọc toàn văn hợp đồng
        </Link>
        {!mySignature && canSign ? (
          <>
            <ContractSignForm documentId={doc.id} version={doc.version} />
            <p className="text-[14px] text-muted-foreground-subtle">Nếu nội dung chưa đúng, đừng ký; hãy báo chủ nhà sửa rồi lập lại văn bản.</p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Phụ lục gia hạn the landlord proposed (Luật Nhà ở 2023 Đ.170): only the primary renter answers. */
async function AmendmentCard({ contractId, primary, userId }: { contractId: string; primary: string; userId: string }) {
  const pending = (await amendmentsFor([contractId])).find((a) => a.status === "proposed");
  if (!pending) return null;
  const supabase = await createSupabaseServerClient();
  const me = supabase ? ((await supabase.from("tenants").select("id").eq("user_id", userId)).data ?? []).map((t) => String(t.id)) : [];
  const isPrimary = me.includes(primary);
  return (
    <Card accent="coral">
      <CardHeader>
        <CardTitle>
          <IconTile icon={CalendarClock} tone="coral" size="sm" /> Phụ lục gia hạn chờ bạn trả lời
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-base">
        <ul className="space-y-1">
          <li>
            Gia hạn đến <strong className="tabular-nums">{formatDate(pending.new_end_date)}</strong> (hiện tại {formatDate(pending.old_end_date)})
          </li>
          <li>
            {pending.new_rent_amount != null && pending.rent_from ? (
              <>
                Tiền phòng mới <strong className="tabular-nums">{formatVND(pending.new_rent_amount)}</strong>/tháng từ {formatDate(pending.rent_from)} (hiện tại{" "}
                {formatVND(pending.old_rent_amount)})
              </>
            ) : (
              "Tiền phòng giữ nguyên"
            )}
          </li>
          {pending.note ? <li>Ghi chú của chủ nhà: {pending.note}</li> : null}
        </ul>
        {isPrimary ? (
          <AmendmentAnswer amendmentId={pending.id} />
        ) : (
          <p className="text-muted-foreground-subtle">Người đứng tên hợp đồng sẽ trả lời phụ lục này.</p>
        )}
        <p className="text-[14px] text-muted-foreground-subtle">Hợp đồng chỉ thay đổi khi bạn đồng ý. Từ chối thì hợp đồng giữ nguyên đến ngày hết hạn.</p>
      </CardContent>
    </Card>
  );
}
