import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { QrCode, ReceiptText, Sparkles, Wrench } from "lucide-react-native";
import { AppText, Button, IconTile, LogoMark, tileColors, useMotion, type TileTone } from "@/components";
import { springTo, timing } from "@/components/motion/config";
import { STORAGE_KEYS } from "@/lib/storage-keys";
import { useTheme } from "@/theme";

/** Same left/right margin as the brand line and the bottom button, so every column edge lines up. */
const GUTTER = 20;
const DOT = 8;
const DOT_ACTIVE = 28;

type Slide = { key: string; title: string; body: string; icon: typeof QrCode; tone: TileTone };
const SLIDES: Slide[] = [
  { key: "invoices", title: "Hóa đơn mỗi tháng", body: "Tiền phòng, điện, nước rõ từng khoản — không còn tính tay.", icon: ReceiptText, tone: "teal" },
  { key: "qr", title: "Trả tiền bằng QR", body: "Quét bằng app ngân hàng. Tiền về, hệ thống tự xác nhận.", icon: QrCode, tone: "sky" },
  { key: "maintenance", title: "Báo sửa nhanh", body: "Chụp ảnh, gửi chủ nhà, theo dõi tiến độ ngay trên điện thoại.", icon: Wrench, tone: "coral" },
  { key: "assistant", title: "Hỏi Trợ lý Homi", body: "Hỏi bằng lời thường: tháng này trả bao nhiêu, điện tăng vì sao…", icon: Sparkles, tone: "green" },
];

/** Big colourful illustration: the tile on two soft rings of the slide's hue. */
function SlideArt({ slide }: { slide: Slide }) {
  const { colors } = useTheme();
  const t = tileColors(slide.tone, colors);
  return (
    <View style={[styles.ringOuter, { backgroundColor: t.bg }]}>
      <View style={[styles.ringInner, { backgroundColor: colors.surface }]}>
        <IconTile icon={slide.icon} tone={slide.tone} solid size={104} />
      </View>
    </View>
  );
}

/** Progress dot: the active one stretches into a pill (spring). Reduced motion: instant. */
function StepDot({ active }: { active: boolean }) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const w = useSharedValue(active ? DOT_ACTIVE : DOT);
  useEffect(() => {
    const target = active ? DOT_ACTIVE : DOT;
    w.set(reduced ? withTiming(target, timing(0)) : withSpring(target, springTo("gentle")));
  }, [active, reduced, w]);
  const style = useAnimatedStyle(() => ({ width: w.get() }));
  return <Animated.View style={[styles.dot, { backgroundColor: active ? colors.accent : colors.rule }, style]} />;
}

export default function Onboarding() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [listHeight, setListHeight] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0];
    if (first?.index != null) setIndex(first.index);
  }, []);

  const finish = async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.onboardingDone, "1");
    router.replace("/");
  };
  const isLast = index === SLIDES.length - 1;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={styles.top}>
        <View style={styles.wordmark}>
          <LogoMark variant="draw" size={32} />
          <AppText variant="heading" tone="primary">
            Homi
          </AppText>
        </View>
        {!isLast ? (
          <Pressable
            onPress={finish}
            accessibilityRole="button"
            accessibilityLabel="Bỏ qua phần giới thiệu"
            hitSlop={12}
            style={({ pressed }) => [styles.skip, pressed && { opacity: 0.6 }]}>
            <AppText variant="bodyStrong" tone="link">
              Bỏ qua
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        ref={listRef}
        data={SLIDES}
        horizontal
        pagingEnabled
        style={styles.flex}
        onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.key}
        onViewableItemsChanged={onViewable}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width, height: listHeight || undefined }]}>
            <SlideArt slide={item} />
            <View style={{ gap: 12, alignItems: "center" }}>
              <AppText variant="display" tone="primary" align="center">
                {item.title}
              </AppText>
              <AppText variant="body" tone="muted" align="center" style={{ maxWidth: 320, fontSize: 18, lineHeight: 26 }}>
                {item.body}
              </AppText>
            </View>
          </View>
        )}
      />
      <View style={styles.bottom}>
        <View style={styles.steps} accessible accessibilityRole="progressbar" accessibilityLabel={`Bước ${index + 1} trên ${SLIDES.length}`}>
          {SLIDES.map((s, i) => (
            <StepDot key={s.key} active={i === index} />
          ))}
        </View>
        <Button
          title={isLast ? "Bắt đầu dùng Homi" : "Tiếp tục"}
          size="lg"
          fullWidth
          haptic="light"
          onPress={() => {
            if (isLast) return void finish();
            listRef.current?.scrollToIndex({ index: index + 1 });
            setIndex(index + 1); // web does not always report viewability after a programmatic scroll
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: GUTTER, height: 52 },
  wordmark: { flexDirection: "row", alignItems: "center", gap: 8 },
  skip: { minHeight: 44, justifyContent: "center" },
  slide: { paddingHorizontal: GUTTER, paddingBottom: 24, alignItems: "center", justifyContent: "center", gap: 36 },
  ringOuter: { width: 232, height: 232, borderRadius: 116, alignItems: "center", justifyContent: "center" },
  ringInner: { width: 168, height: 168, borderRadius: 84, alignItems: "center", justifyContent: "center" },
  bottom: { paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 20, gap: 20 },
  steps: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  dot: { height: DOT, borderRadius: DOT / 2 },
});
