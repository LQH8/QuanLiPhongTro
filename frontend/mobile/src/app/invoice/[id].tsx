import { router, useLocalSearchParams } from "expo-router";
import { Banknote, BadgePercent, Droplets, Home, Landmark, Receipt, Wrench, Zap } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { formatDate, formatDateTime, formatNumber, formatPeriod, formatVND, INVOICE_STATUS, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import type { InvoiceDetail, InvoiceItemType, Payment } from "@smarthost/types";
import {
  AppText,
  Button,
  EmptyState,
  FadeIn,
  IconTile,
  MoneyText,
  PaidState,
  Plate,
  ProgressFill,
  QueryView,
  Screen,
  SectionHeader,
  StatusBadge,
  usePaidTransition,
  VerifiedBadge,
  type TileTone,
} from "@/components";
import { useTenantInvoice } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

const timeFormatter = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false });

/** hh:mm in Vietnam time. */
function hourMinute(iso: string) {
  return timeFormatter.format(new Date(iso));
}

/** Only a payment the bank webhook matched (not typed in by a person) and still confirmed earns the verified badge. */
function isBankMatched(p: Payment) {
  return p.webhook_event_id != null && p.status === "confirmed";
}

const ITEM_ICON: Record<InvoiceItemType, { icon: typeof Zap; tone: TileTone }> = {
  rent: { icon: Home, tone: "navy" },
  electricity: { icon: Zap, tone: "amber" },
  water: { icon: Droplets, tone: "blue" },
  service: { icon: Wrench, tone: "gray" },
  other: { icon: Receipt, tone: "gray" },
  discount: { icon: BadgePercent, tone: "green" },
};

/** Paid in full (status paid, or nothing left on a real invoice). */
function isPaidInvoice(inv: InvoiceDetail) {
  return inv.status === "paid" || (inv.outstandingAmount <= 0 && inv.total_amount > 0 && inv.status !== "void" && inv.status !== "draft");
}

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useTenantInvoice(id ?? "");
  const { colors } = useTheme();
  // celebrate only when the invoice turns paid while this screen is open
  const celebrate = usePaidTransition(query.data ? isPaidInvoice(query.data) : undefined);
  return (
    <Screen
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      footer={
        query.data && query.data.outstandingAmount > 0 ? (
          <Button title="Thanh toán bằng QR" size="lg" haptic="medium" onPress={() => router.push({ pathname: "/pay/[id]", params: { id: query.data!.id } })} />
        ) : undefined
      }>
      <QueryView query={query}>
        {(inv) => {
          if (!inv) return <EmptyState title="Không tìm thấy hóa đơn" />;
          const owes = inv.outstandingAmount > 0;
          const paid = isPaidInvoice(inv);
          const partial = owes && inv.paid_amount > 0 && inv.total_amount > 0;
          return (
            <>
              {paid ? (
                <PaidState subtitle={`${formatPeriod(inv.period)} · Phòng ${inv.roomCode}`} amount={inv.total_amount} celebrate={celebrate}>
                  <AppText variant="caption" tone="muted" align="center" selectable>
                    {inv.invoice_no}
                  </AppText>
                </PaidState>
              ) : (
                <Plate style={styles.head}>
                  <View style={styles.headRow}>
                    <AppText variant="subheading" accessibilityRole="header">
                      {formatPeriod(inv.period)} · Phòng {inv.roomCode}
                    </AppText>
                    <StatusBadge meta={INVOICE_STATUS[inv.status]} />
                  </View>
                  <View style={{ gap: 2 }}>
                    <AppText variant="body" tone="muted">
                      {owes ? "Còn phải trả" : "Tổng cộng"}
                    </AppText>
                    <MoneyText
                      amount={owes ? inv.outstandingAmount : inv.total_amount}
                      variant="display"
                      tone={owes ? "default" : "success"}
                      adjustsFontSizeToFit
                      numberOfLines={1}
                    />
                  </View>
                  {partial ? (
                    <View style={{ gap: 6 }}>
                      <AppText variant="caption" tone="muted">
                        Đã trả {formatVND(inv.paid_amount)} / {formatVND(inv.total_amount)}
                      </AppText>
                      <ProgressFill
                        ratio={inv.paid_amount / inv.total_amount}
                        accessibilityLabel={`Đã trả ${formatVND(inv.paid_amount)} trên ${formatVND(inv.total_amount)}`}
                      />
                    </View>
                  ) : null}
                  {owes && inv.due_date ? (
                    <AppText variant="body" tone="muted">
                      Hạn {formatDate(inv.due_date)}
                    </AppText>
                  ) : null}
                  <AppText variant="caption" tone="muted" selectable>
                    {inv.invoice_no}
                  </AppText>
                </Plate>
              )}

              <SectionHeader title="Các khoản" />
              <Plate style={{ gap: 0 }}>
                {inv.items.map((item, i) => {
                  const look = ITEM_ICON[item.item_type] ?? ITEM_ICON.other;
                  const metered = item.item_type === "electricity" || item.item_type === "water";
                  return (
                    <FadeIn key={item.id} index={i} style={[styles.item, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                      <IconTile icon={look.icon} tone={look.tone} size={40} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant="body">{item.description}</AppText>
                        {item.quantity !== 1 || metered ? (
                          <AppText variant="caption" tone="muted">
                            {formatNumber(item.quantity)} × <MoneyText amount={item.unit_price_amount} variant="caption" tone="muted" />
                          </AppText>
                        ) : null}
                      </View>
                      <MoneyText
                        amount={item.item_type === "discount" ? -Math.abs(item.amount) : item.amount}
                        variant="bodyStrong"
                        tone={item.item_type === "discount" ? "success" : "default"}
                      />
                    </FadeIn>
                  );
                })}
                <View style={[styles.total, { borderTopColor: colors.rule }]}>
                  {inv.discount_amount > 0 ? <MoneyLine label="Giảm trừ" amount={-inv.discount_amount} /> : null}
                  <MoneyLine label="Tổng cộng" amount={inv.total_amount} strong />
                  {inv.paid_amount > 0 ? <MoneyLine label="Đã trả" amount={inv.paid_amount} /> : null}
                  {owes ? <MoneyLine label="Còn phải trả" amount={inv.outstandingAmount} strong /> : null}
                </View>
              </Plate>

              {inv.payments.length ? (
                <>
                  <SectionHeader title="Thanh toán" />
                  <Plate style={{ gap: 0 }}>
                    {inv.payments.map((p, i) => {
                      const reversed = p.status === "reversed";
                      const bank = p.method === "bank_transfer";
                      return (
                        <View key={p.id} style={[styles.pay, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                          <View style={styles.payRow}>
                            <IconTile icon={bank ? Landmark : Banknote} tone={reversed ? "gray" : "green"} size={40} />
                            <View style={{ flex: 1 }}>
                              <AppText variant="bodyStrong">{PAYMENT_METHOD_LABEL[p.method]}</AppText>
                              <AppText variant="caption" tone="muted">
                                {formatDateTime(p.paid_at)}
                                {reversed ? " · đã hoàn" : ""}
                              </AppText>
                            </View>
                            <MoneyText
                              amount={p.amount}
                              variant="bodyStrong"
                              tone={reversed ? "muted" : "success"}
                              style={reversed ? { textDecorationLine: "line-through" } : undefined}
                            />
                          </View>
                          {isBankMatched(p) ? (
                            <VerifiedBadge
                              text={`Đã thu · khớp ngân hàng ${hourMinute(p.paid_at)}`}
                              accessibilityLabel={`Đã thu, khớp giao dịch ngân hàng lúc ${formatDateTime(p.paid_at)}`}
                              style={{ marginLeft: 52 }}
                            />
                          ) : null}
                        </View>
                      );
                    })}
                  </Plate>
                </>
              ) : null}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

function MoneyLine({ label, amount, strong }: { label: string; amount: number; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <AppText variant={strong ? "bodyStrong" : "body"} tone={strong ? "default" : "muted"}>
        {label}
      </AppText>
      <MoneyText amount={amount} variant={strong ? "heading" : "body"} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: 10, paddingVertical: 20 },
  headRow: { alignItems: "flex-start", gap: 8 },
  line: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, minHeight: 32 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  total: { borderTopWidth: 1, paddingTop: 12, gap: 4 },
  pay: { gap: 8, paddingVertical: 12 },
  payRow: { flexDirection: "row", alignItems: "center", gap: 12 },
});
