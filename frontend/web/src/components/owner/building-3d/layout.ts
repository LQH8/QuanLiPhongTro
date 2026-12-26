/**
 * computeBuildingLayout — the adaptive layout engine behind the 3D view on Phòng › 3D.
 *
 * Pure function (no React, no three.js): khu trọ → tòa → tầng → phòng in, world-space boxes out. Everything the scene
 * draws (room boxes, corridors, stair cores, terraces, roofs, yards, paths, signs) and the default camera come from here,
 * so the rules can be unit-tested and explained without a browser.
 *
 * Units are metres; +y is up; the ground is y = 0. A building is centred on its own origin, then placed on its lot.
 *
 * Rules
 *  1. Scale (from the real data): small  = 1 tòa, ≤ 2 tầng, ≤ 12 phòng (dãy trọ / nhà nhỏ: gable roof, yard, gate, plants)
 *                                 large  = ≥ 3 tòa or > 60 phòng (campus overview first, then focus one tòa)
 *                                 medium = everything else (diorama: corridors, railings, windows, AC units, sign)
 *  2. Floors are ordered by name when the name says so (Trệt / G = ground, Lửng = just above the lowest floor,
 *     "Tầng 3" / "Lầu 3" / "T3" / "3" = 3), otherwise by `level`. Rooms without a floor form "Chưa xếp tầng" at the bottom.
 *  3. Rooms per floor decide the plan of the whole building (all floors share one template so the walls line up):
 *       ≤ 5 → 1 dãy · 6–9 → 2 dãy, hành lang giữa · 10–15 → chữ L · ≥ 16 → chữ U  (long floors fold, never a thin strip)
 *     Each floor fills the template in room-code order (101, 102 …); empty slots become a railed terrace — a floor with
 *     fewer rooms never leaves a block hanging in the air, because every floor keeps the full slab.
 *  4. Buildings of one khu trọ share a lot (grid, shared paths); lots of different khu trọ sit side by side.
 */

export type LayoutScale = "empty" | "small" | "medium" | "large";
export type PlanShape = "line" | "double" | "L" | "U";

export interface LayoutFloorInput {
  id: string;
  name: string;
  level: number;
}
export interface LayoutBuildingInput {
  id: string;
  name: string;
  code: string;
  propertyId: string;
  propertyName: string;
  floors: LayoutFloorInput[];
}
export interface LayoutRoomInput {
  id: string;
  code: string;
  buildingId: string;
  floorId: string | null;
}

/** Axis-aligned box: centre + size (world space). */
export interface Box {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

/** Walkway in front of the rooms. `open` = unit (x, z) of its open, railed edge; null when it runs between two rows. */
export interface Corridor extends Box {
  open: [number, number] | null;
}

export interface RoomSlot extends Box {
  roomId: string;
  code: string;
  /** unit vector (x, z) from the room towards its corridor — the door / label side */
  facing: [number, number];
}

export interface FloorLayout {
  id: string;
  name: string;
  /** 0 = lowest floor of the building */
  index: number;
  /** floor surface height */
  y: number;
  rooms: RoomSlot[];
  /** template slots with no room on this floor (railed open terrace); `facing` = side towards the corridor */
  terraces: Array<Box & { facing: [number, number] }>;
  corridors: Corridor[];
  stairs: Box[];
  slab: Box;
}

export interface BuildingLayout {
  id: string;
  name: string;
  code: string;
  propertyId: string;
  propertyName: string;
  shape: PlanShape;
  roof: "gable" | "flat";
  /** building centre on the ground */
  origin: [number, number];
  /** footprint size (x, z) and height of the walls (without roof) */
  size: { w: number; d: number; h: number };
  floors: FloorLayout[];
  roomCount: number;
  /** small scale only: front yard, brick path and gate (world space) */
  yard: { ground: Box; path: Box; gate: Box; plants: Array<[number, number]> } | null;
}

export interface LotLayout {
  propertyId: string;
  propertyName: string;
  ground: Box;
  paths: Box[];
}

export interface SceneLayout {
  scale: LayoutScale;
  buildings: BuildingLayout[];
  lots: LotLayout[];
  roomCount: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  camera: { target: [number, number, number]; direction: [number, number, number]; radius: number };
  detail: {
    /** draw room code labels in the overview (false = campus LOD: building signs only) */
    roomLabelsInOverview: boolean;
    shadowMapSize: 1024 | 2048;
  };
}

// ───────────────────────── dimensions ─────────────────────────
export const DIM = {
  roomW: 3.4, // along the corridor
  roomD: 4.4, // depth
  floorH: 3.1,
  slab: 0.28,
  corridor: 1.6,
  stair: 2.6,
  lotGap: 7, // between buildings of one khu trọ (shared path)
  propertyGap: 14, // between khu trọ
  yard: 4.2, // small scale: front yard depth
} as const;

// ───────────────────────── floors ─────────────────────────
const GROUND = /^(t[aầ]ng\s*)?(tr[eệ]t|g|ground|0)$/iu;
const MEZZ = /^(t[aầ]ng\s*)?(l[uử]ng|m|mezzanine)$/iu;
const NUMBERED = /^(?:t[aầ]ng|l[aầ]u|t|floor|f)?\s*\.?\s*(\d{1,3})$/iu;

function clean(name: string) {
  return name
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Bottom-to-top order of a building's floors. Name wins over `level` when it is explicit (Trệt, G, Lửng, Tầng 3, Lầu 3,
 * T3, 3); Lửng sits half a level above the lowest non-mezzanine floor. Stable for equal ranks (keeps `level` order).
 */
export function orderFloors<T extends LayoutFloorInput>(floors: readonly T[]): T[] {
  const named = floors.map((f) => {
    const n = clean(f.name);
    if (GROUND.test(n)) return { f, rank: 0, mezz: false };
    if (MEZZ.test(n)) return { f, rank: NaN, mezz: true };
    const m = NUMBERED.exec(n);
    return { f, rank: m ? Number(m[1]) : f.level, mezz: false };
  });
  const base = named.filter((x) => !x.mezz).map((x) => x.rank);
  const lowest = base.length ? Math.min(...base) : 0;
  for (const x of named) if (x.mezz) x.rank = lowest + 0.5;
  return named
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => a.rank - b.rank || a.f.level - b.f.level || a.i - b.i)
    .map((x) => x.f);
}

export function naturalCompare(a: string, b: string) {
  return a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
}

// ───────────────────────── plan templates ─────────────────────────
export function planShapeFor(roomsPerFloor: number): PlanShape {
  if (roomsPerFloor <= 5) return "line";
  if (roomsPerFloor <= 9) return "double";
  if (roomsPerFloor <= 15) return "L";
  return "U";
}

interface Arm {
  /** start of the arm's baseline (the line between rooms and corridor) */
  ox: number;
  oz: number;
  /** direction along the arm */
  dx: number;
  dz: number;
  /** direction from the rooms towards the corridor */
  nx: number;
  nz: number;
  count: number;
  corridor: boolean;
  /** corridor width for this arm (double-loaded = shared, drawn once) */
  corridorW: number;
  /** corridor shared with a facing row (double-loaded): no open edge */
  shared?: boolean;
}

interface Template {
  slots: Array<{ x: number; z: number; w: number; d: number; facing: [number, number] }>;
  corridors: Array<{ x: number; z: number; w: number; d: number; open: [number, number] | null }>;
  stairs: Array<{ x: number; z: number; w: number; d: number }>;
}

function splitCounts(n: number, parts: number): number[] {
  // first part gets the remainder: 10 → [5, 5], 16 → [6, 5, 5], 17 → [6, 6, 5]
  const out = Array.from({ length: parts }, () => Math.floor(n / parts));
  for (let i = 0; i < n % parts; i++) out[i]! += 1;
  return out;
}

function templateFor(shape: PlanShape, n: number): Template {
  const { roomW: W, roomD: D, corridor: C, stair: S } = DIM;
  const arms: Arm[] = [];
  const stairs: Template["stairs"] = [];
  if (shape === "line") {
    arms.push({ ox: 0, oz: D, dx: 1, dz: 0, nx: 0, nz: 1, count: n, corridor: true, corridorW: C });
    stairs.push({ x: -S / 2, z: (D + C) / 2, w: S, d: D + C });
  } else if (shape === "double") {
    const [a, b] = splitCounts(n, 2) as [number, number];
    // north row faces south across one shared corridor; south row faces north
    arms.push({ ox: 0, oz: D, dx: 1, dz: 0, nx: 0, nz: 1, count: a, corridor: true, corridorW: C, shared: b > 0 });
    arms.push({ ox: 0, oz: D + C, dx: 1, dz: 0, nx: 0, nz: -1, count: b, corridor: false, corridorW: C });
    stairs.push({ x: -S / 2, z: (2 * D + C) / 2, w: S, d: 2 * D + C });
  } else {
    // L / U: a corner stair core (D + C square) joins the arms; corridors run on the courtyard side
    const K = D + C;
    const counts = shape === "L" ? splitCounts(n, 2) : splitCounts(n, 3);
    const top = counts[0]!;
    arms.push({ ox: K, oz: D, dx: 1, dz: 0, nx: 0, nz: 1, count: top, corridor: true, corridorW: C }); // top, along +x
    arms.push({ ox: D, oz: K, dx: 0, dz: 1, nx: 1, nz: 0, count: counts[1]!, corridor: true, corridorW: C }); // left, along +z
    stairs.push({ x: K / 2, z: K / 2, w: K, d: K });
    if (shape === "U") {
      const right = K + top * W; // right corner core starts here
      arms.push({ ox: right + K - D, oz: K, dx: 0, dz: 1, nx: -1, nz: 0, count: counts[2]!, corridor: true, corridorW: C });
      stairs.push({ x: right + K / 2, z: K / 2, w: K, d: K });
    }
  }

  const slots: Template["slots"] = [];
  const corridors: Template["corridors"] = [];
  for (const arm of arms) {
    const alongX = arm.dx !== 0;
    for (let k = 0; k < arm.count; k++) {
      const along = W * (k + 0.5);
      const cx = arm.ox + arm.dx * along - arm.nx * (D / 2);
      const cz = arm.oz + arm.dz * along - arm.nz * (D / 2);
      slots.push({ x: cx, z: cz, w: alongX ? W : D, d: alongX ? D : W, facing: [arm.nx, arm.nz] });
    }
    if (arm.corridor && arm.count > 0) {
      const len = W * arm.count;
      const mx = arm.ox + arm.dx * (len / 2) + arm.nx * (arm.corridorW / 2);
      const mz = arm.oz + arm.dz * (len / 2) + arm.nz * (arm.corridorW / 2);
      corridors.push({ x: mx, z: mz, w: alongX ? len : arm.corridorW, d: alongX ? arm.corridorW : len, open: arm.shared ? null : [arm.nx, arm.nz] });
    }
  }
  return { slots, corridors, stairs };
}

type Rect = { x: number; z: number; w: number; d: number };
function rectBounds(rects: Rect[]) {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x - r.w / 2);
    maxX = Math.max(maxX, r.x + r.w / 2);
    minZ = Math.min(minZ, r.z - r.d / 2);
    maxZ = Math.max(maxZ, r.z + r.d / 2);
  }
  return { minX, maxX, minZ, maxZ };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

// ───────────────────────── scale ─────────────────────────
export function classifyScale(buildingCount: number, maxFloors: number, roomCount: number): LayoutScale {
  if (buildingCount === 0 || roomCount === 0) return "empty";
  if (buildingCount >= 3 || roomCount > 60) return "large";
  if (buildingCount === 1 && maxFloors <= 2 && roomCount <= 12) return "small";
  return "medium";
}

// ───────────────────────── main ─────────────────────────
interface Draft {
  input: LayoutBuildingInput;
  floors: Array<{ id: string; name: string; rooms: LayoutRoomInput[] }>;
  template: Template;
  shape: PlanShape;
  w: number;
  d: number;
  /** template centre offset (so the building is centred on its origin) */
  cx: number;
  cz: number;
  roomCount: number;
}

const UNASSIGNED = "__unassigned__";

function draftBuilding(b: LayoutBuildingInput, rooms: LayoutRoomInput[]): Draft | null {
  if (rooms.length === 0) return null;
  const known = new Set(b.floors.map((f) => f.id));
  const byFloor = new Map<string, LayoutRoomInput[]>();
  for (const r of rooms) {
    const key = r.floorId && known.has(r.floorId) ? r.floorId : UNASSIGNED;
    (byFloor.get(key) ?? byFloor.set(key, []).get(key)!).push(r);
  }
  for (const list of byFloor.values()) list.sort((a, c) => naturalCompare(a.code, c.code));

  // keep every declared floor from the bottom up to the highest occupied one (an empty "Tầng 1 để xe" is real),
  // drop empty floors above it (created but not fitted out yet)
  const ordered = orderFloors(b.floors);
  let top = -1;
  ordered.forEach((f, i) => {
    if (byFloor.get(f.id)?.length) top = i;
  });
  const floors: Draft["floors"] = [];
  const unassigned = byFloor.get(UNASSIGNED);
  if (unassigned?.length) floors.push({ id: `${b.id}:${UNASSIGNED}`, name: "Chưa xếp tầng", rooms: unassigned });
  ordered.slice(0, top + 1).forEach((f) => floors.push({ id: f.id, name: f.name, rooms: byFloor.get(f.id) ?? [] }));

  const perFloor = Math.max(...floors.map((f) => f.rooms.length));
  const shape = planShapeFor(perFloor);
  const template = templateFor(shape, perFloor);
  const bounds = rectBounds([...template.slots, ...template.corridors, ...template.stairs]);
  return {
    input: b,
    floors,
    template,
    shape,
    w: bounds.maxX - bounds.minX,
    d: bounds.maxZ - bounds.minZ,
    cx: (bounds.minX + bounds.maxX) / 2,
    cz: (bounds.minZ + bounds.maxZ) / 2,
    roomCount: rooms.length,
  };
}

function buildBuilding(dr: Draft, origin: [number, number], scale: LayoutScale): BuildingLayout {
  const { floorH, slab } = DIM;
  const [ox, oz] = origin;
  const toWorld = (r: Rect, y: number, h: number): Box => ({
    x: r3(ox + r.x - dr.cx),
    y: r3(y),
    z: r3(oz + r.z - dr.cz),
    w: r3(r.w),
    h: r3(h),
    d: r3(r.d),
  });
  const wallH = floorH - slab;
  const floors: FloorLayout[] = dr.floors.map((f, index) => {
    const y = index * floorH;
    const rooms: RoomSlot[] = [];
    const terraces: FloorLayout["terraces"] = [];
    dr.template.slots.forEach((s, i) => {
      const room = f.rooms[i];
      const box = toWorld(s, y + slab + wallH / 2, wallH);
      if (room) rooms.push({ ...box, roomId: room.id, code: room.code, facing: s.facing });
      else terraces.push({ ...box, y: r3(y + slab), h: 0, facing: s.facing });
    });
    return {
      id: f.id,
      name: f.name,
      index,
      y: r3(y),
      rooms,
      terraces,
      corridors: dr.template.corridors.map((c) => ({ ...toWorld(c, y + slab, 0), open: c.open })),
      stairs: dr.template.stairs.map((s) => toWorld(s, y + slab + wallH / 2, wallH)),
      slab: toWorld({ x: dr.cx, z: dr.cz, w: dr.w, d: dr.d }, y + slab / 2, slab),
    };
  });

  let yard: BuildingLayout["yard"] = null;
  if (scale === "small") {
    // front yard just as deep as needed (no empty land), brick path from the gate to the stair, a few potted plants
    const front = oz + dr.d / 2;
    const back = oz - dr.d / 2 - 0.8;
    const edge = front + DIM.yard;
    yard = {
      ground: { x: ox, y: -0.04, z: r3((back + edge) / 2), w: r3(dr.w + 2.4), h: 0.08, d: r3(edge - back) },
      path: { x: r3(ox - dr.w / 2 + DIM.stair / 2), y: 0.01, z: r3(front + DIM.yard / 2), w: 1.4, h: 0.04, d: DIM.yard },
      gate: { x: r3(ox - dr.w / 2 + DIM.stair / 2), y: 1, z: r3(front + DIM.yard - 0.2), w: 2.2, h: 2, d: 0.2 },
      plants: [
        [r3(ox - dr.w / 2 + 0.6), r3(front + DIM.yard - 0.8)],
        [r3(ox + dr.w / 2 - 0.6), r3(front + DIM.yard - 0.8)],
        [r3(ox + dr.w / 4), r3(front + 1.1)],
      ],
    };
  }

  return {
    id: dr.input.id,
    name: dr.input.name,
    code: dr.input.code,
    propertyId: dr.input.propertyId,
    propertyName: dr.input.propertyName,
    shape: dr.shape,
    roof: scale === "small" ? "gable" : "flat",
    origin: [r3(ox), r3(oz)],
    size: { w: r3(dr.w), d: r3(dr.d), h: r3(floors.length * floorH) },
    floors,
    roomCount: dr.roomCount,
    yard,
  };
}

/** Distance from the target that fits a sphere of `radius` in a perspective camera (vertical fov in degrees). */
export function fitDistance(radius: number, fovDeg: number, aspect: number) {
  const v = (fovDeg * Math.PI) / 180;
  const h = 2 * Math.atan(Math.tan(v / 2) * aspect);
  const fov = Math.min(v, h);
  return radius / Math.sin(fov / 2);
}

export const ISO_DIRECTION: [number, number, number] = (() => {
  const v = [1, 0.82, 1.15];
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
})();

export function computeBuildingLayout(input: { buildings: readonly LayoutBuildingInput[]; rooms: readonly LayoutRoomInput[] }): SceneLayout {
  const byBuilding = new Map<string, LayoutRoomInput[]>();
  for (const r of input.rooms) (byBuilding.get(r.buildingId) ?? byBuilding.set(r.buildingId, []).get(r.buildingId)!).push(r);

  const drafts = [...input.buildings]
    .sort((a, b) => naturalCompare(a.propertyName, b.propertyName) || naturalCompare(a.code, b.code) || naturalCompare(a.name, b.name))
    .map((b) => draftBuilding(b, byBuilding.get(b.id) ?? []))
    .filter((d): d is Draft => d !== null);

  const roomCount = drafts.reduce((s, d) => s + d.roomCount, 0);
  const maxFloors = Math.max(0, ...drafts.map((d) => d.floors.length));
  const scale = classifyScale(drafts.length, maxFloors, roomCount);

  if (scale === "empty") {
    return {
      scale,
      buildings: [],
      lots: [],
      roomCount: 0,
      bounds: { min: [0, 0, 0], max: [0, 0, 0] },
      camera: { target: [0, 0, 0], direction: ISO_DIRECTION, radius: 1 },
      detail: { roomLabelsInOverview: true, shadowMapSize: 2048 },
    };
  }

  // lots: one per khu trọ, buildings on a near-square grid with shared paths; lots side by side along +x
  const lotsInput = new Map<string, Draft[]>();
  for (const d of drafts) (lotsInput.get(d.input.propertyId) ?? lotsInput.set(d.input.propertyId, []).get(d.input.propertyId)!).push(d);

  const buildings: BuildingLayout[] = [];
  const lots: LotLayout[] = [];
  let cursorX = 0;
  for (const [propertyId, group] of lotsInput) {
    const cols = Math.ceil(Math.sqrt(group.length));
    const rows = Math.ceil(group.length / cols);
    const cellW = Math.max(...group.map((d) => d.w)) + DIM.lotGap;
    const cellD = Math.max(...group.map((d) => d.d)) + DIM.lotGap;
    const lotW = cols * cellW;
    const lotD = rows * cellD;
    const left = cursorX;
    group.forEach((d, i) => {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const origin: [number, number] = [left + cellW * (c + 0.5), cellD * (r + 0.5) - lotD / 2];
      buildings.push(buildBuilding(d, origin, scale));
    });
    const paths: Box[] = [];
    if (group.length > 1) {
      for (let c = 1; c < cols; c++) paths.push({ x: r3(left + c * cellW), y: 0.01, z: 0, w: 1.6, h: 0.03, d: r3(lotD - 1) });
      for (let r = 1; r < rows; r++) paths.push({ x: r3(left + lotW / 2), y: 0.01, z: r3(r * cellD - lotD / 2), w: r3(lotW - 1), h: 0.03, d: 1.6 });
    }
    lots.push({
      propertyId,
      propertyName: group[0]!.input.propertyName,
      ground: { x: r3(left + lotW / 2), y: -0.05, z: 0, w: r3(lotW), h: 0.1, d: r3(lotD) },
      paths,
    });
    cursorX += lotW + DIM.propertyGap;
  }

  // centre the whole scene on the origin
  const shiftX = -(cursorX - DIM.propertyGap) / 2;
  const shift = (b: Box): Box => ({ ...b, x: r3(b.x + shiftX) });
  for (const b of buildings) {
    b.origin = [r3(b.origin[0] + shiftX), b.origin[1]];
    for (const f of b.floors) {
      f.rooms = f.rooms.map((r) => ({ ...r, ...shift(r) }));
      f.terraces = f.terraces.map((t) => ({ ...t, ...shift(t) }));
      f.corridors = f.corridors.map((c) => ({ ...c, ...shift(c) }));
      f.stairs = f.stairs.map(shift);
      f.slab = shift(f.slab);
    }
    if (b.yard) {
      b.yard = {
        ground: shift(b.yard.ground),
        path: shift(b.yard.path),
        gate: shift(b.yard.gate),
        plants: b.yard.plants.map(([x, z]) => [r3(x + shiftX), z] as [number, number]),
      };
    }
  }
  for (const l of lots) {
    l.ground = shift(l.ground);
    l.paths = l.paths.map(shift);
  }

  const boxes = [...buildings.map((b) => b.yard?.ground), ...lots.map((l) => (scale === "small" ? null : l.ground))].filter(Boolean) as Box[];
  const footprint = buildings.map((b) => ({ x: b.origin[0], z: b.origin[1], w: b.size.w, d: b.size.d }));
  const flat = rectBounds([...footprint, ...boxes]);
  const roofH = scale === "small" ? 2.2 : 1.2;
  const maxH = Math.max(...buildings.map((b) => b.size.h)) + roofH;
  const bounds = { min: [r3(flat.minX), 0, r3(flat.minZ)] as [number, number, number], max: [r3(flat.maxX), r3(maxH), r3(flat.maxZ)] as [number, number, number] };
  const target: [number, number, number] = [r3((flat.minX + flat.maxX) / 2), r3(maxH * 0.38), r3((flat.minZ + flat.maxZ) / 2)];
  const radius = r3(0.5 * Math.hypot(flat.maxX - flat.minX, maxH, flat.maxZ - flat.minZ));

  return {
    scale,
    buildings,
    lots,
    roomCount,
    bounds,
    camera: { target, direction: ISO_DIRECTION, radius },
    detail: { roomLabelsInOverview: scale !== "large", shadowMapSize: roomCount > 60 ? 1024 : 2048 },
  };
}

/** Camera framing for one building (focus mode, floor slice). */
export function focusFrame(b: BuildingLayout): { target: [number, number, number]; radius: number } {
  const roofH = b.roof === "gable" ? 2.2 : 1.2;
  return {
    target: [b.origin[0], r3((b.size.h + roofH) * 0.4), b.origin[1]],
    radius: r3(0.5 * Math.hypot(b.size.w, b.size.h + roofH, b.size.d)),
  };
}
