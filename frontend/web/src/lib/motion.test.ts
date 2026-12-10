import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bezier, duration, easing, staggerDelay, stagger } from "@smarthost/config";
import { formatVND } from "@smarthost/shared";
import { countUpValue, cubicBezier } from "./motion";

describe("countUpValue (AnimatedNumber)", () => {
  const to = 12_345_678;

  it("lands exactly on the target and starts at the origin", () => {
    expect(countUpValue(0, to, 0)).toBe(0);
    expect(countUpValue(0, to, 1)).toBe(to);
    expect(countUpValue(0, to, 1.5)).toBe(to);
  });

  it("only produces whole đồng (no decimals) and never overshoots", () => {
    for (let i = 0; i <= 60; i++) {
      const v = countUpValue(0, to, i / 60);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeLessThanOrEqual(to);
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it("is monotonic — digits never jump backwards (no jitter)", () => {
    let prev = -1;
    for (let i = 0; i <= 120; i++) {
      const v = countUpValue(0, to, i / 120);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    let prevDown = Infinity;
    for (let i = 0; i <= 120; i++) {
      const v = countUpValue(5_000_000, 1_200_000, i / 120);
      expect(v).toBeLessThanOrEqual(prevDown);
      prevDown = v;
    }
  });

  it("every frame formats as valid VND (dấu chấm nghìn + ₫), final frame equals the server value", () => {
    for (let i = 0; i <= 10; i++) {
      expect(formatVND(countUpValue(0, to, i / 10))).toMatch(/^[\d.]+\s?₫$/);
    }
    expect(formatVND(countUpValue(0, to, 1))).toBe(formatVND(to));
  });
});

describe("cubicBezier", () => {
  it("matches the curve endpoints and stays within [0, 1] for the token curves", () => {
    for (const pts of Object.values(bezier)) {
      const f = cubicBezier(pts);
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      for (let i = 1; i < 20; i++) {
        const y = f(i / 20);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1.0001);
      }
    }
  });
  it("ease-out (enter) is ahead of linear at the midpoint", () => {
    expect(cubicBezier(bezier.enter)(0.5)).toBeGreaterThan(0.5);
  });
});

describe("motion tokens", () => {
  it("stay inside the documented ranges", () => {
    expect(duration.fast).toBeLessThanOrEqual(150);
    expect(duration.base).toBeGreaterThanOrEqual(120);
    expect(duration.base).toBeLessThanOrEqual(240);
    expect(duration.slow).toBeGreaterThanOrEqual(240);
    expect(duration.slow).toBeLessThanOrEqual(320);
    expect(duration.hero).toBeGreaterThanOrEqual(400);
    expect(duration.hero).toBeLessThanOrEqual(600);
    expect(stagger.step).toBeGreaterThanOrEqual(30);
    expect(stagger.step).toBeLessThanOrEqual(50);
  });
  it("cap the stagger at 12 items", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBe(3 * stagger.step);
    expect(staggerDelay(40)).toBe(stagger.max * stagger.step);
  });

  // globals.css mirrors the tokens as CSS variables — guard against drift (same idea as brand.test.ts).
  const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
  const cssVar = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim();
  it.each([
    ["dur-instant", `${duration.instant}ms`],
    ["dur-fast", `${duration.fast}ms`],
    ["dur-base", `${duration.base}ms`],
    ["dur-slow", `${duration.slow}ms`],
    ["dur-hero", `${duration.hero}ms`],
    ["dur-count", `${duration.count}ms`],
    ["dur-fill", `${duration.fill}ms`],
    ["dur-shimmer", `${duration.shimmer}ms`],
    ["dur-highlight", `${duration.highlight}ms`],
    ["ease-standard", easing.standard],
    ["ease-enter", easing.enter],
    ["ease-exit", easing.exit],
    ["ease-emphasized", easing.emphasized],
    ["stagger-step", `${stagger.step}ms`],
  ])("globals.css --%s mirrors the token", (name, expected) => {
    expect(cssVar(name)).toBe(expected);
  });
});
