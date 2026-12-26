import Link from "next/link";
import { Activity, Bot, CircleAlert, Clock3, Landmark, Sparkles, Timer } from "lucide-react";
import { AI_COST_ASSUMPTION, CRON_STATUS, formatDateTime, formatNumber, formatVND, WEBHOOK_MATCH_STATUS, type StatusMeta } from "@smarthost/shared";
import type { WebhookMatchStatus } from "@smarthost/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { Badge, StatusBadge, StatusIcon } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/states";
import { AdminStat, AdminTitle } from "@/components/admin/admin-ui";
import { adminContext, sp, type SearchParams } from "@/lib/page";
import { cn } from "@/lib/utils";
import type { SystemMonitoring } from "@smarthost/types";

export const metadata = { title: "Giám sát hệ thống" };

const RANGES = [1, 7, 30] as const;

const CRON_LABEL: Record<string, string> = {
  "mark-overdue": "Đánh dấu hóa đơn quá hạn",
  "remind-due-invoices": "Nhắc hóa đơn sắp đến hạn và quá hạn",
  "send-push": "Gửi thông báo đẩy còn chờ",
  "purge-viewing-requests": "Xóa thông tin khách xem phòng quá 180 ngày",
  "activate-contracts": "Chuyển phòng đã cọc sang đang thuê",
};

type Problem = SystemMonitoring["webhooks"]["problems"][number];

function matchMeta(status: string): StatusMeta {
  return WEBHOOK_MATCH_STATUS[status as WebhookMatchStatus] ?? { label: status, tone: "neutral" };
}

export default async function AdminMonitoringPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = Number(sp(await searchParams, "days"));
  const days = (RANGES as readonly number[]).includes(raw) ? raw : 7;
  const { ds } = await adminContext();
  const m = await ds.getSystemMonitoring({ days });
  const totalWebhooks = Object.values(m.webhooks.byStatus).reduce((a, b) => a + b, 0);
  const needsHand = (m.webhooks.byStatus.unmatched ?? 0) + (m.webhooks.byStatus.manual ?? 0);
  const maxDay = Math.max(1, ...m.ai.byDay.map((d) => d.messages));
  const failedJobs = m.cron.latest.filter((j) => j.status === "failed").length;

  const problemColumns: Column<Problem>[] = [
    { key: "when", header: "Thời điểm", nowrap: true, mobile: "subtitle", cell: (p) => formatDateTime(p.receivedAt) },
    { key: "amount", header: "Số tiền", align: "right", nowrap: true, mobile: "value", cell: (p) => (p.transferType === "out" ? `−${formatVND(p.amount)}` : formatVND(p.amount)) },
    { key: "owner", header: "Chủ nhà · TK", mobile: "title", cell: (p) => `${p.ownerName ?? "Chưa rõ chủ nhà"} · ••${p.accountLast4}` },
    { key: "status", header: "Trạng thái", mobile: "badge", cell: (p) => <StatusBadge status={p.matchStatus} map={{ [p.matchStatus]: matchMeta(p.matchStatus) }} /> },
    { key: "error", header: "Lỗi", cell: (p) => (p.error ? <code className="text-[13px] text-danger-strong">{p.error}</code> : <span className="text-muted-foreground">—</span>) },
  ];

  return (
    <div className="space-y-5">
      <AdminTitle
        title="Giám sát hệ thống"
        icon={Activity}
        tone="sky"
        sub={`Webhook SePay, Trợ lý AI và tác vụ định kỳ · ${days === 1 ? "24 giờ qua" : `${days} ngày qua`}`}
        actions={
          <nav aria-label="Khoảng thời gian" className="flex gap-1 rounded-full border border-border bg-surface p-1">
            {RANGES.map((d) => (
              <Link
                key={d}
                href={`/admin/monitoring?days=${d}`}
                aria-current={d === days ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-[14px] font-semibold",
                  d === days ? "bg-primary text-primary-foreground" : "text-muted-foreground-subtle hover:text-foreground",
                )}
              >
                {d === 1 ? "24 giờ" : `${d} ngày`}
              </Link>
            ))}
          </nav>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AdminStat label="Webhook nhận được" value={formatNumber(totalWebhooks)} icon={Landmark} iconTone="teal" />
        <AdminStat label="Chưa khớp / cần xử lý tay" value={formatNumber(needsHand)} icon={CircleAlert} iconTone="amber" tone={needsHand ? "warning" : "default"} />
        <AdminStat label="Tin nhắn AI" value={formatNumber(m.ai.userMessages + m.ai.assistantMessages)} icon={Bot} iconTone="blue" />
        <AdminStat label="Tác vụ định kỳ lỗi" value={formatNumber(m.cron.failures.length)} icon={Timer} iconTone={m.cron.failures.length ? "red" : "green"} tone={m.cron.failures.length ? "warning" : "success"} />
      </div>

      <Card accent={needsHand || m.webhooks.withError ? "warning" : undefined}>
        <CardHeader>
          <CardTitle>
            <IconTile icon={Landmark} tone="teal" size="sm" /> Webhook SePay
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {Object.entries(m.webhooks.byStatus).map(([status, n]) => {
              const meta = matchMeta(status);
              return (
                <Badge key={status} tone={meta.tone}>
                  <StatusIcon tone={meta.tone} /> {meta.label}: {n}
                </Badge>
              );
            })}
          </div>
        </CardHeader>
        {m.webhooks.problems.length === 0 ? (
          <EmptyState compact icon={Landmark} title="Không có webhook lỗi hay chưa khớp" description="Mọi giao dịch ngân hàng báo về đã được ghi đúng hóa đơn." />
        ) : (
          <>
            <p className="px-5 pb-3 text-[14px] text-muted-foreground-subtle">
              {m.webhooks.withError} webhook có lỗi. Nội dung chuyển khoản không hiển thị ở đây; chủ nhà khớp tay trong mục Thanh toán của họ.
            </p>
            <DataTable caption="Webhook lỗi hoặc chưa khớp" rows={m.webhooks.problems} rowKey={(p) => p.id} columns={problemColumns} />
          </>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Sparkles} tone="blue" size="sm" /> Trợ lý AI
            </CardTitle>
            <Badge tone="info">{m.ai.activeOwners} chủ nhà đang dùng</Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 text-[15px] sm:grid-cols-4">
              {[
                ["Cuộc trò chuyện", formatNumber(m.ai.conversations)],
                ["Câu hỏi", formatNumber(m.ai.userMessages)],
                ["Token vào", formatNumber(m.ai.tokensIn)],
                ["Token ra", formatNumber(m.ai.tokensOut)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-surface-muted px-3 py-2.5">
                  <dt className="text-[13px] text-muted-foreground-subtle">{k}</dt>
                  <dd className="font-display text-[20px] font-extrabold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="rounded-2xl border border-border px-4 py-3">
              <p className="text-[14px] text-muted-foreground-subtle">Chi phí ước tính</p>
              <p className="font-display text-[26px] font-extrabold tabular-nums text-primary">{formatVND(m.ai.estimatedCostAmount)}</p>
              <p className="text-[13px] text-muted-foreground">
                Giả định {formatVND(AI_COST_ASSUMPTION.inputPerMillionAmount)}/1 triệu token vào và {formatVND(AI_COST_ASSUMPTION.outputPerMillionAmount)}/1 triệu token ra —
                không phải hóa đơn thật của nhà cung cấp.
              </p>
            </div>
            {m.ai.byDay.length ? (
              <ul className="flex h-32 items-end gap-1.5" aria-label="Tin nhắn AI theo ngày">
                {m.ai.byDay.map((d) => (
                  <li key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${d.day}: ${d.messages} tin nhắn`}>
                    <span className="text-[12px] font-bold tabular-nums">{d.messages}</span>
                    <span aria-hidden className="w-full max-w-8 rounded-t-lg bg-chart-1" style={{ height: `${Math.max(4, (d.messages / maxDay) * 80)}px` }} />
                    <span className="text-[11px] text-muted-foreground">{d.day.slice(8, 10)}/{d.day.slice(5, 7)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[15px] text-muted-foreground-subtle">Chưa có tin nhắn AI trong khoảng này.</p>
            )}
          </CardContent>
        </Card>

        <Card accent={failedJobs ? "warning" : undefined}>
          <CardHeader>
            <CardTitle>
              <IconTile icon={Clock3} tone="navy" size="sm" /> Tác vụ định kỳ
            </CardTitle>
            <Badge>{m.cron.runs} lần chạy</Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            {m.cron.latest.length === 0 ? (
              <p className="text-[15px] text-muted-foreground-subtle">Chưa có lần chạy nào được ghi lại.</p>
            ) : (
              <ul className="divide-y divide-border">
                {m.cron.latest.map((j) => (
                  <li key={j.jobName} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-semibold">{CRON_LABEL[j.jobName] ?? j.jobName}</span>
                      <span className="block text-[14px] text-muted-foreground-subtle">
                        Lần gần nhất {formatDateTime(j.startedAt)}
                        {j.rowsAffected !== null ? ` · ${j.rowsAffected} dòng` : ""}
                      </span>
                      {j.error ? <code className="mt-1 block text-[13px] text-danger-strong">{j.error}</code> : null}
                    </span>
                    <StatusBadge status={j.status} map={CRON_STATUS} />
                  </li>
                ))}
              </ul>
            )}
            {m.cron.failures.length ? (
              <div>
                <h3 className="mb-2 text-[15px] font-semibold">Lần chạy lỗi gần đây</h3>
                <ul className="space-y-2">
                  {m.cron.failures.map((f) => (
                    <li key={f.id} className="rounded-2xl bg-danger-soft px-4 py-2.5 text-[14px] text-danger-strong">
                      <StatusIcon tone="danger" className="mr-1.5 inline" />
                      {CRON_LABEL[f.jobName] ?? f.jobName} · {formatDateTime(f.startedAt)}
                      {f.error ? ` · ${f.error}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
