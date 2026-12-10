import { duration, pressScale } from "@smarthost/config";
import { useLocalSearchParams } from "expo-router";
import { ShieldCheck, Share2 } from "lucide-react-native";
import { useEffect, useMemo, type ReactNode } from "react";
import { Share, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import QRCode from "react-native-qrcode-svg";
import { buildVietQrPayload, formatPeriod, formatVND } from "@smarthost/shared";
import type { InvoiceDetail } from "@smarthost/types";
import { AppText, Button, EmptyState, InfoRow, MoneyText, PaidState, Plate, ProgressFill, QueryView, Screen, useMotion, usePaidTransition } from "@/components";
import { timing } from "@/components/motion/config";
import { useTenantInvoice } from "@/hooks/use-tenant";
import { fixedColors, useTheme } from "@/theme";

export default function PayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useTenantInvoice(id ?? "");
  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <QueryView query={query}>{(inv) => (inv ? <PayContent inv={inv} /> : <EmptyState title="Không tìm thấy hóa đơn" />)}</QueryView>
    </Screen>
  );
}

/** Scan-line thickness (px). */
const SCAN_LINE = 2;

/**
 * The QR card appears with a fade + slight scale-up, then one scan line sweeps the code once and fades away
 * ("this is the thing to scan"). Transform/opacity only, UI thread. Reduced motion: plain fade, no scan line.
 */
function QrReveal({ size, children }: { size: number; children: ReactNode }) {
  const { reduced } = useMotion();
  const { colors } = useTheme();
  const shown = useSharedValue(0);
  const sweep = useSharedValue(0);
  const line = useSharedValue(0);

  useEffect(() => {
    shown.set(withTiming(1, timing(reduced ? duration.fast : duration.slow, "enter")));
    if (reduced) return;
    sweep.set(withDelay(duration.slow, withTiming(1, timing(duration.hero, "standard"))));
    line.set(
      withDelay(
        duration.slow,
        withSequence(withTiming(1, timing(duration.fast, "enter")), withDelay(duration.hero - duration.fast * 2, withTiming(0, timing(duration.fast, "exit")))),
      ),
    );
  }, [reduced, shown, sweep, line]);

  const card = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scale: reduced ? 1 : pressScale + (1 - pressScale) * shown.get() }],
  }));
  const scan = useAnimatedStyle(() => ({
    opacity: line.get(),
    transform: [{ translateY: sweep.get() * (size - SCAN_LINE) }],
  }));

  return (
    <Animated.View style={card}>
      <View>
        {children}
        {reduced ? null : (
          <Animated.View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            style={[styles.scanLine, { height: SCAN_LINE, backgroundColor: colors.brand }, scan]}
          />
        )}
      </View>
    </Animated.View>
  );
}

function PayContent({ inv }: { inv: InvoiceDetail }) {
  const { colors, radius } = useTheme();
  const { width } = useWindowDimensions();
  const amount = inv.outstandingAmount; // always the remaining amount, never the original total
  const bank = inv.bankAccount;
  // as large as the card allows (screen gutter 20 + card padding 16 + frame padding, each side)
  const qrSize = Math.max(200, Math.min(width - 96, 320));
  const isPaid = inv.status === "paid" || (amount <= 0 && inv.total_amount > 0 && inv.status !== "void" && inv.status !== "draft");
  // celebrate only if the invoice turned paid while this screen was open (e.g. back from the bank app)
  const celebrate = usePaidTransition(isPaid);

  const payload = useMemo(() => {
    if (!bank || amount <= 0) return null;
    try {
      return buildVietQrPayload({ bankBin: bank.bank_bin, accountNo: bank.account_number, amount, purpose: inv.payment_code });
    } catch {
      return null;
    }
  }, [bank, amount, inv.payment_code]);

  if (isPaid) {
    return <PaidState subtitle={`${formatPeriod(inv.period)} · Phòng ${inv.roomCode}`} amount={inv.total_amount} celebrate={celebrate} />;
  }
  if (amount <= 0) {
    return <EmptyState title="Hóa đơn không cần thanh toán" description={formatPeriod(inv.period)} />;
  }
  if (!bank || !payload) {
    return (
      <Plate>
        <AppText variant="heading">Chưa có mã QR</AppText>
        <AppText variant="body" tone="muted">
          Chủ nhà chưa cài tài khoản nhận tiền. Hãy liên hệ chủ nhà.
        </AppText>
      </Plate>
    );
  }

  const share = () =>
    void Share.share({
      message: `Thanh toán hóa đơn ${inv.invoice_no}\nNgân hàng: ${bank.bank_name}\nSố tài khoản: ${bank.account_number}\nChủ tài khoản: ${bank.account_name}\nSố tiền: ${formatVND(amount)}\nNội dung: ${inv.payment_code}`,
    });
  const partial = inv.paid_amount > 0 && inv.total_amount > 0;

  return (
    <>
      {/* 1 — the QR, big, on white */}
      <Plate style={styles.qrCard}>
        <AppText variant="subheading" align="center">
          {formatPeriod(inv.period)} · Phòng {inv.roomCode}
        </AppText>
        <QrReveal size={qrSize + 2 * QR_QUIET}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Mã VietQR thanh toán ${formatVND(amount)}, nội dung ${inv.payment_code}`}
            style={[styles.qrFrame, { backgroundColor: fixedColors.qrBackground, borderRadius: radius.md }]}>
            <QRCode value={payload} size={qrSize} ecl="M" quietZone={8} color={fixedColors.qrForeground} backgroundColor={fixedColors.qrBackground} />
          </View>
        </QrReveal>
        <AppText variant="body" tone="muted" align="center">
          Quét bằng app ngân hàng
        </AppText>
      </Plate>

      {/* 2 — what the bank app will show */}
      <Plate style={styles.details}>
        <View style={styles.amount}>
          <AppText variant="body" tone="muted">
            {partial ? "Số tiền còn lại" : "Số tiền"}
          </AppText>
          <MoneyText amount={amount} variant="display" tone="primary" selectable adjustsFontSizeToFit numberOfLines={1} />
          {partial ? (
            <View style={styles.partial}>
              <AppText variant="caption" tone="muted">
                Đã trả {formatVND(inv.paid_amount)} / {formatVND(inv.total_amount)}
              </AppText>
              <ProgressFill
                ratio={inv.paid_amount / inv.total_amount}
                accessibilityLabel={`Đã trả ${formatVND(inv.paid_amount)} trên ${formatVND(inv.total_amount)}`}
              />
            </View>
          ) : null}
        </View>
        <InfoRow label="Ngân hàng" value={bank.bank_name} divider />
        <InfoRow label="Số tài khoản" value={bank.account_number} divider selectable />
        <InfoRow label="Chủ tài khoản" value={bank.account_name} divider />
        <View style={[styles.code, { backgroundColor: colors.infoSoft, borderRadius: radius.md }]}>
          <AppText variant="body" tone="muted">
            Nội dung chuyển khoản
          </AppText>
          <AppText variant="title" selectable style={{ color: colors.infoStrong }}>
            {inv.payment_code}
          </AppText>
        </View>
      </Plate>

      {/* 3 — one line: the system confirms by itself */}
      <View style={styles.note} accessible accessibilityRole="text">
        <ShieldCheck size={20} strokeWidth={2} color={colors.successStrong} />
        <AppText variant="body" tone="muted" style={{ flex: 1 }}>
          Tiền về, hệ thống tự xác nhận.
        </AppText>
      </View>

      <Button title="Chia sẻ thông tin" variant="secondary" size="lg" icon={<Share2 size={20} strokeWidth={2} color={colors.infoStrong} />} onPress={share} />
    </>
  );
}

/** QR frame padding (px) — the scan line spans the whole white frame. */
const QR_QUIET = 6;

const styles = StyleSheet.create({
  qrCard: { alignItems: "center", gap: 14, paddingVertical: 20 },
  qrFrame: { padding: QR_QUIET },
  scanLine: { position: "absolute", left: 0, right: 0, top: 0 },
  details: { gap: 0, paddingTop: 16, paddingBottom: 16 },
  amount: { gap: 2, paddingBottom: 12 },
  partial: { gap: 6, marginTop: 8 },
  code: { gap: 2, padding: 14, marginTop: 12 },
  note: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
});
