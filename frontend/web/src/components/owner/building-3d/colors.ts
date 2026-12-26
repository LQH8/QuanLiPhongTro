/**
 * Scene colours for the 3D view — every value comes from the design tokens (@smarthost/config), never a literal,
 * so `npm run brand:check` keeps the 3D view on brand. Two moods:
 *   light "Nắng sớm": warm cream ground, honey sun, soft shadows
 *   dark  "Đêm mưa":  deep pine night, teal moonlight, rented rooms glow amber through their windows
 * Room colours mirror room-kind.ts (status lens) and the invoice tones (payment lens).
 */
import { brand, palette } from "@smarthost/config";
import type { RoomKind } from "../room-kind";
import type { PaymentState, UtilityState } from "./model";

export type Mood = "light" | "dark";

export interface ScenePalette {
  sky: string;
  fog: string;
  ground: string;
  lot: string;
  path: string;
  yard: string;
  brick: string;
  slab: string;
  slabEdge: string;
  wall: string;
  stair: string;
  corridor: string;
  railing: string;
  roof: string;
  roofEdge: string;
  glass: string;
  glassLit: string;
  door: string;
  tank: string;
  acUnit: string;
  plantPot: string;
  plant: string;
  signBg: string;
  signText: string;
  labelBg: string;
  labelText: string;
  hemiSky: string;
  hemiGround: string;
  sun: string;
  dimmed: string;
  /** hover halo / edge, selected edge */
  hover: string;
  selected: string;
}

export const SCENE: Record<Mood, ScenePalette> = {
  light: {
    sky: palette.amber[50],
    fog: palette.amber[50],
    ground: palette.gray[100],
    lot: palette.gray[50],
    path: palette.gray[200],
    yard: palette.emerald[100],
    brick: palette.coral[300],
    slab: palette.white,
    slabEdge: palette.gray[300],
    wall: palette.gray[50],
    stair: palette.gray[200],
    corridor: palette.gray[100],
    railing: palette.ink[500],
    roof: brand.teal,
    roofEdge: brand.tealDeep,
    glass: palette.sky[100],
    glassLit: palette.amber[100],
    door: palette.ink[500],
    tank: palette.gray[300],
    acUnit: palette.white,
    plantPot: palette.coral[400],
    plant: palette.emerald[500],
    signBg: brand.ink,
    signText: palette.white,
    labelBg: palette.white,
    labelText: brand.ink,
    hemiSky: palette.amber[50],
    hemiGround: palette.gray[300],
    sun: palette.amber[100],
    dimmed: palette.gray[300],
    hover: brand.teal,
    selected: brand.ink,
  },
  dark: {
    sky: palette.gray[900],
    fog: palette.gray[900],
    ground: palette.ink[900],
    lot: palette.ink[800],
    path: palette.ink[700],
    yard: palette.ink[700],
    brick: palette.coral[700],
    slab: palette.ink[600],
    slabEdge: palette.ink[400],
    wall: palette.ink[500],
    stair: palette.ink[700],
    corridor: palette.ink[700],
    railing: palette.teal[300],
    roof: palette.teal[700],
    roofEdge: palette.teal[900],
    glass: palette.ink[700],
    glassLit: brand.warning,
    door: palette.ink[300],
    tank: palette.ink[400],
    acUnit: palette.ink[300],
    plantPot: palette.coral[700],
    plant: palette.emerald[700],
    signBg: palette.teal[700],
    signText: palette.white,
    labelBg: palette.ink[800],
    labelText: palette.white,
    hemiSky: palette.teal[300],
    hemiGround: palette.ink[900],
    sun: palette.teal[200],
    dimmed: palette.ink[600],
    hover: palette.teal[300],
    selected: palette.white,
  },
};

/** Status lens — same hues as the 2D map (room-kind.ts): emerald · coral · neutral · sky · ruby. */
export const KIND_COLOR: Record<Mood, Record<RoomKind, string>> = {
  light: {
    rented: palette.emerald[400],
    debt: palette.coral[400],
    vacant: palette.gray[200],
    reserved: palette.sky[400],
    maintenance: palette.ruby[500],
  },
  dark: {
    rented: palette.emerald[500],
    debt: palette.coral[500],
    vacant: palette.ink[400],
    reserved: palette.sky[500],
    maintenance: palette.ruby[500],
  },
};

/** Payment lens — success / warning / danger, as on invoices. */
export const PAYMENT_COLOR: Record<Mood, Record<PaymentState, string>> = {
  light: {
    paid: palette.emerald[400],
    pending: palette.amber[400],
    overdue: palette.ruby[500],
    unbilled: palette.ink[300],
    none: palette.gray[200],
  },
  dark: {
    paid: palette.emerald[500],
    pending: palette.amber[500],
    overdue: palette.ruby[500],
    unbilled: palette.ink[300],
    none: palette.ink[500],
  },
};

/** Utility lens (Điện nước) — danger / warning / success like the meter notes; no reading stays quiet. */
export const UTILITY_COLOR: Record<Mood, Record<UtilityState, string>> = {
  light: {
    alert: palette.ruby[500],
    low: palette.amber[400],
    normal: palette.emerald[400],
    missing: palette.ink[300],
    none: palette.gray[200],
  },
  dark: {
    alert: palette.ruby[500],
    low: palette.amber[500],
    normal: palette.emerald[500],
    missing: palette.ink[300],
    none: palette.ink[500],
  },
};
