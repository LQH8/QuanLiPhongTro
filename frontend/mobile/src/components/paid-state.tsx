import { formatVND } from "@smarthost/shared";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "./app-text";
import { Plate } from "./card";
import { MoneyText } from "./money-text";
import { Confetti, haptics, LogoMark } from "./motion";

/**
 * True once this screen has seen the invoice go from unpaid to paid (e.g. the tenant paid in the bank app and the
 * refetch on return shows "paid"). An invoice that was already paid when opened does not count — no celebration for
 * old news.
 */
export function usePaidTransition(isPaid: boolean | undefined): boolean {
  // derived during render (React's "store previous props" pattern) so the paid state mounts already celebrating.
  // `undefined` = not loaded yet: the first known value is the baseline, not a change.
  const [prevPaid, setPrevPaid] = useState(isPaid);
  const [celebrate, setCelebrate] = useState(false);
  if (isPaid !== undefined && prevPaid !== isPaid) {
    setPrevPaid(isPaid);
    setCelebrate(prevPaid === false && isPaid);
  }
  return celebrate;
}

export interface PaidStateProps {
  /** e.g. "Tháng 11/2026 · Phòng A101" */
  subtitle?: string;
  amount: number;
  /** Play the change (window turns green + check draws) and a success haptic once. Otherwise the calm end state. */
  celebrate?: boolean;
  children?: ReactNode;
}

/**
 * Full-width success state for a paid invoice: the Homi mark with the success window + tick draw, a plain sentence and
 * the amount. When it just happened: one confetti burst + success vibration. The words carry the status.
 */
export function PaidState({ subtitle, amount, celebrate = false, children }: PaidStateProps) {
  useEffect(() => {
    if (celebrate) haptics.success();
  }, [celebrate]);
  return (
    <Plate style={styles.plate}>
      <View
        style={styles.center}
        accessible
        accessibilityRole="summary"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`Đã thanh toán đủ ${formatVND(amount)}${subtitle ? `, ${subtitle}` : ""}`}>
        <LogoMark variant="success" size={84} animate={celebrate} />
        <AppText variant="title" tone="success" align="center">
          Đã thanh toán đủ
        </AppText>
        {subtitle ? (
          <AppText variant="body" tone="muted" align="center">
            {subtitle}
          </AppText>
        ) : null}
        <MoneyText amount={amount} variant="heading" align="center" />
      </View>
      {children}
      <Confetti play={celebrate} />
    </Plate>
  );
}

const styles = StyleSheet.create({
  plate: { alignSelf: "stretch", paddingVertical: 28, gap: 12 },
  center: { alignItems: "center", gap: 8 },
});
