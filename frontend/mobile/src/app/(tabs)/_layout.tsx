import { duration, pressScale } from "@smarthost/config";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { House, ReceiptText, ScanLine, UserRound, Wrench, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { PressableScale, useMotion } from "@/components";
import { springTo, timing } from "@/components/motion/config";
import { elevation, fonts, useTheme } from "@/theme";

/** Active icon scale: the press dip mirrored upward (1 + 2 × (1 − pressScale)). */
const ACTIVE_ICON_SCALE = 1 + 2 * (1 - pressScale);
/** Sliding pill behind the active icon (px). */
const PILL_W = 60;
const PILL_H = 32;
/** Floating scan button. */
const FAB = 64;
const BAR_H = 64;
const SCAN_ROUTE = "scan";

const ICONS: Record<string, LucideIcon> = { home: House, invoices: ReceiptText, scan: ScanLine, maintenance: Wrench, account: UserRound };

/** Tab icon that springs up a little when its tab becomes active (UI thread). Reduced motion: no scale. */
function TabIcon({ Icon, color, focused }: { Icon: LucideIcon; color: string; focused: boolean }) {
  const { reduced } = useMotion();
  const scale = useSharedValue(focused && !reduced ? ACTIVE_ICON_SCALE : 1);
  useEffect(() => {
    const target = focused && !reduced ? ACTIVE_ICON_SCALE : 1;
    scale.set(reduced ? target : withSpring(target, springTo("snappy")));
  }, [focused, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={style}>
      <Icon color={color} size={22} strokeWidth={focused ? 2.2 : 1.8} />
    </Animated.View>
  );
}

/**
 * Homi tab bar: 4 tabs + a raised round Scan button in the centre. The active tab gets a soft teal pill behind its icon
 * that slides between tabs (gentle spring), a bolder label and teal colour — never motion alone.
 * Reduced motion: the pill jumps and fades in.
 */
function HomiTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const slot = count > 0 ? width / count : 0;
  const activeRoute = state.routes[state.index];
  const onScan = activeRoute?.name === SCAN_ROUTE;
  const x = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (slot === 0) return;
    const target = slot * state.index + (slot - PILL_W) / 2;
    if (onScan) {
      opacity.set(withTiming(0, timing(duration.fast, "exit")));
      return;
    }
    if (reduced || opacity.get() === 0) {
      x.set(target);
      opacity.set(withTiming(1, timing(duration.fast, "enter")));
    } else {
      x.set(withSpring(target, springTo("gentle")));
    }
  }, [state.index, slot, onScan, reduced, x, opacity]);

  const pill = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateX: x.get() }] }));

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: insets.bottom }, elevation(colors, 2)]}>
      {slot > 0 ? (
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[styles.pill, { backgroundColor: colors.brandSoft }, pill]}
        />
      ) : null}
      <View style={styles.row} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key]!;
          const label = typeof options.title === "string" ? options.title : route.name;
          const focused = state.index === index;
          const Icon = ICONS[route.name] ?? House;
          const onPress = () => {
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          const onLongPress = () => emitter.emit({ type: "tabLongPress", target: route.key });

          if (route.name === SCAN_ROUTE) {
            return (
              <View key={route.key} style={styles.slot}>
                <PressableScale
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel="Quét mã QR"
                  haptic="medium"
                  onPress={onPress}
                  onLongPress={onLongPress}
                  style={({ pressed }) => [
                    styles.fab,
                    { backgroundColor: pressed ? colors.accentPressed : colors.scanFab, borderColor: colors.surface },
                    elevation(colors, 3),
                  ]}>
                  <ScanLine color={colors.scanFabForeground} size={28} strokeWidth={2.2} />
                </PressableScale>
                <Text numberOfLines={1} style={[styles.label, styles.fabLabel, { color: focused ? colors.brandStrong : colors.textMutedSubtle, fontFamily: focused ? fonts.bold : fonts.medium }]}>
                  {label}
                </Text>
              </View>
            );
          }

          const color = focused ? colors.brandStrong : colors.textMutedSubtle;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.slot}>
              <View style={styles.iconBox}>
                <TabIcon Icon={Icon} color={color} focused={focused} />
              </View>
              <Text numberOfLines={1} style={[styles.label, { color, fontFamily: focused ? fonts.bold : fonts.medium }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Bottom tabs (5 sections) with the floating Scan button in the middle. */
export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <HomiTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface, borderBottomColor: colors.border, borderBottomWidth: 1 },
        headerShadowVisible: false,
        headerTitleStyle: { fontFamily: fonts.bold, color: colors.text, fontSize: 18 },
      }}>
      <Tabs.Screen name="home" options={{ title: "Trang chủ", headerShown: false }} />
      <Tabs.Screen name="invoices" options={{ title: "Hóa đơn" }} />
      <Tabs.Screen name="scan" options={{ title: "Quét QR" }} />
      <Tabs.Screen name="maintenance" options={{ title: "Sửa chữa" }} />
      <Tabs.Screen name="account" options={{ title: "Tài khoản" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  row: { flexDirection: "row", height: BAR_H },
  slot: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, minHeight: 48 },
  iconBox: { width: PILL_W, height: PILL_H, alignItems: "center", justifyContent: "center" },
  pill: { position: "absolute", top: (BAR_H - PILL_H - 20) / 2, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2 },
  label: { fontSize: 12, lineHeight: 16 },
  fab: {
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    borderWidth: 4,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -FAB / 2 - 4,
  },
  fabLabel: { marginTop: -2 },
});
