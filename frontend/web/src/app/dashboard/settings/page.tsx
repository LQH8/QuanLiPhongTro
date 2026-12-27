import { headers } from "next/headers";
import { BadgeCheck, Droplets, FileCheck2, Landmark, Link2, ListChecks, Mail, Palette, ShieldCheck, Sparkles, Trash2, UserRound, Users, Wifi, Zap } from "lucide-react";
import { formatDate, formatDateTime, formatVND, ROLE_LABEL, todayVN, type StatusMeta } from "@smarthost/shared";
import type { OwnerVerificationListItem, SepayConnection } from "@smarthost/types";
import { StatusBadge } from "@/components/ui/badge";
import { OwnerVerificationForm } from "@/components/owner/verification-form";
import { VerificationDocs } from "@/components/shared/verification-docs";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { IconTile, type TileTone } from "@/components/ui/icon-tile";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import type { SetupRate } from "@/components/public/setup-forms";
import { AddBankAccountDialog, EditRatesDialog, EditServicesDialog, MakeDefaultAccountButton } from "@/components/owner/settings-dialogs";
import { currentOwnerRate } from "@/lib/current-rates";
import { ownerContext } from "@/lib/page";
import { MotionPreferenceControl } from "./motion-preference";
import { OwnerProfileDialog, type OwnerProfileValues } from "@/components/owner/owner-profile-form";
import { SepayConnect } from "@/components/owner/sepay-connect";
import { isDemoMode, serverEnv } from "@/lib/env";
import { siteOrigin } from "@/lib/server/origin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The landlord's printed details (profiles.address is new in 20261228000100). Demo: from the session only. */
async function ownerProfile(userId: string, fullName: string): Promise<OwnerProfileValues> {
  if (isDemoMode()) return { fullName, phone: null, address: null };
  const supabase = await createSupabaseServerClient();
  const { data } = supabase ? await supabase.from("profiles").select("full_name, phone, address").eq("id", userId).maybeSingle() : { data: null };
  return { fullName: (data?.full_name as string | undefined) ?? fullName, phone: (data?.phone as string | null) ?? null, address: (data?.address as string | null) ?? null };
}

type SepayState = { connection: SepayConnection | null; webhookUrl: string };

/** null = hide the card (the table is not there yet, 20270103000100). Demo: the card with nothing connected. */
async function sepayState(ownerId: string): Promise<SepayState | null> {
  const webhookUrl = `${siteOrigin(serverEnv().SITE_URL, await headers())}/api/webhooks/sepay`;
  if (isDemoMode()) return { connection: null, webhookUrl };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("sepay_connections").select("owner_id, key_last4, created_at, last_used_at").eq("owner_id", ownerId).maybeSingle<SepayConnection>();
  return error ? null : { connection: data, webhookUrl };
}

const SEPAY_STATUS: Record<"none" | "waiting" | "live", StatusMeta> = {
  none: { label: "Chưa kết nối", tone: "neutral" },
  waiting: { label: "Chờ tín hiệu đầu tiên", tone: "warning" },
  live: { label: "Đã nhận tín hiệu", tone: "success" },
};

function SepayCard({ connection, webhookUrl, hasAccount }: SepayState & { hasAccount: boolean }) {
  return (
    <Card id="ket-noi-sepay" role="region" aria-labelledby="sepay-title" className="scroll-mt-24 lg:col-span-5">
      <CardHeader>
        <CardTitle id="sepay-title">
          <IconTile icon={Link2} tone="green" size="sm" /> Tự khớp chuyển khoản
        </CardTitle>
        <StatusBadge status={!connection ? "none" : connection.last_used_at ? "live" : "waiting"} map={SEPAY_STATUS} />
      </CardHeader>
      <div className="grid gap-4 px-5 pb-5 pt-3">
        <p className="text-[15px] text-muted-foreground-subtle">
          Nối ngân hàng qua SePay (dịch vụ ngoài Homi, có thể tính phí riêng) để hóa đơn tự chuyển “Đã thanh toán” khi khách chuyển khoản đúng nội dung. Chưa nối thì bạn tự ghi nhận khi tiền về.
        </p>
        {connection ? (
          <p className="text-[14px] text-muted-foreground-subtle">
            Khóa kết thúc bằng <strong className="font-semibold text-foreground">{connection.key_last4}</strong>, tạo ngày {formatDate(connection.created_at)}.
            {connection.last_used_at ? ` Tín hiệu gần nhất: ${formatDateTime(connection.last_used_at)}.` : ""}
          </p>
        ) : null}
        {hasAccount ? (
          <SepayConnect webhookUrl={webhookUrl} connected={Boolean(connection)} />
        ) : (
          <p className="rounded-xl bg-warning-soft px-3.5 py-3 text-[15px] text-warning-strong">Thêm tài khoản nhận tiền ở trên trước, rồi quay lại đây.</p>
        )}
      </div>
    </Card>
  );
}

export const metadata = { title: "Cài đặt" };

/** Pick an icon + colour for a monthly service from its code/name (Điện coral, Nước sky…), fallback teal. */
function serviceLook(code: string, name: string): { icon: typeof Zap; tone: TileTone } {
  const k = `${code} ${name}`.toLowerCase();
  if (/elec|điện/.test(k)) return { icon: Zap, tone: "coral" };
  if (/water|nước/.test(k)) return { icon: Droplets, tone: "sky" };
  if (/wifi|internet|mạng/.test(k)) return { icon: Wifi, tone: "green" };
  if (/rác|trash|garbage|vệ sinh/.test(k)) return { icon: Trash2, tone: "amber" };
  return { icon: ListChecks, tone: "teal" };
}

/** Account number in groups of 4 for easy reading against the bank app. */
function groupDigits(n: string) {
  return n.replace(/\s+/g, "").replace(/(.{4})(?=.)/g, "$1 ");
}

function RateSummary({ icon, tone, label, unit, rate }: { icon: typeof Zap; tone: TileTone; label: string; unit: string; rate: SetupRate | null }) {
  return (
    <div className="flex items-start gap-3">
      <IconTile icon={icon} tone={rate ? tone : "gray"} size="sm" />
      <div className="min-w-0 flex-1 text-[15px]">
        <p className="font-semibold">{label}</p>
        {!rate ? (
          <p className="text-muted-foreground-subtle">Chưa có giá, hóa đơn sẽ thiếu tiền {label.toLowerCase()}.</p>
        ) : rate.pricingModel === "flat" ? (
          <p className="tabular-nums text-muted-foreground-subtle">
            {formatVND(rate.unitPriceAmount ?? 0)}/{unit}
          </p>
        ) : (
          <ul className="tabular-nums text-muted-foreground-subtle">
            {(rate.tiers ?? []).map((t) => (
              <li key={t.from} className="flex justify-between gap-3">
                <span>{t.to === null ? `Trên ${t.from}` : `${t.from} đến ${t.to}`} {unit}</span>
                <span>{formatVND(t.unit_price_amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

type VerificationState = "none" | "pending" | "approved" | "rejected";
const VERIFICATION: Record<VerificationState, StatusMeta> = {
  none: { label: "Chưa gửi hồ sơ", tone: "neutral" },
  pending: { label: "Đang chờ duyệt", tone: "warning" },
  approved: { label: "Đã xác minh", tone: "success" },
  rejected: { label: "Bị từ chối", tone: "danger" },
};

/** Owner verification: latest request status, and the upload form when there is none or it was rejected. */
function VerificationCard({ ownerId, latest }: { ownerId: string; latest: OwnerVerificationListItem | undefined }) {
  const state: VerificationState = latest?.status ?? "none";
  return (
    <Card id="ho-so-xac-minh" role="region" aria-labelledby="verification-title" className="scroll-mt-24 lg:col-span-5">
      <CardHeader>
        <CardTitle id="verification-title">
          <IconTile icon={FileCheck2} tone="green" size="sm" /> Hồ sơ xác minh chủ nhà
        </CardTitle>
        <StatusBadge status={state} map={VERIFICATION} />
      </CardHeader>
      <div className="space-y-4 px-5 pb-5 pt-3">
        {latest && latest.document_paths.length ? (
          <div>
            <p className="mb-2 text-[14px] font-semibold text-muted-foreground-subtle">Giấy tờ đã gửi lần gần nhất</p>
            <VerificationDocs verificationId={latest.id} count={latest.document_paths.length} />
          </div>
        ) : null}
        {state === "approved" ? (
          <>
            <p className="text-[15px] text-muted-foreground-subtle">
              Tài khoản đã được xác minh{latest?.reviewed_at ? ` ngày ${formatDate(latest.reviewed_at)}` : ""}.
            </p>
            {/* e.g. new business licence: a fresh request goes back to the admin queue (DB allows one pending at a time) */}
            <details className="group rounded-2xl border border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 text-[15px] font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                Cập nhật giấy tờ
                <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none">▾</span>
              </summary>
              <div className="space-y-3 border-t border-border px-4 pb-4 pt-3">
                <p className="text-[14px] text-muted-foreground-subtle">Gửi giấy tờ mới (ví dụ giấy phép kinh doanh mới). Quản trị Homi sẽ xem xét lại hồ sơ.</p>
                <OwnerVerificationForm ownerId={ownerId} resubmit />
              </div>
            </details>
          </>
        ) : state === "pending" ? (
          <p className="text-[15px] text-muted-foreground-subtle">
            Đã gửi hồ sơ{latest ? ` ngày ${formatDate(latest.submitted_at)}` : ""} ({latest?.document_paths.length ?? 0} giấy tờ). Quản trị Homi đang xem xét.
          </p>
        ) : (
          <>
            {state === "rejected" ? (
              <p className="rounded-xl bg-danger-soft px-3 py-2.5 text-[15px] text-danger-strong" role="note">
                Lý do từ chối: {latest?.rejection_reason ?? "Không ghi lý do"}. Bổ sung giấy tờ rồi gửi lại.
              </p>
            ) : (
              <p className="text-[15px] text-muted-foreground-subtle">Gửi giấy tờ để quản trị Homi xác minh bạn là chủ nhà thật.</p>
            )}
            <OwnerVerificationForm ownerId={ownerId} resubmit={state === "rejected"} />
          </>
        )}
      </div>
    </Card>
  );
}

export default async function SettingsPage() {
  const { user, ds, ownerId } = await ownerContext("settings.manage");
  const isOwner = user.roles.includes("OWNER");
  const [accounts, services, rates, verifications, profile, sepay] = await Promise.all([
    ds.listBankAccounts(ownerId),
    ds.listServices(ownerId),
    ds.listUtilityRates(ownerId),
    isOwner ? ds.listOwnerVerifications() : Promise.resolve([]),
    isOwner ? ownerProfile(user.id, user.fullName) : Promise.resolve(null),
    isOwner ? sepayState(ownerId) : Promise.resolve(null),
  ]);
  // RLS already limits an owner to their own rows; the filter also keeps the demo (all owners) correct
  const latestVerification = verifications
    .filter((v) => v.owner_id === ownerId)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))[0];
  const today = todayVN();
  const electricity = currentOwnerRate(rates, "electricity", today);
  const water = currentOwnerRate(rates, "water", today);
  // a rate set for one property wins over the general one there; this screen edits the general rate only
  const hasPropertyRates = rates.some((r) => r.property_id !== null && (r.effective_to === null || r.effective_to > today));
  const serviceRows = services.flatMap((s) =>
    s.pricing_type === "metered" ? [] : [{ code: s.code, name: s.name, unit: s.unit, pricingType: s.pricing_type, price: s.unit_price_amount, active: s.is_active }],
  );
  const role = user.roles.find((r) => r === "OWNER" || r === "MANAGER" || r === "STAFF") ?? "OWNER";
  return (
    <>
      <PageHeader title="Cài đặt" description="Thông tin tài khoản, nơi nhận tiền, bảng giá dịch vụ và cách giao diện chuyển động." />
      <div className="grid gap-5 lg:grid-cols-5">
        {/* Profile */}
        <Card className="lg:col-span-2">
          <div className="flex items-center gap-4 p-5">
            <Avatar name={user.fullName} className="size-16 text-xl" />
            <div className="min-w-0">
              <p className="truncate font-display text-[20px] font-bold text-primary">{user.fullName}</p>
              <p className="flex items-center gap-1.5 truncate text-[14px] text-muted-foreground-subtle">
                <Mail className="size-4 shrink-0" aria-hidden /> {user.email ?? "Chưa có email"}
              </p>
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-[13px] font-bold text-brand-strong">
                <UserRound className="size-3.5" aria-hidden /> {ROLE_LABEL[role]}
              </span>
            </div>
          </div>
          {profile ? (
            <div className="grid gap-2 border-t border-border px-5 py-4 text-[14px]">
              <p className="font-semibold">Thông tin in trên hợp đồng</p>
              <p className="text-muted-foreground-subtle">
                {profile.phone ?? "Chưa có số điện thoại"} · {profile.address ?? "Chưa có địa chỉ thường trú: cần có trước khi lập văn bản hợp đồng"}
              </p>
              <div>
                <OwnerProfileDialog profile={profile} />
              </div>
            </div>
          ) : null}
          <ul className="space-y-2 border-t border-border px-5 py-4 text-[14px] text-muted-foreground-subtle">
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success-strong" aria-hidden />
              Dữ liệu khu trọ của bạn tách riêng, nhân viên chỉ thấy khu được phân công.
            </li>
            <li className="flex items-start gap-2">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-info-strong" aria-hidden />
              Số CCCD của khách chỉ lưu dạng mã hóa và 4 số cuối.
            </li>
          </ul>
        </Card>

        {/* Bank accounts */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Landmark} tone="sky" size="sm" /> Tài khoản nhận tiền
            </CardTitle>
            {isOwner ? <AddBankAccountDialog hasAccount={accounts.length > 0} /> : null}
          </CardHeader>
          <div className="px-5 pb-5 pt-3">
            {accounts.length === 0 ? (
              <EmptyState compact icon={Landmark} title="Chưa có tài khoản" description="Thêm tài khoản ngân hàng để người thuê quét mã VietQR." />
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {accounts.map((a) => (
                  <li
                    key={a.id}
                    className={
                      a.is_default
                        ? "surface-hero rounded-2xl p-4"
                        : "rounded-2xl border border-border bg-surface-muted p-4"
                    }
                  >
                    <div className="relative flex items-start justify-between gap-2">
                      <span className="text-[13px] font-bold tracking-wide">{a.bank_code}</span>
                      {a.is_default ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[12px] font-bold text-brand-strong">
                          <BadgeCheck className="size-3.5" aria-hidden /> Mặc định
                        </span>
                      ) : null}
                    </div>
                    <p className="relative mt-5 font-display text-[20px] font-bold tabular-nums tracking-wider">{groupDigits(a.account_number)}</p>
                    <p className={a.is_default ? "relative text-[13px] font-semibold text-hero-muted" : "relative text-[13px] font-semibold text-muted-foreground-subtle"}>
                      {a.account_name} · {a.bank_name}
                    </p>
                    {isOwner && !a.is_default ? (
                      <MakeDefaultAccountButton
                        account={{ bankBin: a.bank_bin, bankCode: a.bank_code, bankName: a.bank_name, accountNumber: a.account_number, accountName: a.account_name }}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        {sepay ? <SepayCard {...sepay} hasAccount={accounts.length > 0} /> : null}

        {/* Electricity + water rates */}
        <Card className="lg:col-span-2 lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Zap} tone="coral" size="sm" /> Giá điện nước
            </CardTitle>
            <EditRatesDialog electricity={electricity} water={water} />
          </CardHeader>
          <div className="space-y-4 px-5 pb-5 pt-3">
            <RateSummary icon={Zap} tone="coral" label="Điện" unit="kWh" rate={electricity} />
            <RateSummary icon={Droplets} tone="sky" label="Nước" unit="m³" rate={water} />
            {hasPropertyRates ? <p className="text-[13px] text-muted-foreground-subtle">Có khu trọ đang dùng giá riêng. Giá ở đây áp dụng cho các khu còn lại.</p> : null}
          </div>
        </Card>

        {/* Services */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>
              <IconTile icon={ListChecks} tone="teal" size="sm" /> Dịch vụ hằng tháng
            </CardTitle>
            <EditServicesDialog services={serviceRows} />
          </CardHeader>
          <div className="px-3 pb-4 pt-2">
            {services.length === 0 ? (
              <EmptyState compact icon={ListChecks} title="Chưa có dịch vụ" description="Thêm điện, nước, internet… để hóa đơn tự tính." />
            ) : (
              <ul className="divide-y divide-border">
                {services.map((s) => {
                  const look = serviceLook(s.code, s.name);
                  return (
                    <li key={s.id} className="flex items-center gap-3 px-2 py-3">
                      <IconTile icon={look.icon} tone={s.is_active ? look.tone : "gray"} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{s.name}</span>
                        <span className="text-[13px] text-muted-foreground-subtle">
                          {s.pricing_type === "per_person" ? (
                            <span className="inline-flex items-center gap-1">
                              <Users className="size-3.5" aria-hidden /> Tính theo người
                            </span>
                          ) : (
                            `Tính theo ${s.unit}`
                          )}
                          {s.is_active ? "" : " · Đang tắt"}
                        </span>
                      </span>
                      <span className="whitespace-nowrap font-bold tabular-nums">
                        {formatVND(s.unit_price_amount)}
                        <span className="font-medium text-muted-foreground-subtle">/{s.unit}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* Appearance */}
        <Card className="lg:col-span-2 lg:self-start">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Palette} tone="coral" size="sm" /> Giao diện
            </CardTitle>
          </CardHeader>
          <div className="space-y-4 px-5 pb-5 pt-3">
            <MotionPreferenceControl />
            <p className="flex items-start gap-2 rounded-xl bg-surface-muted p-3 text-[13px] text-muted-foreground-subtle">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden />
              Đổi giao diện sáng/tối bằng nút mặt trăng ở thanh trên cùng.
            </p>
          </div>
        </Card>

        {isOwner ? <VerificationCard ownerId={ownerId} latest={latestVerification} /> : null}
      </div>
    </>
  );
}
