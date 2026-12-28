"use client";

/**
 * Đường phố — KayKit City Builder Bits (CC0, Kay Lousberg; see /public/models/kaykit-city/LICENSE.txt) street props
 * in front of the khu trọ: road with a crossing, parked cars, street lights, bushes, bench, hydrant, bins.
 * Self-hosted (CSP connect-src 'self'), loaded lazily behind Suspense only when the "Đường phố" toggle is on.
 * KayKit road tile = 2 units → Homi metres × K. Purely decorative: no pointer events, positions are deterministic.
 */
import * as React from "react";
import type * as THREE from "three";
import { Clone, useGLTF } from "@react-three/drei";
import type { SceneLayout } from "./layout";
import type { Assets } from "./scene";

const BASE = "/models/kaykit-city/";
const K = 4; // road tile 2 → 8 m
const NAMES = ["road_straight", "road_straight_crossing", "car_sedan", "car_taxi", "car_hatchback", "streetlight", "bush", "bench", "firehydrant", "trash_A", "dumpster"] as const;
type Name = (typeof NAMES)[number];

type THREE_Object = THREE.Object3D;

function useModels(): Record<Name, THREE_Object> {
  // no Draco / Meshopt — the pack is plain glTF, so no decoder is fetched from a CDN
  const gltfs = useGLTF(NAMES.map((n) => `${BASE}${n}.gltf`), false, false);
  const out = {} as Record<Name, THREE_Object>;
  NAMES.forEach((n, i) => (out[n] = gltfs[i]!.scene));
  return out;
}

function Prop({ m, p, r = 0, s = K }: { m: THREE_Object; p: [number, number, number]; r?: number; s?: number }) {
  return <Clone object={m} position={p} rotation={[0, r, 0]} scale={s} castShadow receiveShadow />;
}

interface StreetProps {
  layout: SceneLayout;
  night: boolean;
  assets: Assets;
}

function Street({ layout, night, assets }: StreetProps) {
  const m = useModels();
  const [minX, , minZ] = layout.bounds.min;
  const [maxX, , maxZ] = layout.bounds.max;
  const tile = 2 * K;
  const roadZ = maxZ + 3 + tile / 2; // 3 m vỉa hè between the lot and the road
  const startX = minX - tile * 1.5;
  const count = Math.max(4, Math.ceil((maxX - minX + tile * 3) / tile));
  const midX = (minX + maxX) / 2;
  const crossing = Math.round((midX - startX) / tile - 0.5);
  const y = -0.1;

  const tiles = Array.from({ length: count }, (_, i) => startX + tile / 2 + i * tile);
  const cars: Array<{ m: THREE_Object; x: number; lane: number }> = [
    { m: m.car_sedan, x: minX + 2, lane: 1 },
    { m: m.car_taxi, x: maxX - 3, lane: -1 },
    { m: m.car_hatchback, x: midX + tile * 0.9, lane: 1 },
  ];
  const lights: number[] = [];
  for (let x = minX; x <= maxX + 0.1; x += 12) lights.push(x);
  const sidewalkZ = maxZ + 1.4;

  return (
    <group>
      {tiles.map((x, i) => (
        <Prop key={`r${i}`} m={i === crossing ? m.road_straight_crossing : m.road_straight} p={[x, y, roadZ]} r={Math.PI / 2} />
      ))}
      {cars.map((c, i) => (
        <Prop key={`c${i}`} m={c.m} p={[c.x, y + 0.1 + 0.06 * K, roadZ + c.lane * 2]} r={c.lane > 0 ? Math.PI / 2 : -Math.PI / 2} />
      ))}
      {lights.map((x, i) => (
        <Prop key={`l${i}`} m={m.streetlight} p={[x, y, sidewalkZ + 1.2]} r={Math.PI / 2} />
      ))}
      {night
        ? lights.map((x, i) => (
            <mesh key={`g${i}`} geometry={assets.plane} material={assets.m.pool} position={[x, 0.12, sidewalkZ + 2.4]} rotation={[-Math.PI / 2, 0, 0]} scale={[9, 9, 1]} />
          ))
        : null}
      {lights.slice(0, -1).map((x, i) => (
        <React.Fragment key={`b${i}`}>
          <Prop m={m.bush} p={[x + 3, y, sidewalkZ]} />
          <Prop m={m.bush} p={[x + 4.2, y, sidewalkZ]} />
          <Prop m={m.bush} p={[x + 8.6, y, sidewalkZ]} />
        </React.Fragment>
      ))}
      <Prop m={m.bench} p={[midX - 3, y, sidewalkZ + 0.2]} />
      <Prop m={m.firehydrant} p={[maxX - 1, y, sidewalkZ + 1.6]} />
      <Prop m={m.trash_A} p={[midX - 5.4, y, sidewalkZ + 0.4]} />
      <Prop m={m.dumpster} p={[maxX + 3.2, y, minZ + 3]} r={Math.PI / 2} />
    </group>
  );
}

export function KayKitStreet(props: StreetProps) {
  return (
    <React.Suspense fallback={null}>
      <Street {...props} />
    </React.Suspense>
  );
}
