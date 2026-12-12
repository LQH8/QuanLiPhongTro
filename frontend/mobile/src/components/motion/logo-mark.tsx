import { distance, duration } from "@smarthost/config";
import { useEffect } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, useAnimatedProps, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { G, Path, Rect } from "react-native-svg";
import { useTheme } from "@/theme";
import { linear, timing } from "./config";
import { useMotion } from "./motion-preference";

/**
 * Homi "H" mark (same geometry as frontend/web/src/components/brand/logo-mark.tsx, viewBox 0 0 40 40):
 * two stems = walls, chevron = roof, crossbar = a warm lit window (`window` token).
 *
 *  static   the logo
 *  draw     intro, `duration.logoIntro` once per app session: stems draw upward, the roof drops in, the window lights up
 *  loader   window opacity 0.4 ↔ 1, `duration.loaderPulse` per half cycle — loading
 *  success  window turns success green and a check draws in — money confirmed
 *
 * All animation runs on the UI thread via animatedProps. Reduced motion → the static end state (success keeps the
 * green window + check, so the status never depends on the movement).
 */
export type LogoMarkVariant = "static" | "draw" | "loader" | "success";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

const STEM_LEFT = "M11 35 V15.5";
const STEM_RIGHT = "M29 35 V15.5";
const CHECK = "M16.2 24.1l2.6 2.5 5.2-5.1";
/** Roof chevron, optionally shifted up by `dy` units (for the drop-in). */
function roofPath(dy: number) {
  "worklet";
  return `M5.5 ${17.5 - dy} 20 ${6 - dy}l14.5 11.5`;
}

/** Path lengths (react-native-svg has no pathLength), from the geometry above. */
const STEM_LEN = 35 - 15.5;
const CHECK_LEN = Math.hypot(2.6, 2.5) + Math.hypot(5.2, 5.1);

/** Loader pulse floor. */
const LOADER_MIN_OPACITY = 0.4;

/** Intro schedule inside `duration.logoIntro`: stems → roof → window, ending exactly at logoIntro. */
const INTRO = {
  stemMs: duration.hero,
  stemStagger: duration.instant,
  roofDelay: duration.hero - duration.instant,
  roofMs: duration.slow,
  windowDelay: duration.logoIntro - duration.hero,
  windowMs: duration.hero,
} as const;

/** The intro plays once per app session (first screen / sign-in), later mounts show the finished mark. */
let introPlayed = false;

export interface LogoMarkProps {
  variant?: LogoMarkVariant;
  size?: number;
  /** Stroke colour of stems + roof (default: theme primary). Use `fixedColors.onMedia`-like light colours on navy. */
  color?: string;
  /** Window fill (default: the warm `window` token). */
  windowColor?: string;
  /** success: animate the change (true, default) or show the end state (an invoice that was already paid). */
  animate?: boolean;
  /** Accessible name; omit when a visible label sits next to the mark. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function LogoMark({ variant = "static", size = 40, color, windowColor, animate = true, accessibilityLabel, style }: LogoMarkProps) {
  const { colors } = useTheme();
  const { reduced } = useMotion();
  const play = !reduced && animate && (variant !== "draw" || !introPlayed);

  // 0 → 1 progress values (1 = finished state)
  const stemL = useSharedValue(variant === "draw" && play ? 0 : 1);
  const stemR = useSharedValue(variant === "draw" && play ? 0 : 1);
  const roof = useSharedValue(variant === "draw" && play ? 0 : 1);
  const lit = useSharedValue(variant === "draw" && play ? 0 : 1);
  const green = useSharedValue(variant === "success" ? (play ? 0 : 1) : 0);
  const check = useSharedValue(variant === "success" ? (play ? 0 : 1) : 0);

  useEffect(() => {
    if (variant === "draw" && play) {
      stemL.set(withTiming(1, timing(INTRO.stemMs, "enter")));
      stemR.set(withDelay(INTRO.stemStagger, withTiming(1, timing(INTRO.stemMs, "enter"))));
      roof.set(withDelay(INTRO.roofDelay, withTiming(1, timing(INTRO.roofMs, "emphasized"))));
      lit.set(withDelay(INTRO.windowDelay, withTiming(1, timing(INTRO.windowMs, "standard"))));
      // counts as "played" only if it was on screen to the end (a loading flash does not use it up)
      const done = setTimeout(() => {
        introPlayed = true;
      }, duration.logoIntro);
      return () => clearTimeout(done);
    }
    if (variant === "loader" && !reduced) {
      lit.set(LOADER_MIN_OPACITY);
      lit.set(withRepeat(withTiming(1, linear(duration.loaderPulse)), -1, true));
      return () => cancelAnimation(lit);
    }
    if (variant === "loader") lit.set(1);
    if (variant === "success") {
      if (play) {
        green.set(0);
        check.set(0);
        green.set(withTiming(1, timing(duration.base, "standard")));
        check.set(withDelay(duration.fast, withTiming(1, timing(duration.slow, "enter"))));
      } else {
        green.set(1);
        check.set(1);
      }
    }
    return undefined;
  }, [variant, play, reduced, stemL, stemR, roof, lit, green, check]);

  const stemLProps = useAnimatedProps(() => ({ strokeDashoffset: STEM_LEN * (1 - stemL.get()), opacity: stemL.get() > 0 ? 1 : 0 }));
  const stemRProps = useAnimatedProps(() => ({ strokeDashoffset: STEM_LEN * (1 - stemR.get()), opacity: stemR.get() > 0 ? 1 : 0 }));
  const roofProps = useAnimatedProps(() => ({ d: roofPath(distance.page * (1 - roof.get())), opacity: roof.get() }));
  const windowProps = useAnimatedProps(() => ({ opacity: lit.get() }));
  const greenProps = useAnimatedProps(() => ({ opacity: green.get() }));
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: CHECK_LEN * (1 - check.get()), opacity: check.get() > 0 ? 1 : 0 }));

  const stroke = color ?? colors.primary;
  const label = accessibilityLabel ?? (variant === "loader" ? "Đang tải" : undefined);
  return (
    <View
      style={[{ width: size, height: size }, style]}
      accessible={!!label}
      accessibilityRole={label ? (variant === "loader" ? "progressbar" : "image") : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
      accessibilityElementsHidden={!label}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <G fill="none" stroke={stroke} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">
          <AnimatedPath d={STEM_LEFT} strokeDasharray={[STEM_LEN, STEM_LEN]} animatedProps={stemLProps} />
          <AnimatedPath d={STEM_RIGHT} strokeDasharray={[STEM_LEN, STEM_LEN]} animatedProps={stemRProps} />
          <AnimatedPath d={roofPath(0)} animatedProps={roofProps} />
        </G>
        <AnimatedRect x={11} y={20} width={18} height={8.5} rx={2.5} fill={windowColor ?? colors.window} animatedProps={windowProps} />
        {variant === "success" ? (
          <>
            <AnimatedRect x={11} y={20} width={18} height={8.5} rx={2.5} fill={colors.success} animatedProps={greenProps} />
            <AnimatedPath
              d={CHECK}
              fill="none"
              stroke={colors.brandForeground}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={[CHECK_LEN, CHECK_LEN]}
              animatedProps={checkProps}
            />
          </>
        ) : null}
      </Svg>
    </View>
  );
}

/** Centered loader: the mark with a pulsing window (role progressbar, "Đang tải"). */
export function LogoLoader({ size = 44, label = "Đang tải", style }: { size?: number; label?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ alignItems: "center", justifyContent: "center" }, style]}>
      <LogoMark variant="loader" size={size} accessibilityLabel={label} />
    </View>
  );
}
