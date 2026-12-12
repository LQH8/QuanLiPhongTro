import { router } from "expo-router";
import { Bell, CalendarClock, ChevronRight, CircleCheck, Droplets, FileText, History, ReceiptText, Sparkles, Wrench, Zap } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatDate, formatNumber, formatPeriod, formatVND, INVOICE_STATUS, UTILITY_LABEL, calcConsumption } from "@smarthost/shared";
import type { TenantHome } from "@smarthost/types";
import {
  AnimatedNumber,
  AppText,
  Button,
  EmptyState,
  FadeIn,
  HeroCard,
  HeroChip,
  IconTile,
  Plate,
  PressableScale,
  PushBanner,
  QueryView,
  Screen,
  SectionHeader,
  StatusBadge,
  tileColors,
  type PushPreview,
  type TileTone,
} from "@/components";
import { useTenantHome } from "@/hooks/use-tenant";
import { useAuth } from "@/providers/auth-provider";
import { elevation, fonts, useTheme } from "@/theme";

/** The push preview shows once per app session (it imitates a push that arrived while the app was closed). */
let pushShown = false;

export default function Home() {
  const query = useTenantHome();
  const { user } = useAuth();
  const { colors } = useTheme();
  const firstName = (user?.fullName ?? "").trim().split(/\s+/).at(-1) ?? "";
  const [push, setPush] = useState<PushPreview | null>(null);
  const dismiss = useCallback(() => setPush(null), []);
  const home = query.data;

  useEffect(() => {
    if (pushShown || !home || home.unreadNotifications <= 0) return;
    pushShown = true;
    const inv = home.currentInvoice;
    const t = setTimeout(
      () =>
        setPush({
          title: inv && inv.outstandingAmount > 0 ? `Hóa đơn ${formatPeriod(inv.period).toLocaleLowerCase("vi-VN")} đã sẵn sàng` : "Bạn có thông báo mới",
          body:
            inv && inv.outstandingAmount > 0
              ? `Cần thanh toán ${formatVND(inv.outstandingAmount)}${inv.due_date ? ` trước ${formatDate(inv.due_date)}` : ""}. Chạm để xem.`
              : `${home.unreadNotifications} thông báo chưa đọc. Chạm để xem.`,
        }),
      1200,
    );
    return () => clearTimeout(t);
  }, [home]);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: colors.background }}>
      <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
        <View style={styles.header}>
          <View style={[styles.avatar, { backgroundColor: colors.brandSoft }]}>
            <AppText variant="bodyStrong" tone="brand">
              {(firstName || "H").charAt(0).toLocaleUpperCase("vi-VN")}
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="title" numberOfLines={1}>
              {firstName ? `Chào ${firstName}` : "Xin chào"}
            </AppText>
            {home?.room ? (
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {home.room.buildingName} · {home.room.propertyName}
              </AppText>
            ) : null}
          </View>
          <NotificationBell count={home?.unreadNotifications ?? 0} />
        </View>
        <QueryView query={query}>{(h) => (h ? <HomeContent home={h} /> : <NotLinked />)}</QueryView>
      </Screen>
      <PushBanner push={push} onDismiss={dismiss} onPress={() => router.push("/notifications")} />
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
        elevation(colors, 1),
      ]}>
      <Bell size={20} strokeWidth={1.9} color={colors.primary} />
      {count > 0 ? (
        <View style={[styles.count, { backgroundColor: colors.danger, borderColor: colors.background }]}>
          <AppText variant="caption" style={{ color: colors.primaryForeground, fontSize: 11, lineHeight: 14, fontFamily: fonts.bold }}>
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

/** Hero: this month's bill — how much, by when, one big button. */
function BillHero({ home }: { home: TenantHome }) {
  const { colors } = useTheme();
  const invoice = home.currentInvoice;
  const owes = !!invoice && invoice.outstandingAmount > 0;
  return (
    <HeroCard>
      <View style={styles.heroHead}>
        {home.room ? (
          <HeroChip>
            <AppText variant="label" tone="hero">
              Phòng {home.room.code}
            </AppText>
          </HeroChip>
        ) : null}
        {invoice ? <StatusBadge meta={INVOICE_STATUS[invoice.status]} /> : null}
      </View>
      <AppText variant="bodyStrong" tone="heroMuted" accessibilityRole="header">
        {invoice ? `Hóa đơn ${formatPeriod(invoice.period).toLocaleLowerCase("vi-VN")}` : "Tiền phòng"}
        {owes ? " · cần thanh toán" : ""}
      </AppText>
      <AnimatedNumber value={home.outstandingAmount} variant="display" style={{ color: colors.heroForeground, fontSize: 40, lineHeight: 48 }} />
      {invoice?.due_date && owes ? (
        <View style={styles.heroLine}>
          <CalendarClock size={18} color={colors.heroMuted} strokeWidth={2} />
          <AppText variant="body" tone="heroMuted">
            Hạn đóng {formatDate(invoice.due_date)}
          </AppText>
        </View>
      ) : !owes ? (
        <View style={styles.heroLine}>
          <CircleCheck size={18} color={colors.heroForeground} strokeWidth={2.2} />
          <AppText variant="bodyStrong" tone="hero">
            Bạn đã đóng đủ tiền
          </AppText>
        </View>
      ) : null}
      <View style={styles.heroActions}>
        {owes ? (
          <Button
            title="Thanh toán bằng QR"
            variant="hero"
            size="lg"
            fullWidth
            haptic="medium"
            onPress={() => router.push({ pathname: "/pay/[id]", params: { id: invoice.id } })}
          />
        ) : null}
        {invoice ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Xem chi tiết hóa đơn"
            onPress={() => router.push({ pathname: "/invoice/[id]", params: { id: invoice.id } })}
            style={({ pressed }) => [styles.heroLink, { opacity: pressed ? 0.7 : 1 }]}>
            <AppText variant="bodyStrong" tone="hero">
              Xem chi tiết
            </AppText>
            <ChevronRight size={18} color={colors.heroForeground} />
          </Pressable>
        ) : null}
      </View>
    </HeroCard>
  );
}

function HomeContent({ home }: { home: TenantHome }) {
  const { colors, radius } = useTheme();
  const e = home.latestReadings.electricity;
  const w = home.latestReadings.water;
  const shortcuts: Shortcut[] = [
    { label: "Hóa đơn", icon: ReceiptText, tone: "teal", go: () => router.push("/invoices") },
    { label: "Báo sửa", icon: Wrench, tone: "red", go: () => router.push("/maintenance-request"), badge: home.openMaintenance },
    { label: "Hợp đồng", icon: FileText, tone: "navy", go: () => router.push("/contract") },
    { label: "Điện nước", icon: Zap, tone: "coral", go: () => router.push("/utilities") },
    { label: "Thông báo", icon: Bell, tone: "sky", go: () => router.push("/notifications"), badge: home.unreadNotifications },
    { label: "Lịch sử trả", icon: History, tone: "green", go: () => router.push("/transactions") },
  ];
  return (
    <>
      <FadeIn>
        <BillHero home={home} />
      </FadeIn>

      {/* assistant: ask in plain words instead of hunting through screens */}
      <FadeIn index={1}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Hỏi Trợ lý Homi"
          onPress={() => router.push("/assistant")}
          style={({ pressed }) => [
            styles.assistant,
            { backgroundColor: pressed ? colors.surfacePressed : colors.brandSoft, borderColor: colors.brandBright, borderRadius: radius.xl },
          ]}>
          <IconTile icon={Sparkles} tone="teal" solid size={48} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="subheading" tone="brand">
              Hỏi Trợ lý Homi
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={2}>
              “Tháng này tôi phải trả bao nhiêu?” · “Điện tăng vì sao?”
            </AppText>
          </View>
          <ChevronRight color={colors.brandStrong} size={20} />
        </PressableScale>
      </FadeIn>

      {/* shortcuts: six colours, one meaning each */}
      <View style={styles.grid}>
        {shortcuts.map((sc, i) => {
          const t = tileColors(sc.tone, colors);
          return (
            <FadeIn key={sc.label} index={i + 2} style={styles.cell}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={sc.badge ? `${sc.label}, ${sc.badge} mới` : sc.label}
                onPress={sc.go}
                style={({ pressed }) => [
                  styles.cellInner,
                  { backgroundColor: pressed ? colors.surfacePressed : t.bg, borderRadius: radius.xl, borderColor: colors.border },
                ]}>
                <View>
                  <IconTile icon={sc.icon} tone={sc.tone} solid size={48} />
                  {sc.badge ? (
                    <View style={[styles.dot, { backgroundColor: colors.danger, borderColor: t.bg }]}>
                      <AppText variant="caption" style={{ color: colors.primaryForeground, fontSize: 11, lineHeight: 14, fontFamily: fonts.bold }}>
                        {sc.badge > 9 ? "9+" : sc.badge}
                      </AppText>
                    </View>
                  ) : null}
                </View>
                <AppText variant="caption" style={[styles.cellText, { color: t.fg }]} numberOfLines={1}>
                  {sc.label}
                </AppText>
              </PressableScale>
            </FadeIn>
          );
        })}
      </View>

      {/* latest readings: electricity coral, water sky */}
      <SectionHeader title="Điện nước tháng này" actionLabel="Xem thêm" onAction={() => router.push("/utilities")} />
      <FadeIn index={shortcuts.length + 2} style={styles.meters}>
        <Plate style={styles.meter} accent="coral">
          <IconTile icon={Zap} tone="coral" size={40} />
          <View style={{ flex: 1 }}>
            <AppText variant="caption" tone="muted">
              {UTILITY_LABEL.electricity.label}
            </AppText>
            <AppText variant="heading" numberOfLines={1}>
              {e ? `${formatNumber(calcConsumption(e))} ${UTILITY_LABEL.electricity.unit}` : "—"}
            </AppText>
          </View>
        </Plate>
        <Plate style={styles.meter} accent="sky">
          <IconTile icon={Droplets} tone="sky" size={40} />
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
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 2 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  bell: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  count: {
    position: "absolute",
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  heroHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroActions: { gap: 4, marginTop: 6 },
  heroLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 44 },
  assistant: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderWidth: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { width: "30%", flexGrow: 1 },
  cellInner: { alignItems: "center", gap: 8, paddingVertical: 16, borderWidth: StyleSheet.hairlineWidth },
  cellText: { fontFamily: fonts.bold },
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
  meter: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, paddingTop: 16 },
});
