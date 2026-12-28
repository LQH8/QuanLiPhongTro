"use client";

/**
 * The three.js scene of Phòng › 3D (react-three-fiber). Everything is procedural (boxes, a prism roof, canvas-text
 * plates) — no .glb, no font or HDR download (CSP: connect-src / font-src 'self').
 *
 * Opened floors (one chosen floor, a lifted roof, or floors pulled apart) lose their ceilings: interior.ts decides what
 * each room shows from its real state and its own equipment list. Light: a sun from the front right (the side the camera sees, so walls keep the
 * legend's colours) plus three's procedural RoomEnvironment for soft shading.
 *
 * Performance: one InstancedMesh per kind of part *per building* (rooms, slabs, stairs, railings, windows, doors,
 * AC units, plants), so a 300-room campus is ~10 draw calls per tòa. Floors are not separate meshes: an animator per
 * building computes each floor's height offset (explode) and visibility (slice) and re-writes the instance matrices
 * only while something moves. The canvas renders on demand (frameloop="demand"), so an idle 3D view costs nothing.
 * Every geometry / material / texture created here is disposed when it is replaced or unmounted.
 */
import * as React from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { DIM, fitDistance, focusFrame, ISO_DIRECTION, type Box, type BuildingLayout, type RoomSlot, type SceneLayout } from "./layout";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { KIND_COLOR, KIND_GLYPH, PAYMENT_COLOR, PAYMENT_GLYPH, SCENE, UTILITY_COLOR, UTILITY_GLYPH, type Mood, type ScenePalette } from "./colors";
import { emptyInterior, furnishRoom, OPEN_WALL } from "./interior";
import { roomLabel, type Room3D } from "./model";
import { labelTexture, signTexture, type Glyph } from "./textures";
import { KayKitStreet } from "./kaykit";

export type Lens = "status" | "payment" | "utility";

export interface CameraCommand {
  kind: "overview" | "iso" | "front" | "room" | "building" | "floor";
  /** room id (room), building id (building), floor index as string (floor) */
  id?: string;
  nonce: number;
}

export interface BuildingStats {
  total: number;
  occupied: number;
  overdue: number;
  maintenance: number;
}

export interface Building3DSceneProps {
  layout: SceneLayout;
  rooms: ReadonlyMap<string, Room3D>;
  stats: ReadonlyMap<string, BuildingStats>;
  mood: Mood;
  lens: Lens;
  /** building in focus (others dimmed); null = whole khu */
  focusId: string | null;
  /** floor index shown on top (floors above and the roof are hidden); null = all floors */
  slice: number | null;
  exploded: boolean;
  roofLifted: boolean;
  autoRotate: boolean;
  /** draw the KayKit street (road, cars, street lights) in front of the khu trọ */
  street: boolean;
  reducedMotion: boolean;
  /** rooms matching the page filter (others are dimmed); null = no filter */
  matchIds: ReadonlySet<string> | null;
  hoveredId: string | null;
  selectedId: string | null;
  command: CameraCommand;
  /** screen space covered by an overlay (room drawer / list): the picture is centred in what is left */
  inset: { right: number; bottomFraction: number };
  onHover: (id: string | null) => void;
  /** pointer position over the canvas (CSS px), for the DOM tooltip — called often, must not set React state */
  onPointer: (x: number, y: number) => void;
  onSelect: (id: string) => void;
  onFocusBuilding: (id: string) => void;
  onReady?: () => void;
}

const FOV = 35;
const EXPLODE_GAP = 2.4;
const ROOF_LIFT = 4.6;
const HOVER_LIFT = 0.18;
const DAMP = 4.5;

// ───────────────────────── geometry of one building (pure) ─────────────────────────
interface Piece extends Box {
  /** floor index; `floors` = roof level (hidden whenever a floor is sliced) */
  f: number;
}
interface RoomPiece extends RoomSlot {
  f: number;
  /** ceiling removed: drawn as a floor pad + low walls + interior */
  open?: boolean;
}
interface Plate {
  roomId: string;
  code: string;
  f: number;
  front: { p: [number, number, number]; ry: number };
  back: { p: [number, number, number]; ry: number };
  /** the label when looking down at one floor: lying just inside the door */
  floorLabel: [number, number, number];
  width: number;
  topWidth: number;
}
interface Pieces {
  floors: number;
  slabs: Piece[];
  rooms: RoomPiece[];
  stairs: Piece[];
  rails: Piece[];
  /** feet of the ground-floor label boards */
  posts: Piece[];
  windows: Array<Piece & { roomId: string }>;
  frames: Piece[];
  doors: Piece[];
  acs: Piece[];
  pots: Piece[];
  leaves: Piece[];
  roof: Piece[];
  parapets: Piece[];
  caps: Piece[];
  /** lying steel water tanks and their legs ("bồn inox") */
  tanks: Piece[];
  legs: Piece[];
  plates: Plate[];
  /** rooftop sign anchor (flat roof) */
  sign: { p: [number, number, number]; w: number } | null;
}

const SIDES: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
type Rect = { x: number; z: number; w: number; d: number };
const inside = (r: Rect, x: number, z: number) => Math.abs(x - r.x) < r.w / 2 - 0.01 && Math.abs(z - r.z) < r.d / 2 - 0.01;

function railEdge(out: Piece[], x1: number, z1: number, x2: number, z2: number, y: number, f: number, height = 1.05) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  if (len < 0.2) return;
  const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
  const mx = (x1 + x2) / 2;
  const mz = (z1 + z2) / 2;
  out.push({ x: mx, y: y + height, z: mz, w: alongX ? len : 0.07, h: 0.07, d: alongX ? 0.07 : len, f });
  out.push({ x: mx, y: y + height * 0.5, z: mz, w: alongX ? len : 0.04, h: 0.04, d: alongX ? 0.04 : len, f });
  const n = Math.max(2, Math.ceil(len / 1.7) + 1);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    out.push({ x: x1 + (x2 - x1) * t, y: y + height / 2, z: z1 + (z2 - z1) * t, w: 0.07, h: height, d: 0.07, f });
  }
}

export function piecesOf(b: BuildingLayout, small: boolean): Pieces {
  const out: Pieces = { floors: b.floors.length, slabs: [], rooms: [], stairs: [], rails: [], posts: [], windows: [], frames: [], doors: [], acs: [], pots: [], leaves: [], roof: [], parapets: [], caps: [], tanks: [], legs: [], plates: [], sign: null };
  const plateW = small ? 2.6 : 2.4;
  const PLATE_ASPECT = 400 / 112; // labelTexture canvas
  b.floors.forEach((fl) => {
    const f = fl.index;
    const slabY = fl.y + DIM.slab / 2;
    const rects: Rect[] = [...fl.rooms, ...fl.terraces, ...fl.corridors, ...fl.stairs];
    for (const r of rects) out.slabs.push({ x: r.x, y: slabY, z: r.z, w: r.w, h: DIM.slab, d: r.d, f });
    for (const s of fl.stairs) out.stairs.push({ ...s, f });
    const solid = (x: number, z: number, self?: Rect) => rects.some((r) => r !== self && inside(r, x, z));

    // the stair core is a wall, not a blind block: a tall window on every outer side
    for (const s of fl.stairs) {
      for (const [sx, sz] of SIDES) {
        const half = sx ? s.w / 2 : s.d / 2;
        if (solid(s.x + sx * (half + 0.3), s.z + sz * (half + 0.3), s)) continue;
        const box = (grow: number, t: number): Piece => ({ x: s.x + sx * (half + t / 2), y: s.y + 0.1, z: s.z + sz * (half + t / 2), w: sx ? t : 0.8 + grow, h: 1.7 + grow, d: sx ? 0.8 + grow : t, f });
        out.frames.push(box(0.16, 0.05));
        out.windows.push({ ...box(0, 0.08), roomId: "" });
      }
    }

    // railings: open corridor edges + free ends, terraces (never on the ground floor: that is the yard / entrance)
    if (f > 0) {
      for (const c of fl.corridors) {
        const alongX = c.w >= c.d;
        const hx = c.w / 2;
        const hz = c.d / 2;
        if (c.open) {
          const [ox, oz] = c.open;
          if (alongX) railEdge(out.rails, c.x - hx, c.z + oz * (hz - 0.05), c.x + hx, c.z + oz * (hz - 0.05), fl.y + DIM.slab, f);
          else railEdge(out.rails, c.x + ox * (hx - 0.05), c.z - hz, c.x + ox * (hx - 0.05), c.z + hz, fl.y + DIM.slab, f);
        }
        // short ends that open onto air
        for (const s of [-1, 1]) {
          if (alongX) {
            const ex = c.x + s * (hx - 0.05);
            if (!solid(c.x + s * (hx + 0.3), c.z, c)) railEdge(out.rails, ex, c.z - hz, ex, c.z + hz, fl.y + DIM.slab, f);
          } else {
            const ez = c.z + s * (hz - 0.05);
            if (!solid(c.x, c.z + s * (hz + 0.3), c)) railEdge(out.rails, c.x - hx, ez, c.x + hx, ez, fl.y + DIM.slab, f);
          }
        }
      }
      for (const t of fl.terraces) {
        const [fx, fz] = t.facing;
        for (const [sx, sz] of SIDES) {
          if (sx === fx && sz === fz) continue; // side towards the corridor stays open
          const px = t.x + sx * (t.w / 2 + 0.3);
          const pz = t.z + sz * (t.d / 2 + 0.3);
          if (solid(px, pz, t)) continue;
          const ex = t.x + sx * (t.w / 2 - 0.05);
          const ez = t.z + sz * (t.d / 2 - 0.05);
          if (sx !== 0) railEdge(out.rails, ex, t.z - t.d / 2, ex, t.z + t.d / 2, t.y, f);
          else railEdge(out.rails, t.x - t.w / 2, ez, t.x + t.w / 2, ez, t.y, f);
        }
      }
    }
    // a potted plant on every terrace (balcony garden upstairs, front patio downstairs)
    for (const t of fl.terraces) {
      out.pots.push({ x: t.x, y: t.y + 0.25, z: t.z, w: 0.6, h: 0.5, d: 0.6, f });
      out.leaves.push({ x: t.x, y: t.y + 0.95, z: t.z, w: 1.1, h: 1.0, d: 1.1, f });
    }

    for (const r of fl.rooms) {
      out.rooms.push({ ...r, f });
      const [fx, fz] = r.facing;
      const facesX = fx !== 0;
      const hd = facesX ? r.w / 2 : r.d / 2; // half depth towards the corridor
      const hw = facesX ? r.d / 2 : r.w / 2; // half width along the wall
      const ax = facesX ? 0 : 1; // along-the-wall unit vector
      const az = facesX ? 1 : 0;
      const bottom = r.y - r.h / 2;
      const top = r.y + r.h / 2;
      const front = (along: number, out_: number, y: number, w: number, h: number, t: number): Box => ({
        x: r.x + fx * (hd + out_) + ax * along,
        y,
        z: r.z + fz * (hd + out_) + az * along,
        w: facesX ? t : w,
        h,
        d: facesX ? w : t,
      });
      const back = (along: number, out_: number, y: number, w: number, h: number, t: number): Box => ({
        x: r.x - fx * (hd + out_) + ax * along,
        y,
        z: r.z - fz * (hd + out_) + az * along,
        w: facesX ? t : w,
        h,
        d: facesX ? w : t,
      });
      out.doors.push({ ...front(-hw * 0.46, 0.02, bottom + 0.95, 0.92, 1.9, 0.06), f });
      out.frames.push({ ...front(hw * 0.42, 0.02, bottom + 1.4, 1.21, 1.06, 0.05), f }, { ...front(hw * 0.42, 0.06, bottom + 1.4, 0.06, 0.9, 0.05), f }, { ...front(hw * 0.42, 0.08, bottom + 0.88, 1.3, 0.07, 0.18), f });
      out.windows.push({ ...front(hw * 0.42, 0.03, bottom + 1.4, 1.05, 0.9, 0.08), f, roomId: r.roomId });
      const bw = Math.min(1.6, hw * 1.1);
      out.frames.push({ ...back(0, 0.02, bottom + 1.4, bw + 0.16, 1.11, 0.05), f }, { ...back(0, 0.06, bottom + 1.4, 0.06, 0.95, 0.05), f }, { ...back(0, 0.08, bottom + 0.86, bw + 0.24, 0.07, 0.18), f });
      out.windows.push({ ...back(0, 0.03, bottom + 1.4, bw, 0.95, 0.08), f, roomId: r.roomId });
      if (!small) out.acs.push({ ...back(hw * 0.62, 0.16, bottom + 0.6, 0.78, 0.5, 0.3), f });
      const ry = Math.atan2(fx, fz);
      const width = Math.min(plateW, hw * 1.55);
      const plateH = width / PLATE_ASPECT;
      const plateY = top - 0.12 - plateH / 2;
      // The wall above the door sits under the next floor's walkway (hidden from a camera looking down), so when an
      // open corridor runs in front, the plate hangs on its railing — or, downstairs, on a little board on posts.
      const fpx = r.x + fx * (hd + 0.5);
      const fpz = r.z + fz * (hd + 0.5);
      const walk = fl.corridors.find((c) => c.open && c.open[0] === fx && c.open[1] === fz && inside(c, fpx, fpz));
      let frontP: [number, number, number] = [r.x + fx * (hd + 0.04), plateY, r.z + fz * (hd + 0.04)];
      if (walk) {
        const depth = facesX ? walk.w : walk.d;
        const ex = r.x + fx * (hd + depth + 0.06);
        const ez = r.z + fz * (hd + depth + 0.06);
        const base = fl.y + DIM.slab;
        const cy = base + 0.4 + plateH / 2;
        frontP = [ex, cy, ez];
        if (f === 0) {
          for (const sgn of [-1, 1]) {
            out.posts.push({ x: ex - fx * 0.04 + ax * sgn * width * 0.38, y: base + 0.2, z: ez - fz * 0.04 + az * sgn * width * 0.38, w: 0.07, h: 0.4, d: 0.07, f });
          }
        }
      }
      out.plates.push({
        roomId: r.roomId,
        code: r.code,
        f,
        front: { p: frontP, ry },
        back: { p: [r.x - fx * (hd + 0.04), plateY, r.z - fz * (hd + 0.04)], ry: Math.atan2(-fx, -fz) },
        floorLabel: [r.x + fx * (facesX ? 0.95 : 1.55), bottom + 0.13, r.z + fz * 1.55],
        width,
        topWidth: Math.min(small ? 2.8 : 2.2, hw * 1.7),
      });
    }
  });

  // roof level (index = floors): flat roof slabs + stair housing + water tank + sign; the gable roof is its own mesh
  const n = b.floors.length;
  const last = b.floors[n - 1];
  if (last && b.roof === "flat") {
    const topY = n * DIM.floorH;
    for (const r of [...last.rooms, ...last.terraces, ...last.corridors, ...last.stairs]) out.roof.push({ x: r.x, y: topY + 0.17, z: r.z, w: r.w + 0.12, h: 0.34, d: r.d + 0.12, f: n });
    // low wall around the roof, on outer edges only
    const top: Rect[] = [...last.rooms, ...last.terraces, ...last.corridors, ...last.stairs];
    for (const r of top) {
      for (const [sx, sz] of SIDES) {
        const half = sx ? r.w / 2 : r.d / 2;
        // 0.2 m off the middle: the middle of a corridor can be the seam between two rooms, which counts as neither
        if (top.some((o) => o !== r && inside(o, r.x + sx * (half + 0.3) + (sx ? 0 : 0.2), r.z + sz * (half + 0.3) + (sx ? 0.2 : 0)))) continue;
        out.parapets.push({ x: r.x + sx * (half - 0.02), y: topY + 0.6, z: r.z + sz * (half - 0.02), w: sx ? 0.18 : r.w + 0.14, h: 0.55, d: sx ? r.d + 0.14 : 0.18, f: n });
      }
    }
    // one lying steel tank per five rooms of the top floor (at least one)
    const anchors = [...last.rooms, ...last.terraces].filter((_, i) => i % 5 === 1 || last.rooms.length + last.terraces.length === 1);
    for (const r of anchors) {
      const y = topY + 0.34;
      out.tanks.push({ x: r.x, y: y + 1.05, z: r.z, w: 1.9, h: 1.1, d: 1.1, f: n });
      for (const lx of [-0.55, 0.55]) out.legs.push({ x: r.x + lx, y: y + 0.28, z: r.z, w: 0.1, h: 0.56, d: 0.9, f: n });
    }
    const core = last.stairs[0];
    if (core) {
      const cw = Math.min(core.w, DIM.stair + 0.4);
      const cd = Math.min(core.d, DIM.stair + 0.6);
      out.stairs.push({ x: core.x, y: topY + 0.34 + 1.1, z: core.z, w: cw, h: 2.2, d: cd, f: n });
      out.caps.push({ x: core.x, y: topY + 0.34 + 2.26, z: core.z, w: cw + 0.3, h: 0.12, d: cd + 0.3, f: n });
      out.sign = { p: [core.x, topY + 0.34 + 2.2 + 0.05, core.z + cd / 2 + 0.05], w: Math.max(4.2, cw * 1.6) };
    }
  }
  return out;
}

/** World anchor of a room (centre), with the explode offset. */
function roomAnchor(layout: SceneLayout, roomId: string, exploded: boolean) {
  for (const b of layout.buildings) {
    for (const fl of b.floors) {
      const r = fl.rooms.find((x) => x.roomId === roomId);
      if (r) return { b, r, y: r.y + (exploded ? fl.index * EXPLODE_GAP : 0) };
    }
  }
  return null;
}

// ───────────────────────── shared assets ─────────────────────────
export interface Assets {
  box: THREE.BoxGeometry;
  /** room walls: a soft shade under the slab above and at the foot (cheap ambient occlusion) */
  shaded: THREE.BoxGeometry;
  /** cylinder lying along x */
  lying: THREE.CylinderGeometry;
  ball: THREE.SphereGeometry;
  glow: THREE.Texture;
  edges: THREE.EdgesGeometry;
  cyl: THREE.CylinderGeometry;
  leaf: THREE.IcosahedronGeometry;
  plane: THREE.PlaneGeometry;
  disk: THREE.CircleGeometry;
  pinHead: THREE.SphereGeometry;
  pinTip: THREE.ConeGeometry;
  m: Record<
    | "slab"
    | "stair"
    | "rail"
    | "roof"
    | "roofEdge"
    | "glass"
    | "lit"
    | "door"
    | "ac"
    | "tank"
    | "pot"
    | "plant"
    | "yard"
    | "brick"
    | "path"
    | "lot"
    | "ground"
    | "room"
    | "ghost"
    | "halo"
    | "pin"
    | "frame"
    | "parapet"
    | "steel"
    | "wood"
    | "fabric"
    | "white"
    | "broken"
    | "care"
    | "carton"
    | "body"
    | "head"
    | "trunk"
    | "leaves"
    | "pool",
    THREE.Material
  >;
  hoverLine: THREE.LineBasicMaterial;
  selectedLine: THREE.LineBasicMaterial;
}

function shadedBox() {
  const g = new THREE.BoxGeometry(1, 1, 1, 1, 6, 1);
  const { position, normal } = g.attributes;
  const c = new Float32Array(position!.count * 3);
  for (let i = 0; i < position!.count; i++) {
    const y = position!.getY(i);
    const side = Math.abs(normal!.getY(i)) < 0.5;
    c.fill(!side ? 1 : y > 0.4 ? 0.72 : y < -0.4 ? 0.82 : 1, i * 3, i * 3 + 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

/** Soft round spot (white → transparent) for the light pools under street lamps at night. */
function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "white");
  grad.addColorStop(1, "transparent");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function createAssets(mood: Mood): Assets {
  const p = SCENE[mood];
  const std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0, ...o });
  const glow = glowTexture();
  return {
    box: new THREE.BoxGeometry(1, 1, 1),
    shaded: shadedBox(),
    lying: new THREE.CylinderGeometry(0.5, 0.5, 1, 20).rotateZ(Math.PI / 2),
    ball: new THREE.SphereGeometry(0.5, 14, 10),
    glow,
    edges: new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
    leaf: new THREE.IcosahedronGeometry(0.5, 1),
    plane: new THREE.PlaneGeometry(1, 1),
    disk: new THREE.CircleGeometry(1, 64),
    pinHead: new THREE.SphereGeometry(0.32, 20, 14),
    pinTip: new THREE.ConeGeometry(0.22, 0.55, 18),
    m: {
      slab: std(p.slab),
      stair: std(p.stair),
      rail: std(p.railing, { roughness: 0.5, metalness: 0.25 }),
      roof: std(p.roof, { roughness: 0.7 }),
      roofEdge: std(p.roofEdge, { roughness: 0.7 }),
      glass: std(p.glass, { roughness: 0.25, metalness: 0.1 }),
      lit: new THREE.MeshStandardMaterial({ color: p.glassLit, emissive: p.glassLit, emissiveIntensity: mood === "dark" ? 1.5 : 0.1, roughness: 0.4 }),
      door: std(p.door, { roughness: 0.6 }),
      ac: std(p.acUnit, { roughness: 0.5 }),
      tank: std(p.tank, { roughness: 0.4, metalness: 0.3 }),
      pot: std(p.plantPot),
      plant: std(p.plant, { flatShading: true }),
      yard: std(p.yard),
      brick: std(p.brick),
      path: std(p.path),
      lot: std(p.lot),
      ground: std(p.ground, { roughness: 1 }),
      room: new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0, vertexColors: true }),
      ghost: new THREE.MeshStandardMaterial({ color: p.dimmed, transparent: true, opacity: mood === "dark" ? 0.28 : 0.32, depthWrite: false, roughness: 1 }),
      halo: new THREE.MeshBasicMaterial({ color: p.hover, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.BackSide, toneMapped: false }),
      pin: new THREE.MeshStandardMaterial({ color: p.hover, emissive: p.hover, emissiveIntensity: 0.35, roughness: 0.4 }),
      frame: std(p.frame, { roughness: 0.6 }),
      parapet: std(p.parapet),
      steel: std(p.steel, { roughness: 0.28, metalness: 0.75 }),
      wood: std(`#${new THREE.Color(p.wood).lerp(new THREE.Color(p.woodShade), 0.42).getHexString()}`, { roughness: 0.75 }),
      fabric: std(p.fabric, { roughness: 1 }),
      white: std(p.frame),
      broken: std(p.broken, { emissive: p.broken, emissiveIntensity: 0.35 }),
      care: std(p.care, { emissive: p.care, emissiveIntensity: 0.25 }),
      carton: std(p.carton),
      body: std(p.body),
      head: std(p.head),
      trunk: std(p.trunk),
      leaves: std(p.leaves, { flatShading: true }),
      pool: new THREE.MeshBasicMaterial({ color: p.lamp, map: glow, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    },
    hoverLine: new THREE.LineBasicMaterial({ color: p.hover, toneMapped: false }),
    selectedLine: new THREE.LineBasicMaterial({ color: p.selected, toneMapped: false }),
  };
}

function disposeAssets(a: Assets) {
  a.glow.dispose();
  for (const g of [a.shaded, a.lying, a.ball, a.box, a.edges, a.cyl, a.leaf, a.plane, a.disk, a.pinHead, a.pinTip]) g.dispose();
  for (const m of Object.values(a.m)) m.dispose();
  a.hoverLine.dispose();
  a.selectedLine.dispose();
}

const AssetsContext = React.createContext<Assets | null>(null);
const useAssets = () => React.use(AssetsContext)!;

// ───────────────────────── floor animator ─────────────────────────
/** Current per-floor offset + visibility of one building, pushed to every registered part. */
type Apply = (offsets: Float32Array, visible: Uint8Array) => void;
interface Animator {
  register: (fn: Apply) => () => void;
  current: () => { offsets: Float32Array; visible: Uint8Array };
}
const AnimatorContext = React.createContext<Animator | null>(null);

function useFloorAnimator(floors: number, slice: number | null, exploded: boolean, roofLifted: boolean, reduced: boolean): Animator {
  const invalidate = useThree((s) => s.invalidate);
  const state = React.useRef({ offsets: new Float32Array(floors + 1), visible: new Uint8Array(floors + 1).fill(1) });
  const subs = React.useRef(new Set<Apply>());
  const goal = React.useMemo(() => {
    const g = new Float32Array(floors + 1);
    for (let i = 0; i < floors; i++) g[i] = exploded ? i * EXPLODE_GAP : 0;
    g[floors] = (floors ? g[floors - 1]! : 0) + (roofLifted ? ROOF_LIFT : 0);
    return g;
  }, [floors, exploded, roofLifted]);
  const visible = React.useMemo(() => {
    const v = new Uint8Array(floors + 1);
    for (let i = 0; i <= floors; i++) v[i] = slice === null ? 1 : i <= slice && i < floors ? 1 : 0;
    return v;
  }, [floors, slice]);

  const push = React.useCallback(() => {
    for (const fn of subs.current) fn(state.current.offsets, state.current.visible);
  }, []);

  React.useEffect(() => {
    state.current.visible = visible;
    push();
    invalidate();
  }, [visible, push, invalidate]);
  React.useEffect(() => invalidate(), [goal, invalidate]);

  useFrame((_, dt) => {
    const o = state.current.offsets;
    let moving = false;
    const k = reduced ? 1 : 1 - Math.exp(-dt * DAMP * 1.4);
    for (let i = 0; i < o.length; i++) {
      const d = goal[i]! - o[i]!;
      if (Math.abs(d) > 0.002) {
        o[i] = o[i]! + d * k;
        moving = true;
      } else if (d !== 0) {
        o[i] = goal[i]!;
        moving = true;
      }
    }
    if (moving) {
      push();
      invalidate();
    }
  });

  return React.useMemo(
    () => ({
      register: (fn: Apply) => {
        subs.current.add(fn);
        fn(state.current.offsets, state.current.visible);
        return () => void subs.current.delete(fn);
      },
      current: () => state.current,
    }),
    [],
  );
}

// ───────────────────────── instanced parts ─────────────────────────
const tmp = new THREE.Object3D();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function writeMatrices(mesh: THREE.InstancedMesh, items: readonly Piece[], offsets: Float32Array, visible: Uint8Array, lift?: (i: number) => number) {
  for (let i = 0; i < items.length; i++) {
    const b = items[i]!;
    if (!visible[b.f]) {
      mesh.setMatrixAt(i, ZERO);
      continue;
    }
    tmp.position.set(b.x, b.y + (offsets[b.f] ?? 0) + (lift ? lift(i) : 0), b.z);
    tmp.scale.set(b.w, b.h, b.d);
    tmp.updateMatrix();
    mesh.setMatrixAt(i, tmp.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.computeBoundingBox();
}

function Parts({ items, material, geometry, shadows = true }: { items: readonly Piece[]; material: THREE.Material; geometry?: THREE.BufferGeometry; shadows?: boolean }) {
  const a = useAssets();
  const anim = React.use(AnimatorContext)!;
  const ref = React.useRef<THREE.InstancedMesh>(null);
  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    return anim.register((o, v) => writeMatrices(mesh, items, o, v));
  }, [anim, items]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={ref} args={[geometry ?? a.box, material, items.length]} castShadow={shadows} receiveShadow={shadows} />;
}

// ───────────────────────── rooms (coloured, interactive) ─────────────────────────
interface RoomsProps {
  /** whole rooms, or the walls of opened ones */
  items: Array<Piece & { roomId: string; open?: boolean }>;
  colors: Float32Array;
  ghost: boolean;
  hoveredId: string | null;
  selectedId: string | null;
  onHover: (id: string | null) => void;
  onPointer: (x: number, y: number) => void;
  onClick: (id: string) => void;
}

function Rooms({ items, colors, ghost, hoveredId, selectedId, onHover, onPointer, onClick }: RoomsProps) {
  const a = useAssets();
  const anim = React.use(AnimatorContext)!;
  const ref = React.useRef<THREE.InstancedMesh>(null);
  const hovered = React.useRef(-1);
  const chosen = React.useRef(-1);
  const invalidate = useThree((s) => s.invalidate);
  const hoveredIndex = React.useMemo(() => (hoveredId ? items.findIndex((r) => r.roomId === hoveredId) : -1), [hoveredId, items]);
  const selectedIndex = React.useMemo(() => (selectedId ? items.findIndex((r) => r.roomId === selectedId) : -1), [selectedId, items]);
  React.useLayoutEffect(() => {
    hovered.current = hoveredIndex;
    chosen.current = selectedIndex;
  }, [hoveredIndex, selectedIndex]);
  const liftOf = React.useCallback((i: number) => (!items[i]?.open && (i === hovered.current || i === chosen.current) ? HOVER_LIFT : 0), [items]);

  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    return anim.register((o, v) => writeMatrices(mesh, items, o, v, liftOf));
  }, [anim, items, liftOf]);

  React.useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const { offsets, visible } = anim.current();
    writeMatrices(mesh, items, offsets, visible, liftOf);
    if (!ghost) {
      const c = new THREE.Color();
      const white = new THREE.Color(1, 1, 1);
      for (let i = 0; i < items.length; i++) {
        c.setRGB(colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!);
        if (i === hovered.current || i === chosen.current) c.lerp(white, 0.22);
        mesh.setColorAt(i, c);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    invalidate();
  }, [anim, items, colors, ghost, hoveredIndex, selectedIndex, liftOf, invalidate]);

  if (!items.length) return null;
  const idAt = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? null : (items[e.instanceId]?.roomId ?? null));
  return (
    <instancedMesh
      key={`${items.length}-${ghost}`}
      ref={ref}
      args={[ghost ? a.box : a.shaded, ghost ? a.m.ghost : a.m.room, items.length]}
      castShadow={!ghost}
      receiveShadow={!ghost}
      onPointerMove={(e) => {
        e.stopPropagation();
        const id = idAt(e);
        if (id !== hoveredId) onHover(id);
        onPointer(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        const id = idAt(e);
        if (id) onClick(id);
      }}
    />
  );
}

/** Glow halo + edges on the hovered and the selected room; the selected one also gets a pin in front of it. */
function Highlight({ room, line, halo, pin }: { room: RoomPiece; line: THREE.LineBasicMaterial; halo: boolean; pin?: boolean }) {
  const a = useAssets();
  const anim = React.use(AnimatorContext)!;
  const ref = React.useRef<THREE.Group>(null);
  React.useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    return anim.register((o, v) => {
      g.visible = Boolean(v[room.f]);
      g.position.set(room.x, room.y + (o[room.f] ?? 0) + (room.open ? 0 : HOVER_LIFT), room.z);
    });
  }, [anim, room]);
  return (
    <group ref={ref}>
      <lineSegments geometry={a.edges} material={line} scale={[room.w + 0.06, room.h + 0.06, room.d + 0.06]} />
      {halo ? <mesh geometry={a.box} material={a.m.halo} scale={[room.w + 0.32, room.h + 0.32, room.d + 0.32]} /> : null}
      {pin ? (
        // floats just outside the walkway in front of the room (never over the floor above)
        <group position={[room.facing[0] * ((room.facing[0] ? room.w : room.d) / 2 + DIM.corridor + 0.8), room.h * 0.18, room.facing[1] * ((room.facing[0] ? room.w : room.d) / 2 + DIM.corridor + 0.8)]}>
          <mesh geometry={a.pinHead} material={a.m.pin} position={[0, 0.42, 0]} />
          <mesh geometry={a.pinTip} material={a.m.pin} rotation={[Math.PI, 0, 0]} />
        </group>
      ) : null}
    </group>
  );
}

// ───────────────────────── text plates ─────────────────────────
/** Dispose a texture / material when it is replaced or the component unmounts. */
function useDispose(o: { dispose: () => void }) {
  React.useEffect(() => () => o.dispose(), [o]);
}

interface Accent {
  color: string;
  glyph: Glyph;
}

function RoomPlate({ plate, accent, glyph, palette, open, flat }: { plate: Plate; accent: string; glyph: Glyph; palette: ScenePalette; open: boolean; flat: boolean }) {
  const a = useAssets();
  const t = React.useMemo(() => labelTexture(roomLabel(plate.code), { bg: palette.labelBg, fg: palette.labelText, accent, glyph, onAccent: palette.onAccent }), [plate.code, accent, glyph, palette.labelBg, palette.labelText, palette.onAccent]);
  const mat = React.useMemo(() => new THREE.MeshBasicMaterial({ map: t.texture, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }), [t]);
  useDispose(t.texture);
  useDispose(mat);
  const h = plate.width / t.aspect;
  const th = plate.topWidth / t.aspect;
  return (
    <>
      {flat ? null : <mesh geometry={a.plane} material={mat} position={plate.front.p} rotation={[0, plate.front.ry, 0]} scale={[plate.width, h, 1]} />}
      {open ? null : <mesh geometry={a.plane} material={mat} position={plate.back.p} rotation={[0, plate.back.ry, 0]} scale={[plate.width, h, 1]} />}
      {flat ? <mesh geometry={a.plane} material={mat} position={plate.floorLabel} rotation={[-Math.PI / 2, 0, 0]} scale={[plate.topWidth, th, 1]} /> : null}
    </>
  );
}

/** Room plates grouped per floor so each floor group follows its explode offset; hidden by distance (LOD). */
function Plates({ plates, floors, accents, palette, isOpen, topFloor, lodDistance, centre }: { plates: Plate[]; floors: number; accents: Map<string, Accent>; palette: ScenePalette; isOpen: (f: number) => boolean; topFloor: number | null; lodDistance: number; centre: THREE.Vector3 }) {
  const anim = React.use(AnimatorContext)!;
  const root = React.useRef<THREE.Group>(null);
  const groups = React.useRef<Array<THREE.Group | null>>([]);
  React.useLayoutEffect(
    () =>
      anim.register((o, v) => {
        groups.current.forEach((g, i) => {
          if (!g) return;
          g.position.y = o[i] ?? 0;
          // looking down at one floor: its labels lie on the floor, the ones below would only clutter
          g.visible = Boolean(v[i]) && (topFloor === null || topFloor === i);
        });
      }),
    [anim, floors, topFloor],
  );
  useFrame(({ camera }) => {
    if (root.current) root.current.visible = camera.position.distanceTo(centre) < lodDistance;
  });
  const byFloor = React.useMemo(() => {
    const out: Plate[][] = Array.from({ length: floors }, () => []);
    for (const p of plates) out[p.f]?.push(p);
    return out;
  }, [plates, floors]);
  return (
    <group ref={root}>
      {byFloor.map((list, i) => (
        <group key={i} ref={(g) => void (groups.current[i] = g)}>
          {list.map((p) => (
            <RoomPlate key={p.roomId} plate={p} accent={accents.get(p.roomId)?.color ?? palette.labelBg} glyph={accents.get(p.roomId)?.glyph ?? "none"} palette={palette} open={isOpen(i)} flat={topFloor === i} />
          ))}
        </group>
      ))}
    </group>
  );
}

function SignPlane({ title, detail, position, width, palette, onClick }: { title: string; detail?: string; position: [number, number, number]; width: number; palette: ScenePalette; onClick?: () => void }) {
  const a = useAssets();
  const t = React.useMemo(() => signTexture({ title, detail }, { bg: palette.signBg, fg: palette.signText }), [title, detail, palette.signBg, palette.signText]);
  const mat = React.useMemo(() => new THREE.MeshBasicMaterial({ map: t.texture, transparent: true, toneMapped: false, side: THREE.DoubleSide }), [t]);
  useDispose(t.texture);
  useDispose(mat);
  const h = width / t.aspect;
  return (
    <mesh
      geometry={a.plane}
      material={mat}
      position={[position[0], position[1] + h / 2, position[2]]}
      scale={[width, h, 1]}
      onClick={
        onClick
          ? (e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
    />
  );
}

/** Campus overview: floating sign per tòa — name, occupancy, overdue / maintenance counts. Click = focus. */
function OverviewSign({ b, s, palette, onClick, onHover }: { b: BuildingLayout; s: BuildingStats; palette: ScenePalette; onClick: () => void; onHover: (on: boolean) => void }) {
  const pct = s.total ? Math.round((s.occupied / s.total) * 100) : 0;
  const detail = `Lấp đầy ${pct}% · ${s.occupied}/${s.total} phòng`;
  const detail2 = `Quá hạn ${s.overdue} · Bảo trì ${s.maintenance}`;
  const t = React.useMemo(() => signTexture({ title: b.name, detail, detail2 }, { bg: palette.signBg, fg: palette.signText, width: 720 }), [b.name, detail, detail2, palette.signBg, palette.signText]);
  const mat = React.useMemo(() => new THREE.SpriteMaterial({ map: t.texture, transparent: true, toneMapped: false, depthTest: false }), [t]);
  useDispose(t.texture);
  useDispose(mat);
  const w = Math.max(11, Math.min(18, b.size.w * 0.8));
  return (
    <sprite
      material={mat}
      position={[b.origin[0], b.size.h + 2.6 + w / t.aspect / 2 + 1.6, b.origin[1]]}
      scale={[w, w / t.aspect, 1]}
      renderOrder={10}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(true);
      }}
      onPointerOut={() => onHover(false)}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        onClick();
      }}
    />
  );
}

// ───────────────────────── roofs, yard ─────────────────────────
function GableRoof({ b }: { b: BuildingLayout }) {
  const a = useAssets();
  const anim = React.use(AnimatorContext)!;
  const ref = React.useRef<THREE.Group>(null);
  const n = b.floors.length;
  const geo = React.useMemo(() => {
    const half = b.size.d / 2 + 0.55;
    const rise = Math.min(2.2, half * 0.7);
    const shape = new THREE.Shape();
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(0, rise);
    shape.closePath();
    const len = b.size.w + 0.7;
    const g = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-len / 2, 0, 0);
    return { g, rise, len, half };
  }, [b.size.d, b.size.w]);
  useDispose(geo.g);
  React.useLayoutEffect(
    () =>
      anim.register((o, v) => {
        const g = ref.current;
        if (!g) return;
        g.visible = Boolean(v[n]);
        g.position.set(b.origin[0], n * DIM.floorH + (o[n] ?? 0), b.origin[1]);
      }),
    [anim, n, b.origin],
  );
  return (
    <group ref={ref}>
      <mesh geometry={a.box} material={a.m.parapet} position={[0, 0.09, 0]} scale={[geo.len + 0.1, 0.18, geo.half * 2 + 0.1]} castShadow receiveShadow />
      <mesh geometry={geo.g} material={a.m.roofEdge} position={[0, 0.18, 0]} castShadow receiveShadow />
      <mesh geometry={a.box} material={a.m.roofEdge} position={[0, 0.18 + geo.rise, 0]} scale={[geo.len + 0.12, 0.16, 0.3]} castShadow />
    </group>
  );
}

function Yard({ b, palette }: { b: BuildingLayout; palette: ScenePalette }) {
  const a = useAssets();
  const y = b.yard!;
  const fence = React.useMemo(() => {
    const out: Piece[] = [];
    const g = y.ground;
    const front = g.z + g.d / 2 - 0.15;
    const left = g.x - g.w / 2 + 0.1;
    const right = g.x + g.w / 2 - 0.1;
    const gl = y.gate.x - y.gate.w / 2 - 0.15;
    const gr = y.gate.x + y.gate.w / 2 + 0.15;
    if (gl - left > 0.4) railEdge(out, left, front, gl, front, 0, 0, 0.85);
    if (right - gr > 0.4) railEdge(out, gr, front, right, front, 0, 0, 0.85);
    const back = b.origin[1] + b.size.d / 2 + 0.2;
    railEdge(out, left, back, left, front, 0, 0, 0.85);
    railEdge(out, right, back, right, front, 0, 0, 0.85);
    return out;
  }, [y, b.origin, b.size.d]);
  const pots = React.useMemo<Piece[]>(() => y.plants.map(([x, z]) => ({ x, y: 0.3, z, w: 0.7, h: 0.6, d: 0.7, f: 0 })), [y.plants]);
  const leaves = React.useMemo<Piece[]>(() => y.plants.map(([x, z]) => ({ x, y: 1.15, z, w: 1.3, h: 1.25, d: 1.3, f: 0 })), [y.plants]);
  const postX = y.gate.w / 2;
  return (
    <group>
      <mesh geometry={a.box} material={a.m.yard} position={[y.ground.x, y.ground.y, y.ground.z]} scale={[y.ground.w, y.ground.h, y.ground.d]} receiveShadow />
      <mesh geometry={a.box} material={a.m.brick} position={[y.path.x, y.path.y + 0.02, y.path.z]} scale={[y.path.w, y.path.h, y.path.d]} receiveShadow />
      {/* gate shaped like the Homi "H": two posts + a crossbar, the name plate on top */}
      <group position={[y.gate.x, 0, y.gate.z]}>
        <mesh geometry={a.box} material={a.m.roofEdge} position={[-postX, 1.1, 0]} scale={[0.3, 2.2, 0.3]} castShadow />
        <mesh geometry={a.box} material={a.m.roofEdge} position={[postX, 1.1, 0]} scale={[0.3, 2.2, 0.3]} castShadow />
        <mesh geometry={a.box} material={a.m.roofEdge} position={[0, 2.05, 0]} scale={[y.gate.w + 0.4, 0.22, 0.32]} castShadow />
      </group>
      <SignPlane title={b.name} position={[y.gate.x, 2.2, y.gate.z + 0.18]} width={Math.max(2.6, y.gate.w + 0.6)} palette={palette} />
      <Parts items={fence} material={a.m.rail} />
      <Parts items={pots} material={a.m.pot} geometry={a.cyl} />
      <Parts items={leaves} material={a.m.plant} geometry={a.leaf} />
    </group>
  );
}

// ───────────────────────── one building ─────────────────────────
interface BuildingProps extends Pick<Building3DSceneProps, "rooms" | "mood" | "lens" | "matchIds" | "hoveredId" | "selectedId" | "onHover" | "onPointer" | "reducedMotion"> {
  b: BuildingLayout;
  small: boolean;
  ghost: boolean;
  labels: boolean;
  /** campus view: a floating sign already names the tòa */
  overview: boolean;
  lodDistance: number;
  slice: number | null;
  exploded: boolean;
  roofLifted: boolean;
  onRoomClick: (roomId: string, buildingId: string) => void;
}

function lensColor(room: Room3D | undefined, mood: Mood, lens: Lens) {
  if (!room) return SCENE[mood].wall;
  if (lens === "payment") return PAYMENT_COLOR[mood][room.payment];
  if (lens === "utility") return UTILITY_COLOR[mood][room.utility.state];
  return KIND_COLOR[mood][room.kind];
}

function lensGlyph(room: Room3D | undefined, lens: Lens): Glyph {
  if (!room) return "none";
  if (lens === "payment") return PAYMENT_GLYPH[room.payment];
  if (lens === "utility") return UTILITY_GLYPH[room.utility.state];
  return KIND_GLYPH[room.kind];
}

const Building = React.memo(function Building(p: BuildingProps) {
  const { b, small, ghost, mood } = p;
  const a = useAssets();
  const palette = SCENE[mood];
  const pieces = React.useMemo(() => piecesOf(b, small), [b, small]);
  const anim = useFloorAnimator(pieces.floors, p.slice, p.exploded, p.roofLifted, p.reducedMotion);

  // Which floors are open from above: the chosen one, the top one under a lifted roof, or all of them when pulled apart
  const topFloor = p.slice !== null ? p.slice : p.roofLifted ? pieces.floors - 1 : null;
  const { exploded } = p;
  const isOpen = React.useCallback((f: number) => !ghost && (topFloor !== null ? f === topFloor : exploded), [ghost, topFloor, exploded]);
  const rooms = React.useMemo<RoomPiece[]>(() => pieces.rooms.map((r) => (isOpen(r.f) ? { ...r, open: true, y: r.y - r.h / 2 + 0.05, h: 0.1 } : r)), [pieces.rooms, isOpen]);
  const inside = React.useMemo(() => {
    const out = emptyInterior();
    for (const r of pieces.rooms) {
      if (!isOpen(r.f)) continue;
      const data = p.rooms.get(r.roomId);
      furnishRoom(out, r, { kind: data?.kind ?? "vacant", occupants: data?.occupantCount ?? 0, assets: data?.assets });
    }
    return out;
  }, [pieces.rooms, p.rooms, isOpen]);
  const closed = React.useCallback((items: Piece[]) => items.filter((x) => !isOpen(x.f)), [isOpen]);
  const [frames, doors, acs] = React.useMemo(() => [closed(pieces.frames), closed(pieces.doors), closed(pieces.acs)], [closed, pieces]);

  const colors = React.useMemo(() => {
    const arr = new Float32Array(pieces.rooms.length * 3);
    const c = new THREE.Color();
    const dim = new THREE.Color(palette.dimmed);
    pieces.rooms.forEach((r, i) => {
      c.set(lensColor(p.rooms.get(r.roomId), mood, p.lens));
      if (p.matchIds && !p.matchIds.has(r.roomId)) c.lerp(dim, 0.78);
      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    });
    return arr;
  }, [pieces.rooms, p.rooms, mood, p.lens, p.matchIds, palette.dimmed]);

  const wallColors = React.useMemo(() => {
    const index = new Map(pieces.rooms.map((r, i) => [r.roomId, i]));
    const arr = new Float32Array(inside.walls.length * 3);
    inside.walls.forEach((w, i) => arr.set(colors.subarray(index.get(w.roomId)! * 3, index.get(w.roomId)! * 3 + 3), i * 3));
    return arr;
  }, [inside.walls, pieces.rooms, colors]);

  const accents = React.useMemo(() => new Map<string, Accent>(pieces.rooms.map((r) => [r.roomId, { color: lensColor(p.rooms.get(r.roomId), mood, p.lens), glyph: lensGlyph(p.rooms.get(r.roomId), p.lens) }])), [pieces.rooms, p.rooms, mood, p.lens]);

  // windows of occupied rooms glow (amber at night); the rest are plain glass
  const [glass, lit] = React.useMemo(() => {
    const g: Piece[] = [];
    const l: Piece[] = [];
    for (const w of closed(pieces.windows) as typeof pieces.windows) {
      const k = p.rooms.get(w.roomId)?.kind;
      (k === "rented" || k === "debt" ? l : g).push(w);
    }
    return [g, l];
  }, [closed, pieces, p.rooms]);

  // an opened room is outlined at wall height, a closed one at full height
  const outline = (id: string | null) => {
    const r = id ? rooms.find((x) => x.roomId === id) : undefined;
    return r?.open ? { ...r, y: r.y - 0.05 + OPEN_WALL / 2, h: OPEN_WALL } : r;
  };
  const hovered = outline(p.hoveredId);
  const selected = outline(p.selectedId);
  const centre = React.useMemo(() => new THREE.Vector3(b.origin[0], b.size.h / 2, b.origin[1]), [b]);
  const onClick = (id: string) => p.onRoomClick(id, b.id);

  return (
    <AnimatorContext value={anim}>
      <group>
        <Parts items={pieces.slabs} material={ghost ? a.m.ghost : a.m.slab} shadows={!ghost} />
        <Parts items={pieces.stairs} material={ghost ? a.m.ghost : a.m.stair} shadows={!ghost} />
        <Rooms items={rooms} colors={colors} ghost={ghost} hoveredId={ghost ? null : (p.hoveredId ?? null)} selectedId={ghost ? null : (p.selectedId ?? null)} onHover={p.onHover} onPointer={p.onPointer} onClick={onClick} />
        {inside.walls.length ? <Rooms items={inside.walls} colors={wallColors} ghost={false} hoveredId={null} selectedId={null} onHover={p.onHover} onPointer={p.onPointer} onClick={onClick} /> : null}
        {pieces.roof.length ? <Parts items={pieces.roof} material={ghost ? a.m.ghost : a.m.roof} shadows={!ghost} /> : null}
        {!ghost ? (
          <>
            <Parts items={pieces.rails} material={a.m.rail} shadows={false} />
            {p.labels && topFloor === null ? <Parts items={pieces.posts} material={a.m.rail} shadows={false} /> : null}
            <Parts items={glass} material={a.m.glass} shadows={false} />
            <Parts items={lit} material={a.m.lit} shadows={false} />
            <Parts items={doors} material={a.m.door} shadows={false} />
            <Parts items={acs} material={a.m.ac} shadows={false} />
            <Parts items={pieces.pots} material={a.m.pot} geometry={a.cyl} />
            <Parts items={pieces.leaves} material={a.m.plant} geometry={a.leaf} />
            <Parts items={pieces.tanks} material={a.m.steel} geometry={a.lying} />
            <Parts items={pieces.legs} material={a.m.rail} shadows={false} />
            <Parts items={pieces.parapets} material={a.m.parapet} />
            <Parts items={pieces.caps} material={a.m.roofEdge} />
            <Parts items={frames} material={a.m.frame} shadows={false} />
            <Parts items={inside.wood} material={a.m.wood} />
            <Parts items={inside.fabric} material={a.m.fabric} />
            <Parts items={inside.white} material={a.m.white} />
            <Parts items={inside.steel} material={a.m.tank} />
            <Parts items={inside.glow} material={a.m.lit} shadows={false} />
            <Parts items={inside.broken} material={a.m.broken} shadows={false} />
            <Parts items={inside.care} material={a.m.care} geometry={a.ball} shadows={false} />
            <Parts items={inside.carton} material={a.m.carton} />
            <Parts items={inside.metal} material={a.m.rail} />
            <Parts items={inside.body} material={a.m.body} geometry={a.cyl} />
            <Parts items={inside.head} material={a.m.head} geometry={a.ball} />
            {b.roof === "gable" ? <GableRoof b={b} /> : null}
            {b.yard ? <Yard b={b} palette={palette} /> : null}
            {pieces.sign && !p.overview ? <RoofSign b={b} sign={pieces.sign} palette={palette} floors={pieces.floors} /> : null}
            {p.labels ? (
              <Plates plates={pieces.plates} floors={pieces.floors} accents={accents} palette={palette} isOpen={isOpen} topFloor={topFloor} lodDistance={p.lodDistance} centre={centre} />
            ) : null}
            {hovered && hovered !== selected ? <Highlight room={hovered} line={a.hoverLine} halo /> : null}
            {selected ? <Highlight room={selected} line={a.selectedLine} halo pin /> : null}
          </>
        ) : null}
      </group>
    </AnimatorContext>
  );
});

function RoofSign({ b, sign, palette, floors }: { b: BuildingLayout; sign: NonNullable<Pieces["sign"]>; palette: ScenePalette; floors: number }) {
  const anim = React.use(AnimatorContext)!;
  const ref = React.useRef<THREE.Group>(null);
  React.useLayoutEffect(
    () =>
      anim.register((o, v) => {
        const g = ref.current;
        if (!g) return;
        g.visible = Boolean(v[floors]);
        g.position.y = o[floors] ?? 0;
      }),
    [anim, floors],
  );
  return (
    <group ref={ref}>
      <SignPlane title={b.name} detail={b.propertyName} position={sign.p} width={sign.w} palette={palette} />
    </group>
  );
}

// ───────────────────────── camera ─────────────────────────
type Controls = React.ComponentRef<typeof OrbitControls>;

function CameraRig({ layout, command, focusId, exploded, reducedMotion, sheet, controls, moved }: { layout: SceneLayout; command: CameraCommand; focusId: string | null; exploded: boolean; reducedMotion: boolean; sheet: number; controls: React.RefObject<Controls | null>; moved: React.RefObject<boolean> }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const goal = React.useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const lastNonce = React.useRef(-1);

  React.useEffect(() => {
    const ctl = controls.current;
    if (!ctl) return;
    const sizeOnly = lastNonce.current === command.nonce;
    if (sizeOnly && moved.current) return; // the user has taken over the camera; a resize must not yank it back
    const aspect = size.width / Math.max(1, size.height);
    const focus = focusId ? layout.buildings.find((x) => x.id === focusId) : undefined;
    const frame = focus ? focusFrame(focus) : { target: layout.camera.target, radius: layout.camera.radius };
    let target = new THREE.Vector3(...frame.target);
    let dir = new THREE.Vector3(...ISO_DIRECTION);
    let radius = frame.radius;
    let floors = focus ? focus.floors.length : Math.max(...layout.buildings.map((x) => x.floors.length));
    if (command.kind === "front") dir = new THREE.Vector3(0, 0.2, 1).normalize();
    if (command.kind === "building" && command.id) {
      const bb = layout.buildings.find((x) => x.id === command.id);
      if (bb) {
        const f = focusFrame(bb);
        target = new THREE.Vector3(...f.target);
        radius = f.radius;
        floors = bb.floors.length;
      }
    }
    if (exploded && command.kind !== "room") {
      // the exploded stack is taller: frame the extra gaps too
      const extra = Math.max(0, floors - 1) * EXPLODE_GAP;
      target.y += extra / 2;
      radius += extra * 0.7;
    }
    if (command.kind === "floor" && command.id !== undefined) {
      const i = Number(command.id);
      target.y = i * DIM.floorH * 1 + (exploded ? i * EXPLODE_GAP : 0) + DIM.floorH / 2;
      dir = new THREE.Vector3(ISO_DIRECTION[0], 1.25, ISO_DIRECTION[2]).normalize();
      radius *= radius > 14 ? 0.95 : 0.8; // long L / U floors reach the edges of the picture
    }
    if (command.kind === "room" && command.id) {
      const hit = roomAnchor(layout, command.id, exploded);
      if (hit) {
        const [fx, fz] = hit.r.facing;
        // look at the wall the default camera can see (the corridor side, or the outer wall of a back row)
        // (a double-loaded block faces an inner corridor: always look from outside)
        const s = hit.b.shape === "double" ? -1 : fx * ISO_DIRECTION[0] + fz * ISO_DIRECTION[2] >= 0 ? 1 : -1;
        const hd = (fx !== 0 ? hit.r.w : hit.r.d) / 2;
        target = new THREE.Vector3(hit.r.x + s * fx * hd * 0.5, hit.y, hit.r.z + s * fz * hd * 0.5);
        dir = new THREE.Vector3(s * fx * 0.9 + ISO_DIRECTION[0] * 0.4, 0.5, s * fz * 0.9 + ISO_DIRECTION[2] * 0.4).normalize();
        radius = aspect < 1 ? 5.5 : 7.5;
      }
    }
    // a bounding sphere is a loose fit for a low, wide khu: come closer without cropping
    const wide = layout.scale === "large" && !focus && command.kind !== "building";
    const dist = fitDistance(radius, FOV, aspect) * (command.kind === "room" ? 1 : wide ? 0.78 : 0.9);
    if (command.kind !== "room") target.y += dist * Math.tan((FOV * Math.PI) / 360) * (wide ? 0.06 : 0.16); // the toolbar covers the top edge
    const pos = target.clone().addScaledVector(dir, dist);
    pos.y = Math.max(pos.y, 1.2);
    if (command.kind === "room" && sheet > 0) {
      // a bottom sheet covers the lower part (phones): pan so the room sits in the middle of what stays visible
      const fwd = target.clone().sub(pos).normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, fwd);
      const shift = dist * Math.tan((FOV * Math.PI) / 360) * sheet;
      target.addScaledVector(up, -shift);
      pos.addScaledVector(up, -shift);
    }
    const first = lastNonce.current === -1;
    lastNonce.current = command.nonce;
    if (sizeOnly || first || reducedMotion) {
      goal.current = null;
      camera.position.copy(pos);
      ctl.target.copy(target);
      ctl.update();
    } else {
      goal.current = { pos, target };
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command.nonce, size.width, size.height]);

  useFrame((_, dt) => {
    const g = goal.current;
    const ctl = controls.current;
    if (!g || !ctl) return;
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * DAMP);
    camera.position.lerp(g.pos, k);
    ctl.target.lerp(g.target, k);
    ctl.update();
    if (camera.position.distanceToSquared(g.pos) < 1e-4 && ctl.target.distanceToSquared(g.target) < 1e-4) goal.current = null;
    invalidate();
  });

  React.useEffect(() => {
    const ctl = controls.current;
    if (!ctl) return;
    const stop = () => {
      goal.current = null;
      moved.current = true;
    };
    ctl.addEventListener("start", stop);
    return () => ctl.removeEventListener("start", stop);
  }, [controls, moved]);
  return null;
}

/** Shift the projection so the scene centres in the part of the canvas left of the drawer / list (wide screens). */
function ViewInset({ right }: { right: number }) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  React.useLayoutEffect(() => {
    const camera = get().camera as THREE.PerspectiveCamera;
    const { width: W, height: H } = size;
    const r = Math.min(right, W * 0.5);
    // the virtual canvas is wider than the real one; its aspect keeps pixels square
    camera.aspect = (W + r) / H;
    if (r > 0) camera.setViewOffset(W + r, H, r, 0, W, H);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    invalidate();
  }, [get, size, right, invalidate]);
  React.useEffect(
    () => () => {
      const camera = get().camera as THREE.PerspectiveCamera;
      camera.clearViewOffset();
      camera.aspect = size.width / Math.max(1, size.height);
      camera.updateProjectionMatrix();
    },
    [get, size],
  );
  return null;
}

function KeepRendering({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  React.useEffect(() => {
    if (active) invalidate();
  }, [active, invalidate]);
  useFrame(() => {
    if (active) invalidate();
  });
  return null;
}

/** Soft light from all around (three's own procedural room, no HDR download): white walls and steel get gentle shading. */
function Surroundings({ intensity }: { intensity: number }) {
  const get = useThree((s) => s.get);
  React.useLayoutEffect(() => {
    const { gl, scene, invalidate } = get();
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    scene.environment = target.texture;
    scene.environmentIntensity = intensity;
    invalidate();
    return () => {
      scene.environment = null;
      target.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [get, intensity]);
  return null;
}

/** Trees behind and beside the khu trọ — never between the default camera (front right) and the rooms. */
function Trees({ layout }: { layout: SceneLayout }) {
  const a = useAssets();
  const trunks = React.useRef<THREE.InstancedMesh>(null);
  const crowns = React.useRef<THREE.InstancedMesh>(null);
  const spots = React.useMemo(() => {
    const [minX, , minZ] = layout.bounds.min;
    const [maxX, , maxZ] = layout.bounds.max;
    const out: Array<[number, number, number]> = [];
    const wobble = (i: number) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1; // same garden on every visit
    let i = 0;
    for (let x = minX - 3; x <= maxX + 3; x += 4.6) out.push([x + wobble(i) * 2, minZ - 3 - wobble(i + 50) * 3, 0.8 + wobble(i++ + 90) * 0.6]);
    for (let z = minZ; z <= maxZ - 3; z += 4.6) out.push([minX - 3.4 - wobble(i) * 2.4, z + wobble(i + 50) * 2, 0.8 + wobble(i++ + 90) * 0.6]);
    return out;
  }, [layout.bounds]);
  React.useLayoutEffect(() => {
    spots.forEach(([x, z, s], i) => {
      tmp.rotation.set(0, i, 0);
      tmp.position.set(x, 0.8 * s, z);
      tmp.scale.set(0.35 * s, 1.8 * s, 0.35 * s);
      tmp.updateMatrix();
      trunks.current?.setMatrixAt(i, tmp.matrix);
      for (const [k, dy, r] of [[0, 2.5, 2.7], [1, 3.8, 1.8]] as const) {
        tmp.position.set(x + (k ? 0.3 * s : 0), dy * s, z);
        tmp.scale.setScalar(r * s);
        tmp.updateMatrix();
        crowns.current?.setMatrixAt(i * 2 + k, tmp.matrix);
      }
    });
    tmp.rotation.set(0, 0, 0);
    for (const m of [trunks.current, crowns.current]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [spots]);
  return (
    <group key={spots.length}>
      <instancedMesh ref={trunks} args={[a.cyl, a.m.trunk, spots.length]} castShadow />
      <instancedMesh ref={crowns} args={[a.leaf, a.m.leaves, spots.length * 2]} castShadow receiveShadow />
    </group>
  );
}

// ───────────────────────── world ─────────────────────────
function World(p: Building3DSceneProps) {
  const { layout, mood } = p;
  const palette = SCENE[mood];
  const assets = React.useMemo(() => createAssets(mood), [mood]);
  React.useEffect(() => () => disposeAssets(assets), [assets]);
  const controls = React.useRef<Controls | null>(null);
  const moved = React.useRef(false);
  const size = useThree((s) => s.size);
  const [, setSignHover] = React.useState(false);

  const small = layout.scale === "small";
  const large = layout.scale === "large";
  const aspect = size.width / Math.max(1, size.height);
  const overview = fitDistance(layout.camera.radius, FOV, aspect);
  const R = layout.camera.radius;
  const [cx, , cz] = layout.camera.target;

  React.useEffect(() => {
    p.onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sun = React.useMemo(() => new THREE.Vector3(cx + R * 0.75, R * 1.45 + 8, cz + R * 1.5), [cx, cz, R]);
  const light = React.useRef<THREE.DirectionalLight>(null);
  React.useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
    const s = R * 1.25 + 4;
    const cam = l.shadow.camera;
    cam.left = -s;
    cam.right = s;
    cam.top = s;
    cam.bottom = -s;
    cam.near = 1;
    cam.far = R * 6 + 60;
    cam.updateProjectionMatrix();
    l.shadow.needsUpdate = true;
  }, [cx, cz, R]);

  const onRoomClick = React.useCallback(
    (roomId: string, buildingId: string) => {
      if (large && p.focusId !== buildingId) p.onFocusBuilding(buildingId);
      else p.onSelect(roomId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [large, p.focusId, p.onFocusBuilding, p.onSelect],
  );

  return (
    <AssetsContext value={assets}>
      <color attach="background" args={[palette.sky]} />
      <fog attach="fog" args={[palette.fog, overview * 1.5, overview * 3.2]} />
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, mood === "dark" ? 1.1 : 0.9]} />
      <Surroundings intensity={mood === "dark" ? 0.18 : 0.42} />
      <directionalLight
        ref={light}
        position={sun}
        color={palette.sun}
        intensity={mood === "dark" ? 0.9 : 2}
        castShadow
        shadow-mapSize={[layout.detail.shadowMapSize, layout.detail.shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={4}
      />

      <mesh geometry={assets.disk} material={assets.m.ground} rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.11, cz]} scale={[overview * 4 + 60, overview * 4 + 60, 1]} receiveShadow />
      {!small
        ? layout.lots.map((l) => (
            <group key={l.propertyId}>
              <mesh geometry={assets.box} material={assets.m.lot} position={[l.ground.x, l.ground.y, l.ground.z]} scale={[l.ground.w, l.ground.h, l.ground.d]} receiveShadow />
              {l.paths.map((pa, i) => (
                <mesh key={i} geometry={assets.box} material={assets.m.path} position={[pa.x, pa.y, pa.z]} scale={[pa.w, pa.h, pa.d]} receiveShadow />
              ))}
              {(layout.lots.length > 1 || large) && p.focusId === null ? (
                <SignPlane title={l.propertyName} position={[l.ground.x - l.ground.w / 2 + 3.4, 0.05, l.ground.z + l.ground.d / 2 + 0.3]} width={6} palette={palette} />
              ) : null}
            </group>
          ))
        : null}

      <Trees layout={layout} />
      {p.street ? <KayKitStreet layout={layout} night={mood === "dark"} assets={assets} /> : null}

      {layout.buildings.map((b) => {
        const ghost = p.focusId !== null && p.focusId !== b.id;
        const active = !large || p.focusId === b.id;
        return (
          <Building
            key={b.id}
            b={b}
            small={small}
            ghost={ghost}
            labels={active && (layout.detail.roomLabelsInOverview || p.focusId === b.id)}
            overview={large && p.focusId === null}
            lodDistance={Math.max(overview * 2.2, 40)}
            rooms={p.rooms}
            mood={mood}
            lens={p.lens}
            matchIds={p.matchIds}
            // only the tòa that owns the hovered / selected room re-renders (Building is memoised)
            hoveredId={p.hoveredId && p.rooms.get(p.hoveredId)?.buildingId === b.id ? p.hoveredId : null}
            selectedId={p.selectedId && p.rooms.get(p.selectedId)?.buildingId === b.id ? p.selectedId : null}
            onHover={p.onHover}
            onPointer={p.onPointer}
            onRoomClick={onRoomClick}
            reducedMotion={p.reducedMotion}
            slice={active ? p.slice : null}
            exploded={active ? p.exploded : false}
            roofLifted={p.roofLifted}
          />
        );
      })}
      {large && p.focusId === null
        ? layout.buildings.map((b) => {
            const s = p.stats.get(b.id);
            return s ? <OverviewSign key={b.id} b={b} s={s} palette={palette} onClick={() => p.onFocusBuilding(b.id)} onHover={setSignHover} /> : null;
          })
        : null}

      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping={!p.reducedMotion}
        dampingFactor={0.09}
        minDistance={3.5}
        maxDistance={Math.max(overview * 2.4, 30)}
        maxPolarAngle={Math.PI / 2 - 0.06}
        minPolarAngle={0.12}
        autoRotate={p.autoRotate && !p.reducedMotion}
        autoRotateSpeed={0.55}
        onChange={(e) => {
          // keep the orbit centre over the khu trọ and above ground
          const c = e?.target as Controls | undefined;
          if (!c) return;
          const t = c.target;
          const m = 6;
          t.x = THREE.MathUtils.clamp(t.x, layout.bounds.min[0] - m, layout.bounds.max[0] + m);
          t.z = THREE.MathUtils.clamp(t.z, layout.bounds.min[2] - m, layout.bounds.max[2] + m);
          t.y = THREE.MathUtils.clamp(t.y, 0, layout.bounds.max[1] + 4);
        }}
      />
      <CameraRig layout={layout} command={p.command} focusId={p.focusId} exploded={p.exploded} reducedMotion={p.reducedMotion} sheet={p.inset.bottomFraction} controls={controls} moved={moved} />
      <ViewInset right={p.inset.right} />
      <KeepRendering active={p.autoRotate && !p.reducedMotion} />
    </AssetsContext>
  );
}

export default function Building3DCanvas(props: Building3DSceneProps & { className?: string; label: string }) {
  const { className, label, ...scene } = props;
  const heavy = scene.layout.roomCount > 150;
  return (
    <Canvas
      className={className}
      shadows="percentage"
      frameloop="demand"
      dpr={[1, heavy ? 1.5 : 2]}
      camera={{ fov: FOV, near: 0.5, far: 2000, position: [40, 30, 40] }}
      gl={{ antialias: true, toneMapping: THREE.NeutralToneMapping, powerPreference: "high-performance" }}
      aria-label={label}
      role="img"
    >
      <World {...scene} />
    </Canvas>
  );
}
