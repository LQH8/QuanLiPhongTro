import { router } from "expo-router";
import { Bell, Droplets, FileText, History, ReceiptText, Wrench, Zap } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatDate, formatNumber, formatPeriod, INVOICE_STATUS, UTILITY_LABEL, calcConsumption } from "@smarthost/shared";
import type { TenantHome } from "@smarthost/types";
import {
  AnimatedNumber,
  AppText,
  Button,
  EmptyState,
  FadeIn,
  IconTile,
  Plate,
  PressableScale,
  QueryView,
  Screen,
  SectionHeader,
  StatusBadge,
  type TileTone,
} from "@/components";
import { useTenantHome } from "@/hooks/use-tenant";
import { useAuth } from "@/providers/auth-provider";
import { useTheme } from "@/theme";

export default function Home() {
  const query = useTenantHome();
  const { user } = useAuth();
  const { colors } = useTheme();
  const firstName = (user?.fullName ?? "").trim().split(/\s+/).at(-1) ?? "";
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <AppText variant="title" numberOfLines={1}>
              {firstName ? `Chào ${firstName}` : "Xin chào"}
            </AppText>
            {query.data?.room ? (
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                Phòng {query.data.room.code} · {query.data.room.buildingName} · {query.data.room.propertyName}
              </AppText>
            ) : null}
          </View>
          <NotificationBell count={query.data?.unreadNotifications ?? 0} />
        </View>
        <QueryView query={query}>{(home) => (home ? <HomeContent home={home} /> : <NotLinked />)}</QueryView>
      </Screen>
    </SafeAreaView>
  );
}

function NotificationBell({ count }: { count: number }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `Thông báo, ${count} chưa đọc` : "Thông báo"}
      onPress={() => router.push("/notifications")}
      style={({ pressed }) => [
        styles.bell,
        { borderColor: colors.border, borderRadius: radius.md, backgroundColor: pressed ? colors.surfacePressed : colors.surface },
      ]}>
      <Bell size={20} strokeWidth={1.75} color={colors.primary} />
      {count > 0 ? (
        <View style={[styles.count, { backgroundColor: colors.accent }]}>
          <AppText variant="caption" style={{ color: colors.accentForeground, fontSize: 12, lineHeight: 16 }}>
            {count > 9 ? "9+" : count}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

function NotLinked() {
  return (
    <EmptyState
      title="Tài khoản chưa liên kết phòng"
      description="Chủ nhà cần mời bạn vào hợp đồng thuê (đúng email đã đăng ký). Sau khi bạn chấp nhận lời mời, phòng và hóa đơn sẽ hiện ở đây."
    />
  );
}

type Shortcut = { label: string; icon: typeof Zap; tone: TileTone; go: () => void; badge?: number };

function HomeContent({ home }: { home: TenantHome }) {
  const { colors, radius } = useTheme();
  const invoice = home.currentInvoice;
  const e = home.latestReadings.electricity;
  const w = home.latestReadings.water;
  const owes = !!invoice && invoice.outstandingAmount > 0;
  const shortcuts: Shortcut[] = [
    { label: "Hóa đơn", icon: ReceiptText, tone: "blue", go: () => router.push("/invoices") },
    { label: "Báo sửa", icon: Wrench, tone: "red", go: () => router.push("/maintenance-request"), badge: home.openMaintenance },
    { label: "Hợp đồng", icon: FileText, tone: "navy", go: () => router.push("/contract") },
    { label: "Điện nước", icon: Zap, tone: "amber", go: () => router.push("/utilities") },
    { label: "Thông báo", icon: Bell, tone: "blue", go: () => router.push("/notifications"), badge: home.unreadNotifications },
    { label: "Lịch sử trả", icon: History, tone: "green", go: () => router.push("/transactions") },
  ];
  return (
    <>
      {/* 1 — this month's bill: how much, by when, one big button */}
      <FadeIn>
        <Plate style={styles.bill}>
          <View style={styles.billHead}>
            <AppText variant="subheading" style={{ flex: 1 }} accessibilityRole="header">
              {invoice ? `Hóa đơn ${formatPeriod(invoice.period).toLocaleLowerCase("vi-VN")}` : "Tiền phòng"}
            </AppText>
            {invoice ? <StatusBadge meta={INVOICE_STATUS[invoice.status]} /> : null}
          </View>
          <AnimatedNumber value={home.outstandingAmount} variant="display" tone={owes ? "default" : "success"} />
          {invoice?.due_date && owes ? (
            <AppText variant="body" tone="muted">
              Hạn đóng {formatDate(invoice.due_date)}
            </AppText>
          ) : !owes ? (
            <AppText variant="body" tone="success">
              Bạn đã đóng đủ tiền
            </AppText>
          ) : null}
          {owes ? (
            <Button
              title="Thanh toán bằng QR"
              size="lg"
              fullWidth
              haptic="medium"
              onPress={() => router.push({ pathname: "/pay/[id]", params: { id: invoice.id } })}
            />
          ) : null}
          {invoice ? (
            <Button title="Xem chi tiết" variant="ghost" onPress={() => router.push({ pathname: "/invoice/[id]", params: { id: invoice.id } })} />
          ) : null}
        </Plate>
      </FadeIn>

      {/* 2 — shortcuts: big icon + one word */}
      <View style={styles.grid}>
        {shortcuts.map((sc, i) => (
          <FadeIn key={sc.label} index={i + 1} style={styles.cell}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={sc.badge ? `${sc.label}, ${sc.badge} mới` : sc.label}
              onPress={sc.go}
              style={({ pressed }) => [
                styles.cellInner,
                { backgroundColor: pressed ? colors.surfacePressed : colors.surface, borderColor: colors.border, borderRadius: radius.lg },
              ]}>
              <View>
                <IconTile icon={sc.icon} tone={sc.tone} size={48} />
                {sc.badge ? (
                  <View style={[styles.dot, { backgroundColor: colors.danger, borderColor: colors.surface }]}>
                    <AppText variant="caption" style={{ color: colors.primaryForeground, fontSize: 11, lineHeight: 14 }}>
                      {sc.badge > 9 ? "9+" : sc.badge}
                    </AppText>
                  </View>
                ) : null}
              </View>
              <AppText variant="caption" style={styles.cellText} numberOfLines={1}>
                {sc.label}
              </AppText>
            </PressableScale>
          </FadeIn>
        ))}
      </View>

      {/* 3 — latest readings, compact */}
      <SectionHeader title="Điện nước tháng này" actionLabel="Xem thêm" onAction={() => router.push("/utilities")} />
      <FadeIn index={shortcuts.length + 1} style={styles.meters}>
        <Plate style={styles.meter}>
          <IconTile icon={Zap} tone="amber" size={40} />
          <View style={{ flex: 1 }}>
            <AppText variant="caption" tone="muted">
              {UTILITY_LABEL.electricity.label}
            </AppText>
            <AppText variant="heading" numberOfLines={1}>
              {e ? `${formatNumber(calcConsumption(e))} ${UTILITY_LABEL.electricity.unit}` : "—"}
            </AppText>
          </View>
        </Plate>
        <Plate style={styles.meter}>
          <IconTile icon={Droplets} tone="blue" size={40} />
          <View style={{ flex: 1 }}>
            <AppText variant="caption" tone="muted">
              {UTILITY_LABEL.water.label}
            </AppText>
            <AppText variant="heading" numberOfLines={1}>
              {w ? `${formatNumber(calcConsumption(w))} ${UTILITY_LABEL.water.unit}` : "—"}
            </AppText>
          </View>
        </Plate>
      </FadeIn>
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  bell: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  count: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  bill: { gap: 10, paddingVertical: 20 },
  billHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "30%", flexGrow: 1 },
  cellInner: { alignItems: "center", gap: 8, paddingVertical: 16, borderWidth: 1 },
  cellText: { fontWeight: "600" },
  dot: {
    position: "absolute",
    top: -6,
    right: -8,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  meters: { flexDirection: "row", gap: 10 },
  meter: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
});
