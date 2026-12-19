import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useIsFocused } from "expo-router";
import * as Linking from "expo-linking";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Camera, CircleAlert, QrCode, ScanLine } from "lucide-react-native";
import { AppText, Button, IconTile, Plate, ScanBeam, Screen } from "@/components";
import { classifyQr, type ScanResult } from "@/lib/qr";
import { fixedColors, useTheme } from "@/theme";

export default function Scan() {
  const { colors } = useTheme();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [result, setResult] = useState<ScanResult | null>(null);

  const onScanned = useCallback(
    (e: BarcodeScanningResult) => {
      if (result) return;
      setResult(classifyQr(e.data));
    },
    [result],
  );

  if (!permission) return <Screen><View /></Screen>;

  if (!permission.granted) {
    return (
      <Screen>
        <Plate style={styles.center}>
          <IconTile icon={Camera} tone="teal" size={72} />
          <AppText variant="heading" align="center">Cho phép dùng camera</AppText>
          <AppText variant="body" tone="muted" align="center">
            Để quét mã QR ở phòng. Ảnh không được lưu.
          </AppText>
          {permission.canAskAgain ? (
            <Button title="Cho phép" size="lg" fullWidth onPress={() => void requestPermission()} />
          ) : (
            <Button title="Mở cài đặt" variant="secondary" size="lg" fullWidth onPress={() => void Linking.openSettings()} />
          )}
        </Plate>
      </Screen>
    );
  }

  if (result) return <ResultView result={result} onReset={() => setResult(null)} />;

  return (
    <View style={[styles.flex, { backgroundColor: fixedColors.mediaBackdrop }]}>
      {focused ? (
        <CameraView style={styles.flex} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScanned} />
      ) : null}
      <View style={styles.overlay}>
        <View style={[styles.hint, { backgroundColor: colors.scrim }]}>
          <QrCode size={18} color={fixedColors.onMedia} strokeWidth={2} />
          <AppText variant="bodyStrong" style={{ color: fixedColors.onMedia }}>
            Mã QR ở cửa phòng hoặc trên hóa đơn
          </AppText>
        </View>
        <View style={styles.frame}>
          {/* four mint corner brackets + the moving beam */}
          <View style={[styles.corner, styles.tl, { borderColor: colors.brandBright }]} />
          <View style={[styles.corner, styles.tr, { borderColor: colors.brandBright }]} />
          <View style={[styles.corner, styles.bl, { borderColor: colors.brandBright }]} />
          <View style={[styles.corner, styles.br, { borderColor: colors.brandBright }]} />
          <ScanBeam color={colors.brandBright} active={focused} />
        </View>
        <AppText variant="heading" style={{ color: fixedColors.onMedia, marginTop: 24 }} align="center">
          Đưa mã QR vào khung
        </AppText>
        <AppText variant="body" style={{ color: fixedColors.onMedia, opacity: 0.85 }} align="center">
          Homi tự nhận ra mã phòng và mã thanh toán
        </AppText>
      </View>
    </View>
  );
}

function ResultView({ result, onReset }: { result: ScanResult; onReset: () => void }) {
  return (
    <Screen>
      {result.kind === "room" ? (
        <Plate style={styles.center}>
          <IconTile icon={ScanLine} tone="green" size={72} />
          <AppText variant="heading" align="center">Mã QR phòng</AppText>
          {result.url ? (
            <Button title="Mở trang phòng" size="lg" fullWidth onPress={() => void Linking.openURL(result.url as string)} />
          ) : (
            <AppText variant="caption" tone="warning">
              Chưa mở được trang phòng (thiếu EXPO_PUBLIC_WEB_URL).
            </AppText>
          )}
        </Plate>
      ) : result.kind === "vietqr" ? (
        <Plate style={styles.center}>
          <IconTile icon={QrCode} tone="sky" size={72} />
          <AppText variant="heading" align="center">Mã thanh toán VietQR</AppText>
          <AppText variant="body" tone="muted" align="center">
            Hãy quét bằng app ngân hàng.
          </AppText>
        </Plate>
      ) : (
        <Plate style={styles.center}>
          <IconTile icon={CircleAlert} tone="amber" size={72} />
          <AppText variant="heading" align="center">
            Không phải mã của Homi
          </AppText>
          <AppText variant="caption" tone="muted" selectable>
            {result.data}
          </AppText>
        </Plate>
      )}
      <Button title="Quét mã khác" variant="secondary" size="lg" onPress={onReset} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 24, gap: 6, pointerEvents: "none" },
  hint: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, marginBottom: 24 },
  frame: { width: 260, height: 260 },
  corner: { position: "absolute", width: 44, height: 44, borderColor: "transparent" },
  tl: { top: 0, left: 0, borderTopWidth: 5, borderLeftWidth: 5, borderTopLeftRadius: 24 },
  tr: { top: 0, right: 0, borderTopWidth: 5, borderRightWidth: 5, borderTopRightRadius: 24 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 5, borderLeftWidth: 5, borderBottomLeftRadius: 24 },
  br: { bottom: 0, right: 0, borderBottomWidth: 5, borderRightWidth: 5, borderBottomRightRadius: 24 },
  center: { alignItems: "center", gap: 12, paddingVertical: 24 },
});
