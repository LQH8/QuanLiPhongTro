import { duration, pressScale } from "@smarthost/config";
import { useLocalSearchParams } from "expo-router";
import { Eye, ShieldCheck, Share2 } from "lucide-react-native";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Share, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import QRCode from "react-native-qrcode-svg";
import { buildVietQrPayload, formatInvoicePeriod, formatVND } from "@smarthost/shared";
import type { InvoiceDetail } from "@smarthost/types";
import {
  AppText,
  Button,
  EmptyState,
  HeroCard,
  HeroChip,
  InfoRow,
  MoneyText,
  PaidState,
  Plate,
  ProgressFill,
  QueryView,
  ScanBeam,
  Screen,
  useMotion,
  usePaidTransition,
  VerifiedBadge,
} from "@/components";
import { isDemoMode } from "@/lib/env";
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

/**
 * The QR card appears with a fade + slight scale-up, then a scanner beam keeps sweeping the code ("this is the thing to
 * scan"). Transform/opacity only, UI thread. Reduced motion: plain fade, no beam.
 */
function QrReveal({ children }: { children: ReactNode }) {
  const { reduced } = useMotion();
  const { colors } = useTheme();
  const shown = useSharedValue(0);
  const [beam, setBeam] = useState(false);

  useEffect(() => {
    shown.set(withTiming(1, timing(reduced ? duration.fast : duration.slow, "enter")));
    const t = setTimeout(() => setBeam(true), duration.slow);
    return () => clearTimeout(t);
  }, [reduced, shown]);

  const card = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ scale: reduced ? 1 : pressScale + (1 - pressScale) * shown.get() }],
  }));

  return (
    <Animated.View style={card}>
      <View>
        {children}
        <ScanBeam color={colors.brand} active={beam} />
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
  // DEMO ONLY: preview what the tenant sees once the bank confirms. Purely visual — nothing is written, the invoice
  // stays unpaid (payments are confirmed only by the SePay webhook on the server).
  const [previewPaid, setPreviewPaid] = useState(false);

  const payload = useMemo(() => {
    if (!bank || amount <= 0) return null;
    try {
      return buildVietQrPayload({ bankBin: bank.bank_bin, accountNo: bank.account_number, amount, purpose: inv.payment_code });
    } catch {
      return null;
    }
  }, [bank, amount, inv.payment_code]);

  if (isPaid) {
    return <PaidState subtitle={`${formatInvoicePeriod(inv)} · Phòng ${inv.roomCode}`} amount={inv.total_amount} celebrate={celebrate} />;
  }
  if (previewPaid) {
    return (
      <>
        <PaidState subtitle={`${formatInvoicePeriod(inv)} · Phòng ${inv.roomCode}`} amount={amount} celebrate>
          <VerifiedBadge text="Đã xác minh ngân hàng" tone="info" style={{ alignSelf: "center" }} />
        </PaidState>
        <View style={[styles.previewNote, { backgroundColor: colors.warningSoft, borderRadius: radius.md }]}>
          <AppText variant="caption" tone="warning">
            Bản xem thử (dữ liệu mẫu) — chưa có giao dịch nào được ghi. Khi dùng thật, màn hình này tự hiện lúc tiền về.
          </AppText>
        </View>
        <Button title="Quay lại mã QR" variant="secondary" size="lg" onPress={() => setPreviewPaid(false)} />
      </>
    );
  }
  if (amount <= 0) {
    return <EmptyState title="Hóa đơn không cần thanh toán" description={formatInvoicePeriod(inv)} />;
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
      {/* 0 — the amount, on the teal hero */}
      <HeroCard>
        <HeroChip>
          <AppText variant="label" tone="hero">
            {formatInvoicePeriod(inv)} · Phòng {inv.roomCode}
          </AppText>
        </HeroChip>
        <AppText variant="bodyStrong" tone="heroMuted">
          {partial ? "Số tiền còn lại" : "Số tiền cần chuyển"}
        </AppText>
        <MoneyText amount={amount} variant="display" style={{ color: colors.heroForeground, fontSize: 40, lineHeight: 48 }} selectable adjustsFontSizeToFit numberOfLines={1} />
        {partial ? (
          <View style={styles.partial}>
            <AppText variant="caption" tone="heroMuted">
              Đã trả {formatVND(inv.paid_amount)} / {formatVND(inv.total_amount)}
            </AppText>
            <ProgressFill
              ratio={inv.paid_amount / inv.total_amount}
              color={colors.brandBright}
              style={{ backgroundColor: colors.accentPressed }}
              accessibilityLabel={`Đã trả ${formatVND(inv.paid_amount)} trên ${formatVND(inv.total_amount)}`}
            />
          </View>
        ) : null}
      </HeroCard>

      {/* 1 — the QR, big, on white */}
      <Plate style={styles.qrCard}>
        <QrReveal>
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
        <InfoRow label="Ngân hàng" value={bank.bank_name} />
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
      <View style={[styles.note, { backgroundColor: colors.infoSoft, borderRadius: radius.lg }]} accessible accessibilityRole="text">
        <ShieldCheck size={22} strokeWidth={2} color={colors.infoStrong} />
        <AppText variant="body" style={{ flex: 1, color: colors.infoStrong }}>
          Khi ngân hàng báo tiền về hoặc chủ nhà xác nhận, hóa đơn sẽ chuyển sang “Đã thanh toán”.
        </AppText>
      </View>

      <Button title="Chia sẻ thông tin" variant="secondary" size="lg" icon={<Share2 size={20} strokeWidth={2} color={colors.brandStrong} />} onPress={share} />
      {isDemoMode ? (
        <Button
          title="Xem thử khi đã thanh toán"
          variant="ghost"
          icon={<Eye size={20} strokeWidth={2} color={colors.accent} />}
          onPress={() => setPreviewPaid(true)}
          accessibilityHint="Chỉ là bản xem thử trong chế độ dữ liệu mẫu, không ghi giao dịch"
        />
      ) : null}
    </>
  );
}

/** QR frame padding (px) — the scan line spans the whole white frame. */
const QR_QUIET = 6;

const styles = StyleSheet.create({
  qrCard: { alignItems: "center", gap: 14, paddingVertical: 20 },
  qrFrame: { padding: QR_QUIET },
  details: { gap: 0, paddingTop: 16, paddingBottom: 16 },
  partial: { gap: 6, marginTop: 8 },
  code: { gap: 2, padding: 14, marginTop: 12 },
  note: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14 },
  previewNote: { padding: 12 },
});
