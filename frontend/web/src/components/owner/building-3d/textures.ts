/**
 * Text as textures, drawn on a <canvas> in the app's own font (no font download: the CSP allows `font-src 'self'`
 * and `connect-src 'self'` only, so drei <Text> — which fetches a font — is not used). Unlit materials keep labels
 * crisp on a projector in both moods. Callers dispose the textures they create.
 */
import * as THREE from "three";

function appFont() {
  if (typeof document === "undefined") return "system-ui, sans-serif";
  return getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function finish(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Status symbols on the room plates, so a state never depends on colour alone. Lucide outlines (24 × 24), as in the legend. */
export type Glyph = "check" | "money" | "info" | "empty" | "tool" | "clock" | "warning" | "add" | "none" | "up" | "down" | "pen";
const GLYPH: Record<Glyph, string> = {
  check: "M20 6 9 17l-5-5",
  money: "M3 6h18v12H3z M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4 M6 12h.01 M18 12h.01",
  info: "M12 11v7 M12 6h.01",
  empty: "M5 5h3 M16 5h3v3 M19 16v3h-3 M8 19H5v-3 M5 8V5",
  tool: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M12 7v5l3 2",
  warning: "M12 4v10 M12 19h.01",
  add: "M12 5v14 M5 12h14",
  none: "M6 12h12",
  up: "M4 17l6-6 4 4 7-8 M15 7h6v6",
  down: "M12 4v13 M6 12l6 6 6-6",
  pen: "M4 20h4L19 9l-4-4L4 16z",
};

/** Room plate: one bold line ("P.101") next to a coloured tab with the symbol of the room's state. */
export function labelTexture(text: string, o: { bg: string; fg: string; accent: string; glyph: Glyph; onAccent: string }) {
  const W = 400;
  const H = 112;
  const TAB = 92;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  roundRect(ctx, 4, 4, W - 8, H - 8, 22);
  ctx.fillStyle = o.bg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = o.accent;
  ctx.fillRect(4, 4, TAB, H - 8);
  ctx.restore();
  ctx.save();
  ctx.translate(4 + TAB / 2 - 30, H / 2 - 30);
  ctx.scale(2.5, 2.5);
  ctx.strokeStyle = o.onAccent;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D(GLYPH[o.glyph]));
  ctx.restore();
  ctx.fillStyle = o.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 64;
  ctx.font = `800 ${size}px ${appFont()}`;
  while (ctx.measureText(text).width > W - TAB - 36 && size > 30) {
    size -= 4;
    ctx.font = `800 ${size}px ${appFont()}`;
  }
  ctx.fillText(text, (W + TAB) / 2, H / 2 + 3);
  return { texture: finish(canvas), aspect: W / H };
}

/** Sign: a title line and up to two detail lines (building overview, khu trọ sign, building plate). */
export function signTexture(lines: { title: string; detail?: string; detail2?: string }, o: { bg: string; fg: string; muted?: string; width?: number }) {
  const W = o.width ?? 640;
  const rows = 1 + (lines.detail ? 1 : 0) + (lines.detail2 ? 1 : 0);
  const H = 40 + 76 + (rows - 1) * 54;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  roundRect(ctx, 4, 4, W - 8, H - 8, 28);
  ctx.fillStyle = o.bg;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const font = appFont();
  const fit = (text: string, weight: number, start: number) => {
    let size = start;
    ctx.font = `${weight} ${size}px ${font}`;
    while (ctx.measureText(text).width > W - 48 && size > 22) {
      size -= 2;
      ctx.font = `${weight} ${size}px ${font}`;
    }
  };
  ctx.fillStyle = o.fg;
  fit(lines.title, 800, 60);
  ctx.fillText(lines.title, W / 2, 20 + 38);
  ctx.fillStyle = o.muted ?? o.fg;
  if (lines.detail) {
    fit(lines.detail, 600, 38);
    ctx.fillText(lines.detail, W / 2, 20 + 76 + 26);
  }
  if (lines.detail2) {
    fit(lines.detail2, 600, 38);
    ctx.fillText(lines.detail2, W / 2, 20 + 76 + 54 + 26);
  }
  return { texture: finish(canvas), aspect: W / H };
}
