import { duration, pressScale } from "@smarthost/config";
import { BottomTabBar, Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { House, ReceiptText, ScanLine, UserRound, Wrench, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View, type ColorValue } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useMotion } from "@/components";
import { springTo, timing } from "@/components/motion/config";
import { fonts, useTheme } from "@/theme";

/** Active icon scale: the press dip mirrored upward (1 + 2 × (1 − pressScale)), so the lift matches the press language. */
const ACTIVE_ICON_SCALE = 1 + 2 * (1 - pressScale);
/** Indicator pill size (px). */
const PILL_WIDTH = 24;
const PILL_HEIGHT = 3;

/** Tab icon that springs up a little when its tab becomes active (UI thread). Reduced motion: no scale. */
function TabIcon({ Icon, color, focused }: { Icon: LucideIcon; color: ColorValue; focused: boolean }) {
  const { reduced } = useMotion();
  const scale = useSharedValue(focused && !reduced ? ACTIVE_ICON_SCALE : 1);
  useEffect(() => {
    const target = focused && !reduced ? ACTIVE_ICON_SCALE : 1;
    scale.set(reduced ? target : withSpring(target, springTo("snappy")));
  }, [focused, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={style}>
      <Icon color={String(color)} size={22} strokeWidth={focused ? 2 : 1.75} />
    </Animated.View>
  );
}

/**
 * The stock bottom tab bar (labels, roles, badges, safe area and long-press all unchanged) plus one small pill on its
 * top edge that slides to the active tab with the gentle spring. Reduced motion: the pill moves with a short fade.
 */
function HomiTabBar(props: BottomTabBarProps) {
  const { colors, radius } = useTheme();
  const { reduced } = useMotion();
  const [width, setWidth] = useState(0);
  const count = props.state.routes.length;
  const index = props.state.index;
  const slot = count > 0 ? width / count : 0;
  const x = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (slot === 0) return;
    const target = slot * index + (slot - PILL_WIDTH) / 2;
    if (reduced) {
      x.set(target);
      opacity.set(0);
      opacity.set(withTiming(1, timing(duration.fast, "enter")));
    } else {
      x.set(withSpring(target, springTo("gentle")));
    }
  }, [index, slot, reduced, x, opacity]);

  const pill = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: x.get() }] }));

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <BottomTabBar {...props} />
      {slot > 0 ? (
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.pill, { width: PILL_WIDTH, height: PILL_HEIGHT, borderRadius: radius.full, backgroundColor: colors.accent }, pill]}
        />
      ) : null}
    </View>
  );
}

/**
 * Bottom tab bar (system navigation, 5 sections): white bar with a 1 px rule, line icons, the active tab marked by its
 * colour, a slightly larger icon and the sliding pill — never by motion alone.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  const icon = (Icon: LucideIcon) =>
    function Icon_({ color, focused }: { color: ColorValue; focused: boolean }) {
      return <TabIcon Icon={Icon} color={color} focused={focused} />;
    };
  const label = ({ focused, color, children }: { focused: boolean; color: ColorValue; children: string }) => (
    <Text numberOfLines={1} style={[styles.label, { color, fontFamily: focused ? fonts.semibold : fonts.medium }]}>
      {children}
    </Text>
  );
  return (
    <Tabs
      tabBar={(props) => <HomiTabBar {...props} />}
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMutedSubtle,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.rule, borderTopWidth: 1, height: 68, paddingTop: 6 },
        tabBarLabel: label,
        headerStyle: { backgroundColor: colors.surface, borderBottomColor: colors.rule, borderBottomWidth: 1 },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.semibold, color: colors.text, fontSize: 17 },
      }}>
      <Tabs.Screen name="home" options={{ title: "Trang chủ", headerShown: false, tabBarIcon: icon(House) }} />
      <Tabs.Screen name="invoices" options={{ title: "Hóa đơn", tabBarIcon: icon(ReceiptText) }} />
      <Tabs.Screen name="scan" options={{ title: "Quét QR", tabBarIcon: icon(ScanLine) }} />
      <Tabs.Screen name="maintenance" options={{ title: "Sửa chữa", tabBarIcon: icon(Wrench) }} />
      <Tabs.Screen name="account" options={{ title: "Tài khoản", tabBarIcon: icon(UserRound) }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, lineHeight: 16 },
  pill: { position: "absolute", top: 0, left: 0 },
});
