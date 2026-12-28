import { router, type Href } from "expo-router";
import { Bell, FileText, History, House, LogOut, MailOpen, UserRound, Zap } from "lucide-react-native";
import { Alert, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  haptics,
  HeroCard,
  IconTile,
  ListItem,
  Plate,
  PressableScale,
  Screen,
  SectionHeader,
  useMotion,
  type MotionPreference,
  type TileTone,
} from "@/components";
import { usePushSetting } from "@/hooks/use-push";
import { isDemoMode } from "@/lib/env";
import { useAuth } from "@/providers/auth-provider";
import { useTheme } from "@/theme";

const ITEMS: { title: string; icon: typeof Zap; tone: TileTone; href: Href }[] = [
  { title: "Hồ sơ cá nhân", icon: UserRound, tone: "teal", href: "/profile" },
  { title: "Phòng đang thuê", icon: House, tone: "navy", href: "/room" },
  { title: "Hợp đồng", icon: FileText, tone: "sky", href: "/contract" },
  { title: "Lịch sử trả tiền", icon: History, tone: "green", href: "/transactions" },
  { title: "Điện nước", icon: Zap, tone: "coral", href: "/utilities" },
  { title: "Thông báo", icon: Bell, tone: "sky", href: "/notifications" },
  { title: "Lời mời", icon: MailOpen, tone: "amber", href: "/invitations" },
];

const MOTION_OPTIONS: { value: MotionPreference; label: string }[] = [
  { value: "system", label: "Theo máy" },
  { value: "reduce", label: "Bật" },
  { value: "full", label: "Tắt" },
];

/** "Giảm hiệu ứng chuyển động": follow the phone setting, always reduce, or never reduce. */
function MotionSetting() {
  const { colors, radius } = useTheme();
  const { preference, setPreference, systemReduced } = useMotion();
  return (
    <Plate style={styles.setting}>
      <View style={{ gap: 2 }}>
        <AppText variant="bodyStrong">Giảm hiệu ứng chuyển động</AppText>
        <AppText variant="caption" tone="muted">
          {preference === "system"
            ? `Theo cài đặt máy (đang ${systemReduced ? "bật" : "tắt"})`
            : preference === "reduce"
              ? "Chỉ mờ dần, không chuyển động"
              : "Hiện đầy đủ hiệu ứng"}
        </AppText>
      </View>
      <View style={[styles.segment, { backgroundColor: colors.surfaceMuted, borderRadius: radius.md }]} accessibilityRole="radiogroup">
        {MOTION_OPTIONS.map((o) => {
          const selected = preference === o.value;
          return (
            <PressableScale
              key={o.value}
              accessibilityRole="radio"
              accessibilityLabel={`Giảm hiệu ứng chuyển động: ${o.label}`}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => {
                if (selected) return;
                haptics.light();
                setPreference(o.value);
              }}
              style={[
                styles.option,
                { borderRadius: radius.sm, backgroundColor: selected ? colors.surface : "transparent", borderColor: selected ? colors.brand : "transparent" },
              ]}>
              <AppText variant={selected ? "bodyStrong" : "body"} style={{ color: selected ? colors.brandStrong : colors.textMutedSubtle }}>
                {o.label}
              </AppText>
            </PressableScale>
          );
        })}
      </View>
    </Plate>
  );
}

/** Push notifications of this phone. Hidden where the app cannot receive them (demo, Expo Go). */
function PushSetting() {
  const { available, on, loading, change } = usePushSetting();
  if (!available) return null;
  const toggle = async () => {
    const r = await change.mutateAsync(!on).catch(() => null);
    if (!r?.ok) Alert.alert(on ? "Chưa tắt được" : "Chưa bật được", r?.error.message ?? "Vui lòng thử lại.");
  };
  return (
    <>
      <SectionHeader title="Thông báo" />
      <Plate style={styles.push}>
        <AppText variant="body" style={{ flex: 1 }}>
          {on ? "Thông báo mới sẽ hiện trên máy này, kể cả khi không mở Homi." : "Nhận thông báo ngay trên máy này, kể cả khi không mở Homi."}
        </AppText>
        <Button title={on ? "Tắt" : "Bật"} size="sm" variant={on ? "outline" : "primary"} loading={loading || change.isPending} onPress={() => void toggle()} />
      </Plate>
    </>
  );
}

export default function Account() {
  const { user, signOut } = useAuth();
  const { colors, radius } = useTheme();
  const initial = (user?.fullName ?? "?").trim().split(/\s+/).at(-1)?.charAt(0).toUpperCase() ?? "?";
  return (
    <Screen>
      <HeroCard style={styles.profile}>
        <View style={[styles.avatar, { borderRadius: radius.full, backgroundColor: colors.heroButton }]}>
          <AppText variant="title" style={{ color: colors.heroButtonForeground }}>
            {initial}
          </AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="heading" tone="hero" numberOfLines={1}>
            {user?.fullName}
          </AppText>
          <AppText variant="caption" tone="heroMuted" numberOfLines={1}>
            {user?.email ?? user?.phone ?? ""}
            {isDemoMode ? " · tài khoản mẫu" : ""}
          </AppText>
        </View>
      </HeroCard>
      <Plate flush>
        {ITEMS.map((it, i) => (
          <ListItem
            key={it.title}
            divider={i > 0}
            title={it.title}
            leading={<IconTile icon={it.icon} tone={it.tone} size={44} />}
            onPress={() => router.push(it.href)}
          />
        ))}
      </Plate>
      <PushSetting />
      <SectionHeader title="Giao diện" />
      <MotionSetting />
      <Button
        title="Đăng xuất"
        variant="danger"
        size="lg"
        icon={<LogOut size={20} strokeWidth={2} color={colors.dangerStrong} />}
        onPress={() => void signOut()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  setting: { gap: 12 },
  push: { flexDirection: "row", alignItems: "center", gap: 12 },
  segment: { flexDirection: "row", padding: 4, gap: 4 },
  option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  profile: { flexDirection: "row", alignItems: "center", gap: 14, padding: 18 },
  avatar: { width: 56, height: 56, alignItems: "center", justifyContent: "center" },
});
