import { formatVND } from "@smarthost/shared";
import { numericStyle } from "@/theme";
import { AppText, type AppTextProps } from "./app-text";

export function MoneyText({ amount, ...rest }: { amount: number } & Omit<AppTextProps, "children">) {
  return (
    <AppText {...rest} style={[numericStyle, rest.style]}>
      {formatVND(amount)}
    </AppText>
  );
}
