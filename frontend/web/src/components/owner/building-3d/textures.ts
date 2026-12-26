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

/** Room plate: one bold line ("P.101"), rounded plate with a coloured left stripe (the room's state). */
export function labelTexture(text: string, o: { bg: string; fg: string; accent: string }) {
  const W = 400;
  const H = 112;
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
  ctx.fillRect(4, 4, 18, H - 8);
  ctx.restore();
  ctx.fillStyle = o.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 64;
  ctx.font = `800 ${size}px ${appFont()}`;
  while (ctx.measureText(text).width > W - 56 && size > 30) {
    size -= 4;
    ctx.font = `800 ${size}px ${appFont()}`;
  }
  ctx.fillText(text, W / 2 + 8, H / 2 + 3);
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
