import { router } from "expo-router";
import { ReceiptText } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { displayInvoiceStatus, formatDate, formatInvoicePeriod } from "@smarthost/shared";
import { AppText, EmptyState, FadeIn, IconTile, MoneyText, Plate, QueryView, Screen, StatusBadge, type TileTone } from "@/components";
import { useTenantInvoices } from "@/hooks/use-tenant";
import { useTheme } from "@/theme";

function toneFor(status: string, owes: boolean): TileTone {
  if (status === "overdue") return "red";
  if (!owes) return "green";
  return "teal";
}

export default function Invoices() {
  const query = useTenantInvoices();
  const { colors } = useTheme();
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>
        {(invoices) =>
          invoices.length === 0 ? (
            <EmptyState title="Chưa có hóa đơn" description="Hóa đơn tháng sẽ hiện ở đây ngay khi chủ nhà phát hành." />
          ) : (
            <Plate flush>
              {invoices.map((inv, i) => {
                const owes = inv.outstandingAmount > 0;
                // effective status: past due + unpaid = "Quá hạn" (same rule as web and the overdue job)
                const status = displayInvoiceStatus(inv);
                const late = status.status === "overdue";
                return (
                  <FadeIn key={inv.id} index={i}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Hóa đơn ${formatInvoicePeriod(inv)}, ${status.label}`}
                      onPress={() => router.push({ pathname: "/invoice/[id]", params: { id: inv.id } })}
                      style={({ pressed }) => [
                        styles.row,
                        i > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                        { backgroundColor: pressed ? colors.surfacePressed : "transparent" },
                      ]}>
                      <IconTile icon={ReceiptText} tone={toneFor(status.status, owes)} size={44} />
                      <View style={styles.main}>
                        <AppText variant="subheading" numberOfLines={1}>
                          {formatInvoicePeriod(inv)}
                        </AppText>
                        {owes && inv.due_date ? (
                          <AppText variant="caption" tone={late ? "danger" : "muted"}>
                            Hạn {formatDate(inv.due_date)}
                            {late ? ` · quá hạn ${status.overdueDays} ngày` : ""}
                          </AppText>
                        ) : null}
                        <StatusBadge meta={status} />
                      </View>
                      <MoneyText amount={owes ? inv.outstandingAmount : inv.total_amount} variant="subheading" />
                    </Pressable>
                  </FadeIn>
                );
              })}
            </Plate>
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 14, minHeight: 76 },
  main: { flex: 1, gap: 4, alignItems: "flex-start" },
});
