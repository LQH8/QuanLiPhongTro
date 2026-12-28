import { expect, test, type Page } from "@playwright/test";
import { loginAs } from "./helpers";

/**
 * Motion layer (UX-005): reduced motion removes movement, the in-app switch overrides the OS,
 * count-up lands on the exact amount, and the end states of animations are stable (visual snapshots).
 */

/** Longest running animation/transition on the stagger items, in ms, plus their current transform. */
async function staggerState(page: Page) {
  return page.getByTestId("stagger-list").evaluate((list) =>
    Array.from(list.children).slice(0, 13).map((el) => {
      const cs = getComputedStyle(el);
      const ms = (v: string) => Math.max(...v.split(",").map((s) => (s.trim().endsWith("ms") ? parseFloat(s) : parseFloat(s) * 1000)));
      return { duration: ms(cs.animationDuration), delay: ms(cs.animationDelay), transform: cs.transform, opacity: Number(cs.opacity) };
    }),
  );
}

test.describe("motion — reduced motion", () => {
  test("OS reduced motion: no movement, no delays, end state immediately", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/design/motion");
    const items = await staggerState(page);
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      expect(it.duration).toBeLessThanOrEqual(1);
      expect(it.delay).toBe(0);
    }
    // after the (collapsed) animation every item rests untransformed and fully visible
    await expect.poll(async () => (await staggerState(page)).every((i) => (i.transform === "none" || i.transform === "matrix(1, 0, 0, 1, 0, 0)") && i.opacity === 1), { timeout: 3_000 }).toBe(true);
  });

  test("in-app switch 'Giảm' overrides an OS that allows motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => localStorage.setItem("homi-motion", "reduce"));
    await page.goto("/design/motion");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
    for (const it of await staggerState(page)) {
      expect(it.duration).toBeLessThanOrEqual(1);
      expect(it.delay).toBe(0);
    }
  });

  test("in-app switch 'Đầy đủ' keeps motion even when the OS asks to reduce", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.setItem("homi-motion", "full"));
    await page.goto("/design/motion");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "full");
    const items = await staggerState(page);
    expect(items[0]?.duration).toBeGreaterThanOrEqual(200); // --dur-base
    expect(items[3]?.delay).toBeGreaterThan(0); // staggered
    expect(items[12]?.duration ?? 0).toBeLessThanOrEqual(1); // 13th item: appears instantly (max 12 animated)
  });

  test("full motion: list items fade in one after another (40 ms apart)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/design/motion");
    const items = await staggerState(page);
    expect(items[1]!.delay - items[0]!.delay).toBe(40);
    expect(items[11]!.delay).toBe(11 * 40);
  });

  test("dashboard under reduced motion: nothing is left moved or hidden", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await loginAs(page, "OWNER");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/^Chào /);
    const countMoved = () =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll(".motion-stagger > *, .animate-fade-up, .animate-fade-in")).filter((el) => {
          // routes Next keeps mounted but hidden (<Activity>, e.g. the login page) never paint: skip them
          if (!el.checkVisibility()) return false;
          const cs = getComputedStyle(el);
          return (cs.transform !== "none" && cs.transform !== "matrix(1, 0, 0, 1, 0, 0)") || Number(cs.opacity) < 1;
        }).length,
      );
    // streamed sections arrive after the heading; under reduced motion each lands in its final state at once
    await expect.poll(countMoved, { timeout: 3_000 }).toBe(0);
  });
});

test.describe("motion — values and end states", () => {
  test("count-up lands exactly on the VND amount", async ({ page }) => {
    await page.goto("/design/motion");
    const box = page.getByTestId("count-up");
    const value = Number(await box.getAttribute("data-value"));
    expect(value).toBeGreaterThan(0);
    const digits = (s: string | null) => (s ?? "").replace(/[^0-9]/g, "");
    // screen readers get the exact amount (đ, thousands dots) without the animation
    const sr = box.locator(".sr-only").first();
    expect(digits(await sr.textContent())).toBe(String(value));
    await expect(sr).toHaveText(/₫/);
    // the animated copy finishes on exactly the same text
    const final = await sr.textContent();
    // the count-up starts when the figure is on screen (IntersectionObserver)
    await box.scrollIntoViewIfNeeded();
    await expect.poll(async () => (await box.locator("[aria-hidden]").last().textContent())?.trim(), { timeout: 5_000 }).toBe(final?.trim());
  });

  test("status badge morph keeps the word (not colour/motion alone)", async ({ page }) => {
    await page.goto("/design/motion");
    const badge = page.getByTestId("status-badge");
    const before = await badge.getAttribute("data-status");
    await page.getByTestId("status-toggle").click();
    await expect(badge).not.toHaveAttribute("data-status", before ?? "");
    await expect(badge).toContainText(/thanh toán/i);
  });

  test("visual end states (reduced motion = final frame)", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "snapshots on desktop only");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/design/motion");
    for (const id of ["logo-draw", "logo-loader", "logo-success", "logo-static"]) {
      await expect(page.getByTestId(id)).toHaveScreenshot(`${id}.png`, { maxDiffPixelRatio: 0.02 });
    }
    await expect(page.getByTestId("status-badge")).toHaveScreenshot("status-badge.png", { maxDiffPixelRatio: 0.02 });
  });
});
