import { Banknote, Landmark, Wallet } from "lucide-react";
import { formatDateTime, formatVND, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MatchedMarker } from "@/components/ui/seal";
import { EmptyState } from "@/components/ui/states";
import { AdminTitle, FigureStrip } from "@/components/admin/admin-ui";
import { DataTable } from "@/components/ui/table";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { adminContext } from "@/lib/page";
import { isBankMatched } from "@/lib/payments";
import { cn } from "@/lib/utils";

export const metadata = { title: "Giao dịch" };

export default async function AdminTransactionsPage() {
  const { ds } = await adminContext();
  const payments = await ds.listPlatformPayments();
  const confirmed = payments.filter((p) => p.status === "confirmed");
  const total = confirmed.reduce((s, p) => s + p.amount, 0);
  const bank = confirmed.filter(isBankMatched).length;
  const cash = confirmed.filter((p) => p.method === "cash").length;
  const reversed = payments.length - confirmed.length;
  return (
    <>
      <AdminTitle title="Giao dịch" icon={Wallet} tone="green" sub={`${payments.length} giao dịch gần nhất trên toàn hệ thống`} />
      {payments.length === 0 ? (
        <Card>
          <EmptyState icon={Wallet} title="Chưa có giao dịch" />
        </Card>
      ) : (
        <div className="space-y-5">
          <FigureStrip
            items={[
              { label: "Tổng đã ghi nhận", value: <AnimatedNumber value={total} />, icon: Wallet, tone: "green" },
              { label: "Khớp ngân hàng tự động", value: bank, icon: Landmark, tone: "sky", hint: confirmed.length ? `${Math.round((bank / confirmed.length) * 100)}% giao dịch` : undefined },
              { label: "Tiền mặt", value: cash, icon: Banknote, tone: "amber" },
              { label: "Đã đảo", value: reversed, icon: Wallet, tone: reversed ? "red" : "gray" },
            ]}
          />
          <Card>
            <DataTable
              caption="Giao dịch toàn hệ thống"
              rows={payments}
              rowKey={(p) => p.id}
              columns={[
                { key: "t", header: "Thời gian", primary: true, cell: (p) => formatDateTime(p.paid_at) },
                { key: "owner", header: "Chủ nhà", cell: (p) => p.ownerName ?? "Không rõ" },
                { key: "inv", header: "Hóa đơn", cell: (p) => <span className="tabular-nums">{p.invoiceNo}</span> },
                {
                  key: "m",
                  header: "Hình thức",
                  cell: (p) => (
                    <span className="flex flex-col items-start gap-1">
                      {PAYMENT_METHOD_LABEL[p.method]}
                      {isBankMatched(p) ? <MatchedMarker /> : null}
                      {p.status === "reversed" ? <Badge tone="danger">Đã đảo</Badge> : null}
                    </span>
                  ),
                },
                {
                  key: "a",
                  header: "Số tiền",
                  align: "right",
                  cell: (p) => (
                    <span className={cn("font-bold tabular-nums", p.status === "reversed" ? "text-muted-foreground line-through" : "text-success-strong")}>{formatVND(p.amount)}</span>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}
    </>
  );
}
