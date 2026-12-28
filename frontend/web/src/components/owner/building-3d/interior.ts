/**
 * What an opened room shows ("nhà búp bê"): low walls with a door gap, then the inside according to the room's real state.
 *   Đang thuê / Còn nợ → furnished, with one figure per person living there (occupantCount, at most MAX_FIGURES)
 *   Đã cọc             → moving boxes            Bảo trì → ladder, paint, tool box            Trống → empty floor
 * The furniture itself is an illustration (the view says so); the number of people is data.
 *
 * Pure (no React, no three.js) so the rules are unit-tested. Boxes are world space, like layout.ts.
 */
import type { RoomKind } from "../room-kind";
import type { Box, RoomSlot } from "./layout";

export const OPEN_WALL = 1.2;
/** the corridor side stays low so the camera sees the floor label and the people */
const FRONT_WALL = 0.35;
export const MAX_FIGURES = 4;
const T = 0.1; // wall thickness

export type InteriorPart = "wood" | "fabric" | "white" | "tile" | "carton" | "metal" | "body" | "head";
export interface FloorPiece extends Box {
  f: number;
}
export type Interior = Record<InteriorPart, FloorPiece[]> & { walls: Array<FloorPiece & { roomId: string }> };

export function emptyInterior(): Interior {
  return { walls: [], wood: [], fabric: [], white: [], tile: [], carton: [], metal: [], body: [], head: [] };
}

/** Where people stand: [along the wall, towards the corridor] as a share of the half sizes. */
const SPOTS: ReadonlyArray<[number, number]> = [
  [-0.02, 0.12],
  [-0.45, 0.4],
  [0.3, 0.36],
  [-0.12, -0.32],
];

/** Adds one opened room to `out`. `u` runs along the corridor wall, `v` from the back wall (−) to the corridor (+). */
export function furnishRoom(out: Interior, room: RoomSlot & { f: number }, state: { kind: RoomKind; occupants: number }) {
  const [fx, fz] = room.facing;
  const facesX = fx !== 0;
  const hu = (facesX ? room.d : room.w) / 2;
  const hv = (facesX ? room.w : room.d) / 2;
  const floor = room.y - room.h / 2 + 0.1; // on top of the coloured floor pad
  const { f } = room;
  const at = (u: number, v: number, bottom: number, w: number, h: number, d: number): FloorPiece => ({
    x: room.x + (facesX ? fx * v : u),
    y: floor + bottom + h / 2,
    z: room.z + (facesX ? u : fz * v),
    w: facesX ? d : w,
    h,
    d: facesX ? w : d,
    f,
  });
  const wall = (u: number, v: number, w: number, d: number, h = OPEN_WALL) => out.walls.push({ ...at(u, v, -0.1, w, h, d), roomId: room.roomId });

  // shell: back, two sides, and the corridor side left and right of the door (same place as the door of the closed room)
  wall(0, -hv + T / 2, hu * 2, T);
  wall(-hu + T / 2, 0, T, hv * 2 - T * 2);
  wall(hu - T / 2, 0, T, hv * 2 - T * 2);
  const door = -hu * 0.46;
  const gap = 0.5;
  wall((-hu + door - gap) / 2, hv - T / 2, door - gap + hu, T, FRONT_WALL);
  wall((door + gap + hu) / 2, hv - T / 2, hu - door - gap, T, FRONT_WALL);

  if (state.kind === "vacant") return;
  if (state.kind === "reserved") {
    out.carton.push(at(hu * 0.4, -hv * 0.45, 0, 0.8, 0.6, 0.7), at(hu * 0.45, -hv * 0.45, 0.6, 0.55, 0.45, 0.5), at(-hu * 0.2, -hv * 0.5, 0, 0.6, 0.5, 0.6));
    return;
  }
  if (state.kind === "maintenance") {
    const u = hu * 0.25;
    for (const s of [-1, 1]) out.metal.push(at(u + s * 0.28, -hv * 0.2, 0, 0.07, 1.9, 0.09));
    for (let i = 0; i < 5; i++) out.metal.push(at(u, -hv * 0.2, 0.3 + i * 0.36, 0.5, 0.06, 0.1));
    out.carton.push(at(-hu * 0.3, 0, 0, 0.7, 0.35, 0.4));
    out.white.push(at(hu * 0.65, hv * 0.2, 0, 0.35, 0.4, 0.35), at(hu * 0.6, -hv * 0.02, 0, 0.35, 0.4, 0.35));
    return;
  }

  // bathroom in the back corner: tiled floor, two partitions, toilet
  const bu = -hu + T + 0.6;
  const bv = -hv + T + 0.65;
  out.tile.push(at(bu, bv, 0, 1.2, 0.03, 1.3));
  out.white.push(at(bu + 0.64, bv - 0.15, 0, 0.07, OPEN_WALL - 0.15, 1.0), at(bu, bv + 0.68, 0, 1.2, OPEN_WALL - 0.15, 0.07));
  out.white.push(at(bu - 0.25, bv - 0.25, 0, 0.36, 0.4, 0.5));
  // bed, wardrobe, desk + chair
  const bedU = hu - T - 0.68;
  out.wood.push(at(bedU, -hv + T + 1.05, 0, 1.3, 0.3, 2.05));
  out.white.push(at(bedU, -hv + T + 1.05, 0.3, 1.2, 0.16, 1.95), at(bedU, -hv + T + 0.35, 0.46, 0.8, 0.12, 0.36));
  out.fabric.push(at(bedU, -hv + T + 1.4, 0.44, 1.24, 0.08, 1.2));
  out.wood.push(at(-hu + T + 0.28, 0.1, 0, 0.5, 1.1, 0.95));
  out.wood.push(at(hu - T - 0.3, hv * 0.35, 0.68, 0.55, 0.06, 1.0), at(hu - T - 0.3, hv * 0.35 - 0.42, 0, 0.5, 0.68, 0.06), at(hu - T - 0.3, hv * 0.35 + 0.42, 0, 0.5, 0.68, 0.06));
  out.metal.push(at(hu - T - 0.35, hv * 0.35, 0.74, 0.06, 0.32, 0.5));

  const people = Math.min(MAX_FIGURES, Math.max(0, Math.floor(state.occupants)));
  for (let i = 0; i < people; i++) {
    const [su, sv] = SPOTS[i]!;
    out.body.push(at(su * hu, sv * hv, 0, 0.42, 1.0, 0.42));
    out.head.push(at(su * hu, sv * hv, 0.98, 0.38, 0.38, 0.38));
  }
}
