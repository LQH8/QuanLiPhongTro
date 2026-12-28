import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { mutations } from "@smarthost/api-client";
import { can, formatDateTime, formatVND, homePathFor, meterValuesText, ROOM_ASSET_CONDITION } from "@smarthost/shared";
import type { DepositSettlement, HandoverKind } from "@smarthost/types";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/layout/logo";
import { PrintButton } from "@/components/owner/print-button";
import { getSessionUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bản in biên bản bàn giao", robots: { index: false } };

/**
 * Print-friendly handover report (A4): move-in, move-out and the deposit settlement of one contract, with photos and
 * both signatures. Owner side (contract.manage) or the renter of that contract — RLS and storage RLS decide what loads;
 * photos are short-lived signed URLs, so the page is never cached.
 */
export default function PrintHandoverPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main id="main" className="relative z-10 mx-auto min-h-dvh max-w-4xl bg-surface px-6 py-8 text-foreground print:max-w-none print:px-0 print:py-0">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full rounded-2xl" />}>
        <PrintBody params={params} />
      </Suspense>
    </main>
  );
}

type View = mutations.HandoverReportView;
const KIND_TITLE: Record<HandoverKind, string> = { move_in: "Biên bản nhận phòng", move_out: "Biên bản trả phòng" };
const th = "border-b-2 border-border-strong px-2 py-2 text-left text-[12px] font-bold text-muted-foreground-subtle";
const td = "border-b border-border px-2 py-1.5 align-top text-[13px]";

function Problem({ message, back }: { message: string; back: string }) {
  return (
    <div className="rounded-2xl bg-danger-soft p-5 text-danger-strong">
      <p className="flex items-center gap-2 font-semibold">
        <TriangleAlert className="size-5" aria-hidden /> {message}
      </p>
      <Link href={back} className={cn(buttonVariants({ variant: "secondary" }), "mt-4")}>
        <ArrowLeft aria-hidden /> Quay lại
      </Link>
    </div>
  );
}

async function PrintBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/print/handover/${id}`)}`);
  const ownerSide = can(user.roles, "contract.manage") && !!user.ownerId;
  const back = ownerSide ? "/dashboard/contracts" : user.roles.includes("TENANT") ? "/portal/contract" : homePathFor(user.roles);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return <Problem message="Đường dẫn không hợp lệ." back={back} />;
  if (isDemoMode()) return <Problem message="Bản demo không có biên bản đã ký để in." back={back} />;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return <Problem message="Hệ thống chưa kết nối cơ sở dữ liệu." back={back} />;

  let title = "";
  let moveIn: View | null = null;
  let moveOut: View | null = null;
  let settlement: DepositSettlement | null = null;
  if (ownerSide) {
    const b = await mutations.getHandoverBundle(supabase, user.ownerId!, { contractId: id });
    if (!b.ok) return <Problem message={b.error.message} back={back} />;
    title = `Hợp đồng ${b.data.contract.contractNo} · phòng ${b.data.contract.roomCode} · ${b.data.contract.primaryTenantName}`;
    ({ moveIn, moveOut, settlement } = b.data);
  } else if (user.roles.includes("TENANT")) {
    const t = await mutations.getTenantHandovers(supabase);
    if (!t.ok) return <Problem message={t.error.message} back={back} />;
    const mine = t.data.find((x) => x.contractId === id);
    if (!mine) return <Problem message="Không tìm thấy biên bản hoặc bạn không có quyền xem." back={back} />;
    ({ moveIn, moveOut, settlement } = mine);
  } else {
    return <Problem message="Bạn không có quyền xem biên bản này." back={back} />;
  }
  const reports = [moveIn, moveOut].filter((r): r is View => !!r);
  if (!reports.length) return <Problem message="Hợp đồng này chưa có biên bản bàn giao." back={back} />;

  const paths = reports.flatMap((r) => [...r.items.flatMap((i) => i.photo_paths), r.tenant_signature_path ?? "", r.owner_signature_path ?? ""]).filter(Boolean);
  const urls: Record<string, string> = {};
  if (paths.length) {
    const signed = await supabase.storage.from("handover-files").createSignedUrls(paths, 600);
    for (const s of signed.data ?? []) if (s.path && s.signedUrl && !s.error) urls[s.path] = s.signedUrl;
  }

  return (
    <article className="grid gap-8 print:text-[12px]">
      <header className="flex items-start justify-between gap-4 border-b-2 border-primary pb-4">
        <div>
          <Logo />
          <h1 className="mt-3 font-display text-[26px] font-extrabold tracking-tight text-primary">Biên bản bàn giao phòng</h1>
          {title ? <p className="mt-1 text-[14px] text-muted-foreground-subtle">{title}</p> : null}
        </div>
        <PrintButton />
      </header>
      {reports.map((r) => (
        <section key={r.id} className="grid gap-3 break-inside-avoid-page">
          <h2 className="font-display text-xl font-bold text-primary">
            {KIND_TITLE[r.kind]}
            {r.status === "draft" ? <span className="ml-2 text-[14px] font-semibold text-warning-strong">(nháp, chưa ký)</span> : null}
          </h2>
          {r.kind === "move_in" && r.meter_values?.length ? <p className="text-[14px]">Số đồng hồ lúc nhận phòng: {meterValuesText(r.meter_values)}</p> : null}
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Thiết bị</th>
                <th className={th}>SL</th>
                <th className={th}>Tình trạng</th>
                {r.kind === "move_out" ? <th className={cn(th, "text-right")}>Đền bù</th> : null}
                <th className={th}>Ảnh</th>
              </tr>
            </thead>
            <tbody>
              {r.items.map((i) => (
                <tr key={i.id}>
                  <td className={td}>
                    <span className="font-semibold">{i.name}</span>
                    {i.note ? <span className="block text-muted-foreground">{i.note}</span> : null}
                  </td>
                  <td className={cn(td, "tabular-nums")}>{i.quantity}</td>
                  <td className={td}>
                    {ROOM_ASSET_CONDITION[i.condition].label}
                    {i.damaged_quantity ? ` · hỏng/thiếu ${i.damaged_quantity}` : ""}
                  </td>
                  {r.kind === "move_out" ? <td className={cn(td, "text-right tabular-nums")}>{formatVND(i.charge_amount)}</td> : null}
                  <td className={td}>
                    <span className="flex gap-1">
                      {i.photo_paths.map((p, n) =>
                        urls[p] ? (
                          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
                          <img key={p} src={urls[p]} alt={`Ảnh ${i.name} ${n + 1}`} className="size-20 rounded-lg object-cover" />
                        ) : null,
                      )}
                    </span>
                  </td>
                </tr>
              ))}
              {r.items.length === 0 ? (
                <tr>
                  <td className={td} colSpan={5}>
                    Không có thiết bị bàn giao.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
          {r.note ? <p className="text-[14px]">Ghi chú: {r.note}</p> : null}
          {r.status === "completed" ? (
            <div className="grid grid-cols-2 gap-6 pt-2">
              {[
                { label: "Người thuê", name: r.tenant_signed_name, path: r.tenant_signature_path },
                { label: "Chủ nhà / quản lý", name: null, path: r.owner_signature_path },
              ].map((s) => (
                <figure key={s.label} className="grid gap-1 text-center">
                  <figcaption className="text-[13px] font-semibold">{s.label}</figcaption>
                  {s.path && urls[s.path] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
                    <img src={urls[s.path]} alt={`Chữ ký ${s.label}`} className="mx-auto h-24 object-contain" />
                  ) : (
                    <span className="h-24" />
                  )}
                  {s.name ? <span className="text-[13px]">{s.name}</span> : null}
                </figure>
              ))}
              <p className="col-span-2 text-center text-[12px] text-muted-foreground-subtle">
                Ký lúc {r.completed_at ? formatDateTime(r.completed_at) : ""}
              </p>
            </div>
          ) : null}
        </section>
      ))}
      {settlement ? (
        <section className="grid gap-2 break-inside-avoid-page">
          <h2 className="font-display text-xl font-bold text-primary">Quyết toán tiền cọc</h2>
          <dl className="grid max-w-md gap-1.5 text-[14px]">
            {[
              ["Tiền cọc", formatVND(settlement.deposit_amount)],
              ["Trừ nợ hóa đơn", `− ${formatVND(settlement.debt_offset_amount)}`],
              ["Trừ đền bù thiết bị", `− ${formatVND(settlement.damage_covered_amount)}`],
              [
                settlement.refund_method === "bank_transfer" ? "Hoàn lại (chuyển khoản)" : "Hoàn lại (tiền mặt)",
                formatVND(settlement.refund_amount),
              ],
              ...(settlement.damage_unpaid_amount ? [["Khách còn nợ đền bù", formatVND(settlement.damage_unpaid_amount)]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-border py-1">
                <dt>{k}</dt>
                <dd className="font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[12px] text-muted-foreground-subtle">Quyết toán lúc {formatDateTime(settlement.settled_at)}</p>
        </section>
      ) : null}
    </article>
  );
}
