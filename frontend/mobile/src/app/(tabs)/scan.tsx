import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useIsFocused } from "expo-router";
import * as Linking from "expo-linking";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Camera, CircleAlert, QrCode, ScanLine } from "lucide-react-native";
import { AppText, Button, IconTile, Plate, Screen } from "@/components";
import { classifyQr, type ScanResult } from "@/lib/qr";
import { fixedColors, useTheme } from "@/theme";

export default function Scan() {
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
          <IconTile icon={Camera} tone="blue" size={64} />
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
        <View style={[styles.frame, { borderColor: fixedColors.onMedia }]} />
        <AppText variant="bodyStrong" style={{ color: fixedColors.onMedia, marginTop: 20 }} align="center">
          Đưa mã QR vào khung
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
          <IconTile icon={ScanLine} tone="green" size={64} />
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
          <IconTile icon={QrCode} tone="blue" size={64} />
          <AppText variant="heading" align="center">Mã thanh toán VietQR</AppText>
          <AppText variant="body" tone="muted" align="center">
            Hãy quét bằng app ngân hàng.
          </AppText>
        </Plate>
      ) : (
        <Plate style={styles.center}>
          <IconTile icon={CircleAlert} tone="amber" size={64} />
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
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 24, pointerEvents: "none" },
  frame: { width: 240, height: 240, borderWidth: 3, borderRadius: 24 },
  center: { alignItems: "center", gap: 12, paddingVertical: 24 },
});
