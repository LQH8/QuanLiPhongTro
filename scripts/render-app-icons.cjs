// Regenerates the Expo app icon set from the Homi H mark (geometry: frontend/mobile/src/components/motion/logo-mark.tsx,
// viewBox 3.5 4 33 33 = tight bbox). Canvas sizes/offsets match the original assets; only colours come from brand tokens.
// Usage (repo root): node scripts/render-app-icons.cjs  — needs Playwright's Chromium (already a dev dependency).
// android-icon-monochrome.png is shape-only and left untouched; iOS uses frontend/mobile/assets/expo.icon.
const { chromium } = require('playwright');
const path = require('path');
const TEAL = '#0D9488', WHITE = '#FFFFFF', WINDOW = '#FBBF24'; // packages/config brand.teal / brand.window
const mark = (size, x, y) => `
  <svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="3.5 4 33 33">
    <g fill="none" stroke="${WHITE}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M11 35V15.5"/><path d="M29 35V15.5"/><path d="M5.5 17.5 20 6l14.5 11.5"/>
    </g>
    <rect x="11" y="20" width="18" height="8.5" rx="2.5" fill="${WINDOW}"/>
  </svg>`;
const doc = (w, h, bg, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}${inner}</svg>`;
const JOBS = [
  ['icon.png', 1024, 1024, TEAL, mark(600, 212, 212)],
  ['android-icon-foreground.png', 512, 512, null, mark(250, 131, 131)],
  ['android-icon-background.png', 512, 512, TEAL, ''],
  ['splash-icon.png', 228, 213, null, mark(200, 14, 6)],
  ['favicon.png', 48, 48, TEAL, mark(28, 10, 10)],
];
(async () => {
  const out = process.argv[2] || path.join(__dirname, '..', 'frontend', 'mobile', 'assets', 'images');
  const b = await chromium.launch();
  for (const [name, w, h, bg, inner] of JOBS) {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await p.setContent(`<html><body style="margin:0;background:transparent">${doc(w, h, bg, inner)}</body></html>`);
    await p.screenshot({ path: path.join(out, name), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
    await p.close();
    console.log('wrote', name, w + 'x' + h);
  }
  await b.close();
})();
