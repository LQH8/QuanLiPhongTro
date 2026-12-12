/**
 * THE ONLY FILE THAT KNOWS WHICH FONT FILES ARE LOADED.
 * Be Vietnam Pro everywhere (first-class Vietnamese diacritics). Same type system as the web app.
 * Only the weights the UI uses are bundled, each imported from its weight subpath.
 */
import { BeVietnamPro_400Regular } from "@expo-google-fonts/be-vietnam-pro/400Regular";
import { BeVietnamPro_500Medium } from "@expo-google-fonts/be-vietnam-pro/500Medium";
import { BeVietnamPro_600SemiBold } from "@expo-google-fonts/be-vietnam-pro/600SemiBold";
import { BeVietnamPro_700Bold } from "@expo-google-fonts/be-vietnam-pro/700Bold";
import { BeVietnamPro_800ExtraBold } from "@expo-google-fonts/be-vietnam-pro/800ExtraBold";

/** Passed to useFonts() in src/app/_layout.tsx. Keys become the registered family names. */
export const fontFiles = {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
} as const;

/** Role → registered family name. Components use only these keys. */
export const fonts = {
  regular: "BeVietnamPro_400Regular",
  medium: "BeVietnamPro_500Medium",
  semibold: "BeVietnamPro_600SemiBold",
  bold: "BeVietnamPro_700Bold",
  /** display headings + big figures (web uses Plus Jakarta Sans 800; not bundled on mobile — Be Vietnam Pro 800 instead) */
  display: "BeVietnamPro_800ExtraBold",
  /** codes (payment code, invoice no.): semibold sans — no monospace face in the friendly system */
  mono: "BeVietnamPro_600SemiBold",
} as const satisfies Record<string, keyof typeof fontFiles>;
