import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { QrCode, ReceiptText, Wrench } from "lucide-react-native";
import { AppText, Button, IconTile, LogoMark, type TileTone } from "@/components";
import { STORAGE_KEYS } from "@/lib/storage-keys";
import { useTheme } from "@/theme";

/** Same left/right margin as the brand line and the bottom button, so every column edge lines up. */
const GUTTER = 20;

type Slide = { key: string; title: string; body: string; icon: typeof QrCode; tone: TileTone };
const SLIDES: Slide[] = [
  { key: "invoices", title: "Hóa đơn mỗi tháng", body: "Tiền phòng, điện, nước rõ từng khoản.", icon: ReceiptText, tone: "blue" },
  { key: "qr", title: "Trả tiền bằng QR", body: "Quét bằng app ngân hàng. Tiền về, hệ thống tự xác nhận.", icon: QrCode, tone: "green" },
  { key: "maintenance", title: "Báo sửa nhanh", body: "Chụp ảnh, gửi chủ nhà, theo dõi tiến độ.", icon: Wrench, tone: "red" },
];

export default function Onboarding() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [listHeight, setListHeight] = useState(0);
  const listRef = useRef<FlatList<Slide>>(null);
  const onViewable = useRef(({ viewableItems }: { viewableItems: Array<{ index?: number | null }> }) => {
    const first = viewableItems[0];
    if (first?.index != null) setIndex(first.index);
  }).current;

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
            <IconTile icon={item.icon} tone={item.tone} size={112} />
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
        <View style={styles.steps} accessible accessibilityLabel={`Trang ${index + 1} trên ${SLIDES.length}`}>
          {SLIDES.map((s, i) => (
            <View key={s.key} style={[styles.dot, { backgroundColor: i === index ? colors.accent : colors.rule, width: i === index ? 24 : 8 }]} />
          ))}
        </View>
        <Button
          title={isLast ? "Bắt đầu" : "Tiếp tục"}
          size="lg"
          fullWidth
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
  slide: { paddingHorizontal: GUTTER, paddingBottom: 24, alignItems: "center", justifyContent: "center", gap: 32 },
  bottom: { paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 20, gap: 20 },
  steps: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  dot: { height: 8, borderRadius: 4 },
});
