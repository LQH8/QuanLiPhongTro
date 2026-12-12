import { Banknote, Landmark } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { formatDateTime, PAYMENT_METHOD_LABEL } from "@smarthost/shared";
import { AppText, EmptyState, FadeIn, IconTile, MoneyText, Plate, QueryView, Screen, VerifiedBadge } from "@/components";
import { useTenantPayments } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

const timeFormatter = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", hour12: false });

export default function Transactions() {
  const query = useTenantPayments();
  const { colors } = useTheme();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(payments) => {
          if (payments.length === 0) return <EmptyState title="Chưa có giao dịch" description="Khi bạn chuyển khoản theo mã QR, giao dịch sẽ hiện ở đây." />;
          // matched by the bank webhook (not a manual entry) and still confirmed
          const matched = payments.filter((p) => p.status === "confirmed" && p.webhook_event_id != null);
          const latest = matched.reduce<(typeof matched)[number] | null>((a, b) => (!a || b.paid_at > a.paid_at ? b : a), null);
          return (
            <Plate flush>
              {payments.map((p, i) => {
                const reversed = p.status === "reversed";
                const bankMatched = p.status === "confirmed" && p.webhook_event_id != null;
                const isLatest = latest?.id === p.id;
                return (
                  <FadeIn key={p.id} index={i} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                    <IconTile icon={p.method === "cash" ? Banknote : Landmark} tone={reversed ? "gray" : "green"} size={48} />
                    <View style={styles.main}>
                      <View style={styles.top}>
                        <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                          {p.invoiceNo}
                        </AppText>
                        <MoneyText
                          amount={p.amount}
                          variant="subheading"
                          tone={reversed ? "muted" : "success"}
                          style={reversed ? { textDecorationLine: "line-through" } : undefined}
                        />
                      </View>
                      <AppText variant="caption" tone="muted">
                        {formatDateTime(p.paid_at)}
                      </AppText>
                      {reversed ? (
                        <AppText variant="caption" tone="danger">
                          ↩ Đã đảo giao dịch (hoàn)
                        </AppText>
                      ) : isLatest ? (
                        <VerifiedBadge
                          tone="info"
                          text={`Đã xác minh ngân hàng · ${timeFormatter.format(new Date(p.paid_at))}`}
                          accessibilityLabel={`Đã thu, khớp giao dịch ngân hàng lúc ${formatDateTime(p.paid_at)}`}
                          style={{ marginTop: 4 }}
                        />
                      ) : bankMatched ? (
                        <VerifiedBadge tone="info" text="Đã xác minh ngân hàng" shine={false} style={{ marginTop: 4 }} />
                      ) : (
                        <AppText variant="caption" tone="muted">
                          {PAYMENT_METHOD_LABEL[p.method]}
                        </AppText>
                      )}
                    </View>
                  </FadeIn>
                );
              })}
            </Plate>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 14, minHeight: 76 },
  main: { flex: 1, gap: 2 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
});
