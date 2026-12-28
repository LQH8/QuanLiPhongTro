"use client";

/**
 * Phòng › 3D — the interactive building model around the three.js scene: toolbar, lens, floor buttons, legend,
 * tooltip, room drawer, accessible room list and keyboard shortcuts. Loaded only in the browser (see ./index.tsx).
 *
 * Keyboard: 0 = tất cả tầng · 1–9 = tầng · X = tách tầng / nhấc mái · I = isometric · F = nhìn thẳng · R = đặt lại ·
 *           L = danh sách phòng · D = bật/tắt đường phố · Esc = đóng / quay lại toàn khu.
 * "Giảm hiệu ứng chuyển động" (and the OS setting) → no auto-rotate, camera jumps instead of gliding, no animation.
 */
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Box as BoxIcon,
  Building2,
  Car,
  Eye,
  Layers,
  List,
  Orbit,
  ReceiptText,
  RotateCcw,
  Square,
  Unplug,
  Users,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { formatDate, formatNumber, formatPeriod, formatVND } from "@smarthost/shared";
import { Button } from "@/components/ui/button";
import { Badge, StatusIcon } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState } from "@/components/ui/states";
import { RoomStatusBadge } from "@/components/owner/room-status-badge";
import { ROOM_KIND, type RoomKind } from "@/components/owner/room-kind";
import { RoomQrButton } from "@/components/forms/room-forms";
import { RoomAssetsPanel } from "@/components/owner/room-assets-panel";
import { RoomLifecycleButton } from "@/components/owner/room-lifecycle";
import { Skeleton } from "@/components/ui/skeleton";
import { safeAction } from "@/lib/safe-action";
import { listRoomAssetsAction } from "@/lib/server/room-actions";
import type { RoomAsset } from "@smarthost/types";
import { useMotionPreference } from "@/components/motion/motion-provider";
import { cn } from "@/lib/utils";
import { equipmentText } from "./equipment";
import { MAX_FIGURES } from "./interior";
import { computeBuildingLayout, type LayoutBuildingInput } from "./layout";
import { PAYMENT_STATE, roomLabel, UTILITY_STATE, type PaymentState, type Room3D, type Room3DMeter, type UtilityState } from "./model";
import { KIND_COLOR, PAYMENT_COLOR, UTILITY_COLOR, type Mood } from "./colors";
import Building3DCanvas, { type BuildingStats, type CameraCommand, type Lens } from "./scene";

export interface Building3DViewProps {
  buildings: LayoutBuildingInput[];
  rooms: Room3D[];
  /** rooms matching the page's status / search filter; null = no filter */
  matchIds: string[] | null;
  canManage: boolean;
  /** shown in the empty state (e.g. the "Thêm phòng" dialog button) */
  emptyAction?: React.ReactNode;
}

// ───────────────────────── environment hooks ─────────────────────────
function useMood(): Mood {
  return React.useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
      return () => mo.disconnect();
    },
    () => (document.documentElement.classList.contains("dark") ? "dark" : "light"),
    () => "light",
  );
}

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";
function useReducedMotion(): boolean {
  const { preference } = useMotionPreference();
  const os = React.useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(REDUCE_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(REDUCE_QUERY).matches,
    () => false,
  );
  return preference === "reduce" || (preference === "system" && os);
}

const WIDE_QUERY = "(min-width: 768px)";
function useWide(): boolean {
  return React.useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(WIDE_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

let webglSupport: boolean | undefined;
function hasWebGL() {
  if (webglSupport !== undefined) return webglSupport;
  try {
    const c = document.createElement("canvas");
    const ctx = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    webglSupport = Boolean(ctx);
    ctx?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

class CanvasBoundary extends React.Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

// ───────────────────────── helpers ─────────────────────────
function shortFloor(name: string) {
  const n = name.trim();
  const num = /^(?:t[aầ]ng|l[aầ]u|floor|t|f)\s*\.?\s*(\d{1,3})$/iu.exec(n);
  if (num) return `T${num[1]}`;
  if (/tr[eệ]t|^g$/iu.test(n)) return "Trệt";
  if (/l[uử]ng/iu.test(n)) return "Lửng";
  return n.length > 8 ? `${n.slice(0, 7)}…` : n;
}

const KIND_ORDER: RoomKind[] = ["rented", "debt", "reserved", "vacant", "maintenance"];
const PAYMENT_ORDER: PaymentState[] = ["paid", "pending", "overdue", "unbilled", "none"];
const UTILITY_ORDER: UtilityState[] = ["normal", "alert", "low", "missing", "none"];

function KindIcon({ kind, className }: { kind: RoomKind; className?: string }) {
  const meta = ROOM_KIND[kind];
  if (meta.icon) {
    const Icon = meta.icon;
    return <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden />;
  }
  return <StatusIcon tone={meta.tone} className={className} />;
}

function PaymentIcon({ state, className }: { state: PaymentState; className?: string }) {
  const Icon = PAYMENT_STATE[state].icon;
  return <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden />;
}

function UtilityIcon({ state, className }: { state: UtilityState; className?: string }) {
  const Icon = UTILITY_STATE[state].icon;
  return <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden />;
}

/** "Điện 250 kWh · thường 100" — this period's usage of one meter against its usual level. */
function MeterLine({ label, unit, meter }: { label: string; unit: string; meter: Room3DMeter | null }) {
  if (!meter) return <span className="font-normal text-muted-foreground-subtle">{label}: chưa ghi</span>;
  return (
    <span className={cn(meter.flagged && "text-warning-strong")}>
      {label} {formatNumber(meter.usage)} {unit}
      {meter.usual !== null ? <span className="font-normal text-muted-foreground-subtle"> · mức thường {formatNumber(meter.usual)}</span> : null}
    </span>
  );
}

function Glass({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("surface-glass rounded-2xl border shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

// "Đường phố" (KayKit street props) — remembered per browser; khu trọ trong hẻm thường tắt đi
const STREET_KEY = "sh-3d-street";
function readStreetPref(): boolean {
  try {
    return localStorage.getItem(STREET_KEY) !== "off";
  } catch {
    return true;
  }
}
function writeStreetPref(on: boolean) {
  try {
    if (on) localStorage.removeItem(STREET_KEY);
    else localStorage.setItem(STREET_KEY, "off");
  } catch {
    /* private mode — keep the in-memory choice */
  }
}

function ToolButton({ icon: Icon, label, pressed, onClick, disabled, title, shortcut }: { icon: LucideIcon; label: string; pressed?: boolean; onClick: () => void; disabled?: boolean; title?: string; shortcut?: string }) {
  return (
    <Button
      type="button"
      variant={pressed ? "soft" : "ghost"}
      size="sm"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      title={title ?? (shortcut ? `${label} (${shortcut})` : label)}
      className="px-2.5"
    >
      <Icon aria-hidden />
      <span className="sr-only xl:not-sr-only">{label}</span>
    </Button>
  );
}

// ───────────────────────── main ─────────────────────────
export default function Building3DView({ buildings, rooms, matchIds, canManage, emptyAction }: Building3DViewProps) {
  const mood = useMood();
  const reduced = useReducedMotion();
  const wide = useWide();
  const [webgl] = React.useState(hasWebGL);

  const layout = React.useMemo(
    () => computeBuildingLayout({ buildings, rooms: rooms.map((r) => ({ id: r.id, code: r.code, buildingId: r.buildingId, floorId: r.floorId })) }),
    [buildings, rooms],
  );
  const roomMap = React.useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const matchSet = React.useMemo(() => (matchIds ? new Set(matchIds) : null), [matchIds]);
  const buildingById = React.useMemo(() => new Map(buildings.map((b) => [b.id, b])), [buildings]);
  const floorName = React.useMemo(() => new Map(buildings.flatMap((b) => b.floors.map((f) => [f.id, f.name] as const))), [buildings]);
  const stats = React.useMemo(() => {
    const m = new Map<string, BuildingStats>();
    for (const r of rooms) {
      const s = m.get(r.buildingId) ?? { total: 0, occupied: 0, overdue: 0, maintenance: 0 };
      s.total += 1;
      if (r.kind === "rented" || r.kind === "debt") s.occupied += 1;
      if (r.payment === "overdue") s.overdue += 1;
      if (r.kind === "maintenance") s.maintenance += 1;
      m.set(r.buildingId, s);
    }
    return m;
  }, [rooms]);

  const small = layout.scale === "small";
  const large = layout.scale === "large";

  const [lens, setLens] = React.useState<Lens>("status");
  const [focusId, setFocusId] = React.useState<string | null>(null);
  const [slice, setSlice] = React.useState<number | null>(null);
  const [exploded, setExploded] = React.useState(false);
  const [roofLifted, setRoofLifted] = React.useState(false);
  const [spin, setSpin] = React.useState(false);
  const [street, setStreetState] = React.useState(readStreetPref);
  const toggleStreet = React.useCallback(() => {
    setStreetState((v) => {
      writeStreetPref(!v);
      return !v;
    });
  }, []);
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [listOpen, setListOpen] = React.useState(false);
  const [command, setCommand] = React.useState<CameraCommand>({ kind: "overview", nonce: 0 });
  const cam = React.useCallback((kind: CameraCommand["kind"], id?: string) => setCommand((c) => ({ kind, id, nonce: c.nonce + 1 })), []);

  const tooltip = React.useRef<HTMLDivElement>(null);
  const stage = React.useRef<HTMLDivElement>(null);
  const onPointer = React.useCallback((x: number, y: number) => {
    const el = tooltip.current;
    const box = stage.current;
    if (!el || !box) return;
    const flip = x > box.clientWidth - 260;
    el.style.transform = `translate(${flip ? x - 16 - el.offsetWidth : x + 16}px, ${Math.min(y + 16, box.clientHeight - el.offsetHeight - 8)}px)`;
  }, []);

  // the building the floor buttons talk about: the focused one, else the tallest (small / medium)
  const floorRef = React.useMemo(() => {
    if (large && !focusId) return null;
    const list = focusId ? layout.buildings.filter((b) => b.id === focusId) : layout.buildings;
    return [...list].sort((a, b) => b.floors.length - a.floors.length)[0] ?? null;
  }, [layout, large, focusId]);
  const floorButtons = floorRef?.floors ?? [];

  const focusBuilding = React.useCallback(
    (id: string) => {
      setFocusId(id);
      setSlice(null);
      setExploded(false);
      setSelectedId(null);
      cam("building", id);
    },
    [cam],
  );
  const backToCampus = React.useCallback(() => {
    setFocusId(null);
    setSlice(null);
    setExploded(false);
    setSelectedId(null);
    cam("overview");
  }, [cam]);
  const selectRoom = React.useCallback(
    (id: string) => {
      const r = roomMap.get(id);
      if (!r) return;
      if (large && focusId !== r.buildingId) {
        setFocusId(r.buildingId);
        setExploded(false);
      }
      // a sliced view hides upper floors: show the room's floor
      if (slice !== null) {
        const b = layout.buildings.find((x) => x.id === r.buildingId);
        const fi = b?.floors.findIndex((f) => f.rooms.some((s) => s.roomId === id)) ?? -1;
        if (fi > slice) setSlice(fi);
      }
      setSelectedId(id);
      setListOpen(false);
      cam("room", id);
    },
    [roomMap, large, focusId, slice, layout, cam],
  );
  const chooseFloor = React.useCallback(
    (i: number | null) => {
      setSlice(i);
      if (i === null) cam("iso");
      else cam("floor", String(i));
    },
    [cam],
  );
  const reset = React.useCallback(() => {
    setFocusId(null);
    setSlice(null);
    setExploded(false);
    setRoofLifted(false);
    setSpin(false);
    setSelectedId(null);
    cam("overview");
  }, [cam]);
  const toggleSplit = React.useCallback(() => {
    if (small) setRoofLifted((v) => !v);
    else {
      setExploded((v) => !v);
      cam("iso");
    }
  }, [small, cam]);

  // keyboard shortcuts (ignored while typing)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (t?.closest('[role="dialog"][aria-modal="true"]')) return;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") {
        if (selectedId) setSelectedId(null);
        else if (listOpen) setListOpen(false);
        else if (focusId) backToCampus();
        else return;
      } else if (/^[0-9]$/.test(k) && floorButtons.length) {
        const n = Number(k);
        if (n === 0) chooseFloor(null);
        else if (n <= floorButtons.length) chooseFloor(n - 1);
        else return;
      } else if (k === "x") toggleSplit();
      else if (k === "r") reset();
      else if (k === "i") cam("iso");
      else if (k === "f") cam("front");
      else if (k === "l") setListOpen((v) => !v);
      else if (k === "d") toggleStreet();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, listOpen, focusId, floorButtons.length, backToCampus, chooseFloor, toggleSplit, toggleStreet, reset, cam]);

  // legend counts follow what is on screen (the focused tòa, else every tòa)
  const visibleRooms = React.useMemo(() => (focusId ? rooms.filter((r) => r.buildingId === focusId) : rooms), [rooms, focusId]);
  const equipment = React.useMemo(() => {
    const all = visibleRooms.flatMap((r) => r.assets);
    return { any: all.length > 0, broken: all.some((a) => a.condition === "broken"), care: all.some((a) => a.condition === "needs_maintenance") };
  }, [visibleRooms]);
  const legend = React.useMemo(() => {
    if (lens === "status") return KIND_ORDER.map((k) => ({ key: k, label: ROOM_KIND[k].label, color: KIND_COLOR[mood][k], count: visibleRooms.filter((r) => r.kind === k).length, icon: <KindIcon kind={k} /> }));
    if (lens === "utility") return UTILITY_ORDER.map((u) => ({ key: u, label: UTILITY_STATE[u].label, color: UTILITY_COLOR[mood][u], count: visibleRooms.filter((r) => r.utility.state === u).length, icon: <UtilityIcon state={u} /> }));
    return PAYMENT_ORDER.map((s) => ({ key: s, label: PAYMENT_STATE[s].label, color: PAYMENT_COLOR[mood][s], count: visibleRooms.filter((r) => r.payment === s).length, icon: <PaymentIcon state={s} /> }));
  }, [lens, mood, visibleRooms]);

  if (layout.scale === "empty") {
    return (
      <EmptyState
        title="Chưa có phòng để dựng mô hình 3D"
        description="Thêm tòa nhà, tầng và phòng — mô hình sẽ tự dựng theo đúng số tầng, số phòng của khu trọ."
        action={
          emptyAction ?? (
            <Button asChild variant="primary">
              <Link href="/dashboard/buildings">
                <Building2 aria-hidden />
                Thêm tòa nhà
              </Link>
            </Button>
          )
        }
      />
    );
  }

  const fallback = (
    <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border-strong bg-surface-muted px-6 py-12 text-center">
      <Unplug className="size-8 text-muted-foreground-subtle" aria-hidden />
      <div>
        <p className="font-display text-lg font-bold text-primary">Trình duyệt này chưa hiển thị được mô hình 3D</p>
        <p className="mx-auto mt-1 max-w-md text-[15px] text-muted-foreground">WebGL đang tắt hoặc không được hỗ trợ. Sơ đồ phòng vẫn có đủ trạng thái và thao tác.</p>
      </div>
      <Button asChild variant="secondary">
        <Link href="/dashboard/rooms">Mở Sơ đồ phòng</Link>
      </Button>
    </div>
  );
  if (!webgl) return fallback;

  const hovered = hoveredId ? roomMap.get(hoveredId) : undefined;
  const selected = selectedId ? roomMap.get(selectedId) : undefined;
  const focused = focusId ? layout.buildings.find((b) => b.id === focusId) : undefined;
  // drawer (380 px) / list (320 px) on the right on wide screens, a bottom sheet (~58 %) on phones
  const panel = selected ? 380 : listOpen ? 320 : 0;
  const inset = { right: wide && panel ? panel + 12 : 0, bottomFraction: !wide && panel ? 0.5 : 0 };
  // on a phone the bottom sheet needs the room: the toolbar, floor buttons and legend step aside while it is open
  const chrome = wide || !selected;
  const summary = `Mô hình 3D: ${layout.buildings.length} tòa, ${layout.roomCount} phòng. Dùng danh sách phòng để chọn phòng bằng bàn phím.`;

  return (
    <div
      ref={stage}
      className={cn("relative isolate h-[72svh] min-h-[460px] overflow-hidden rounded-2xl border border-border md:h-[min(74vh,760px)]", hovered ? "cursor-pointer" : "cursor-grab active:cursor-grabbing")}
      data-testid="building-3d"
      data-scale={layout.scale}
    >
      <CanvasBoundary fallback={fallback}>
        <Building3DCanvas
          className="absolute! inset-0"
          label={summary}
          layout={layout}
          rooms={roomMap}
          stats={stats}
          mood={mood}
          lens={lens}
          focusId={focusId}
          slice={slice}
          exploded={exploded}
          roofLifted={roofLifted}
          autoRotate={spin}
          street={street}
          reducedMotion={reduced}
          matchIds={matchSet}
          hoveredId={hoveredId}
          selectedId={selectedId}
          command={command}
          inset={inset}
          onHover={setHoveredId}
          onPointer={onPointer}
          onSelect={selectRoom}
          onFocusBuilding={focusBuilding}
        />
      </CanvasBoundary>

      {/* toolbar */}
      <div className={cn("pointer-events-none absolute inset-x-3 top-3 z-10 flex-wrap items-start gap-2", chrome ? "flex" : "hidden")}>
        <Glass className="pointer-events-auto flex flex-wrap items-center gap-1 p-1">
          <Segmented
            size="sm"
            label="Lớp dữ liệu"
            value={lens}
            onChange={(v) => setLens(v as Lens)}
            items={[
              { value: "status", label: "Trạng thái" },
              { value: "payment", label: "Thanh toán" },
              { value: "utility", label: "Điện nước" },
            ]}
          />
          <span className="mx-0.5 hidden h-6 w-px bg-border sm:block" aria-hidden />
          <ToolButton icon={BoxIcon} label="Isometric" onClick={() => cam("iso")} shortcut="I" />
          <ToolButton icon={Square} label="Nhìn thẳng" onClick={() => cam("front")} shortcut="F" />
          {small ? (
            <ToolButton icon={Layers} label="Nhấc mái" pressed={roofLifted} onClick={toggleSplit} shortcut="X" />
          ) : (
            <ToolButton icon={Layers} label="Tách tầng" pressed={exploded} onClick={toggleSplit} disabled={large && !focusId} title={large && !focusId ? "Chọn một tòa để tách tầng" : undefined} shortcut="X" />
          )}
          <ToolButton icon={Car} label="Đường phố" pressed={street} onClick={toggleStreet} shortcut="D" />
          <ToolButton icon={RotateCcw} label="Đặt lại" onClick={reset} shortcut="R" />
          <ToolButton
            icon={Orbit}
            label="Tự xoay"
            pressed={spin && !reduced}
            onClick={() => setSpin((v) => !v)}
            disabled={reduced}
            title={reduced ? "Đã tắt vì đang bật Giảm hiệu ứng chuyển động" : "Tự xoay"}
          />
        </Glass>
        {focused ? (
          <Glass className="pointer-events-auto flex items-center gap-2 p-1 pr-3">
            <Button type="button" variant="secondary" size="sm" onClick={backToCampus} aria-keyshortcuts="Escape">
              <ArrowLeft aria-hidden />
              Quay lại toàn khu
            </Button>
            <span className="text-sm font-semibold text-primary">{focused.name}</span>
          </Glass>
        ) : large ? (
          <Glass className="pointer-events-auto hidden px-3 py-2 text-sm text-muted-foreground md:block">Bấm vào một tòa để xem từng phòng</Glass>
        ) : null}
      </div>

      {/* floor buttons — like the panel in a lift */}
      {floorButtons.length > 1 && chrome ? (
        <Glass className="absolute top-[7.5rem] left-3 z-10 flex max-w-[calc(100%-1.5rem)] gap-1 overflow-x-auto p-1 sm:top-20 md:top-1/2 md:max-h-[60%] md:-translate-y-1/2 md:flex-col md:overflow-y-auto" role="group" aria-label="Chọn tầng">
          <FloorChip active={slice === null} onClick={() => chooseFloor(null)} label="Tất cả" title="Tất cả tầng (0)" />
          {[...floorButtons]
            .map((f, i) => ({ f, i }))
            .reverse()
            .map(({ f, i }) => (
              <FloorChip key={f.id} active={slice === i} onClick={() => chooseFloor(i)} label={shortFloor(f.name)} title={`${f.name}${i < 9 ? ` (${i + 1})` : ""}`} />
            ))}
        </Glass>
      ) : null}

      {/* legend: text + colour + icon + count */}
      <Glass className={cn("absolute bottom-3 left-3 z-10 max-w-[calc(100%-1.5rem)] px-3 py-2 md:max-w-sm", !chrome && "hidden")}>
        <p className="sr-only">Chú thích {lens === "status" ? "trạng thái phòng" : lens === "utility" ? "điện nước tháng này" : "thanh toán tháng này"}</p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-medium">
          {legend.map((l) => (
            <li key={l.key} className="flex items-center gap-1.5">
              <span className="size-3 shrink-0 rounded-[4px] border border-border-strong" style={{ backgroundColor: l.color }} aria-hidden />
              {l.icon}
              <span>{l.label}</span>
              <span className="tabular-nums text-muted-foreground-subtle">{l.count}</span>
            </li>
          ))}
        </ul>
        {(slice !== null || exploded || roofLifted) && (wide || slice !== null) ? (
          <p className="mt-1 text-[12px] text-muted-foreground-subtle">
            Mỗi hình người là một người đang ở (tối đa {MAX_FIGURES}). 
            {equipment.any ? " Đồ đạc lấy từ thiết bị đã nhập, vị trí chỉ tương đối." : " Chưa nhập thiết bị nên phòng để trống: bấm vào phòng để thêm."}
            {equipment.broken ? " Dấu ! đỏ: hỏng." : ""}
            {equipment.care ? " Bi vàng: cần bảo trì." : ""}
          </p>
        ) : null}
      </Glass>

      <div className="absolute right-3 bottom-3 z-10">
        <Button type="button" variant="secondary" size="sm" onClick={() => setListOpen((v) => !v)} aria-expanded={listOpen} aria-controls="room-3d-list" aria-keyshortcuts="L" className="surface-glass">
          <List aria-hidden />
          Danh sách phòng
        </Button>
      </div>

      {/* hover tooltip (positioned by onPointer, no re-render per mouse move) */}
      <div ref={tooltip} className={cn("pointer-events-none absolute top-0 left-0 z-20 w-56 transition-opacity duration-150", hovered ? "opacity-100" : "opacity-0")} aria-hidden>
        {hovered ? <Tooltip room={hovered} lens={lens} buildingName={buildingById.get(hovered.buildingId)?.name ?? ""} campus={large && focusId !== hovered.buildingId} /> : null}
      </div>

      {listOpen ? <RoomList layout={layout} rooms={roomMap} matchSet={matchSet} lens={lens} onPick={selectRoom} onClose={() => setListOpen(false)} /> : null}
      {selected ? (
        <RoomDrawer
          room={selected}
          buildingName={buildingById.get(selected.buildingId)?.name ?? ""}
          floorName={selected.floorId ? (floorName.get(selected.floorId) ?? "Chưa xếp tầng") : "Chưa xếp tầng"}
          canManage={canManage}
          onClose={() => setSelectedId(null)}
        />
      ) : null}
    </div>
  );
}

function FloorChip({ active, onClick, label, title }: { active: boolean; onClick: () => void; label: string; title: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={cn(
        "motion-press min-h-9 min-w-12 shrink-0 rounded-xl px-2.5 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        active ? "bg-secondary text-on-strong shadow-card" : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

function Tooltip({ room, lens, buildingName, campus }: { room: Room3D; lens: Lens; buildingName: string; campus: boolean }) {
  const kind = ROOM_KIND[room.kind];
  const pay = PAYMENT_STATE[room.payment];
  return (
    <Glass className="px-3 py-2.5 text-[13px]">
      <p className="flex items-baseline justify-between gap-2">
        <span className="font-display text-base font-bold text-primary">{roomLabel(room.code)}</span>
        <span className="truncate text-muted-foreground-subtle">{buildingName}</span>
      </p>
      <p className="mt-1 flex items-center gap-1.5 font-semibold">
        <KindIcon kind={room.kind} />
        {kind.label}
      </p>
      {lens === "payment" || room.payment === "overdue" ? (
        <p className="mt-0.5 flex items-center gap-1.5">
          <PaymentIcon state={room.payment} />
          {pay.label}
        </p>
      ) : null}
      {lens === "utility" ? (
        <>
          <p className="mt-0.5 flex items-center gap-1.5">
            <UtilityIcon state={room.utility.state} />
            {UTILITY_STATE[room.utility.state].label}
          </p>
          {room.utility.electricity || room.utility.water ? (
            <p className="mt-0.5 flex flex-col tabular-nums">
              <MeterLine label="Điện" unit="kWh" meter={room.utility.electricity} />
              <MeterLine label="Nước" unit="m³" meter={room.utility.water} />
            </p>
          ) : null}
        </>
      ) : null}
      <p className="mt-1 tabular-nums text-muted-foreground">{formatVND(room.rent)}/tháng</p>
      <p className="mt-0.5 text-muted-foreground">{equipmentText(room.assets)}</p>
      {campus ? <p className="mt-1 text-secondary">Bấm để xem tòa này</p> : null}
    </Glass>
  );
}

// ───────────────────────── room list (accessible path to every room) ─────────────────────────
function RoomList({
  layout,
  rooms,
  matchSet,
  lens,
  onPick,
  onClose,
}: {
  layout: ReturnType<typeof computeBuildingLayout>;
  rooms: ReadonlyMap<string, Room3D>;
  matchSet: ReadonlySet<string> | null;
  lens: Lens;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const heading = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => heading.current?.focus(), []);
  return (
    <Glass id="room-3d-list" role="region" aria-labelledby="room-3d-list-title" className="absolute inset-x-3 bottom-3 z-30 flex max-h-[56%] animate-fade-up flex-col md:inset-x-auto md:top-3 md:right-3 md:bottom-16 md:max-h-none md:w-80">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h3 id="room-3d-list-title" ref={heading} tabIndex={-1} className="font-display text-base font-bold text-primary outline-none">
          Danh sách phòng
        </h3>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Đóng danh sách phòng">
          <X aria-hidden />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {layout.buildings.map((b) => (
          <section key={b.id} aria-label={b.name} className="mb-2">
            <p className="px-2 pt-1 pb-1 text-[13px] font-bold text-primary">{b.name}</p>
            {[...b.floors].reverse().map((f) => (
              <div key={f.id} className="mb-1">
                <p className="px-2 text-xs font-semibold text-muted-foreground-subtle">{f.name}</p>
                <ul className="grid grid-cols-3 gap-1 p-1">
                  {f.rooms.map((s) => {
                    const r = rooms.get(s.roomId);
                    if (!r) return null;
                    const dim = matchSet && !matchSet.has(r.id);
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          onClick={() => onPick(r.id)}
                          className={cn(
                            "motion-press flex w-full items-center gap-1 rounded-lg border px-2 py-1.5 text-left text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                            ROOM_KIND[r.kind].tile,
                            dim && "opacity-45",
                          )}
                          aria-label={`${roomLabel(r.code)}, ${ROOM_KIND[r.kind].label}, ${PAYMENT_STATE[r.payment].label}${lens === "utility" ? `, điện nước: ${UTILITY_STATE[r.utility.state].label}` : ""}, ${equipmentText(r.assets)}`}
                        >
                          <KindIcon kind={r.kind} className="size-3" />
                          <span className="truncate">{r.code}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground-subtle">
        Phím tắt: 0–9 chọn tầng · X tách tầng · I/F góc nhìn · R đặt lại · Esc đóng
      </p>
    </Glass>
  );
}

// ───────────────────────── room drawer ─────────────────────────
function Row({ icon: Icon, label, children }: { icon?: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="flex items-center gap-2 text-muted-foreground">
        {Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null}
        {label}
      </dt>
      <dd className="text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** Handover equipment of the selected room, loaded when the drawer opens (the model only carries name, quantity and condition). */
function DrawerAssets({ roomId, roomCode, canManage }: { roomId: string; roomCode: string; canManage: boolean }) {
  const [state, setState] = React.useState<{ assets: RoomAsset[]; available: boolean } | { error: string } | null>(null);
  React.useEffect(() => {
    let live = true;
    void safeAction(listRoomAssetsAction({ roomId })).then((r) => {
      if (live) setState(r.ok ? r.data : { error: r.error.message });
    });
    return () => {
      live = false;
    };
  }, [roomId]);
  return (
    <section className="mt-3 rounded-2xl border border-border bg-surface/70 p-4" aria-label="Thiết bị bàn giao" aria-busy={state === null}>
      {state === null ? (
        <div className="grid gap-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : "error" in state ? (
        <p className="text-sm text-muted-foreground-subtle">Thiết bị bàn giao: {state.error}</p>
      ) : (
        <RoomAssetsPanel compact roomId={roomId} roomCode={roomCode} initial={state.assets} available={state.available} canManage={canManage} canInspect={canManage} />
      )}
    </section>
  );
}

function RoomDrawer({ room, buildingName, floorName, canManage, onClose }: { room: Room3D; buildingName: string; floorName: string; canManage: boolean; onClose: () => void }) {
  const heading = React.useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  React.useEffect(() => heading.current?.focus(), [room.id]);
  const pay = PAYMENT_STATE[room.payment];
  const inv = room.invoice;
  const utilitiesHref = `/dashboard/utilities?${new URLSearchParams({ building: room.buildingId, floor: floorName }).toString()}`;
  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="room-3d-title"
      className="surface-glass absolute inset-x-0 bottom-0 z-30 flex max-h-[50%] animate-fade-up flex-col rounded-t-3xl border shadow-lift md:inset-y-3 md:right-3 md:left-auto md:max-h-none md:w-[380px] md:rounded-2xl"
    >
      <header className="flex items-start justify-between gap-3 border-b border-border px-5 pt-4 pb-3">
        <div className="min-w-0">
          <p className="truncate text-[13px] text-muted-foreground-subtle">
            {buildingName} · {floorName}
          </p>
          <h3 id="room-3d-title" ref={heading} tabIndex={-1} className="font-display text-2xl font-bold text-primary outline-none">
            {roomLabel(room.code)}
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5" aria-live="polite">
            <RoomStatusBadge status={room.status} />
            {room.kind === "debt" ? (
              <Badge tone="warning">
                <KindIcon kind="debt" />
                Còn nợ
              </Badge>
            ) : null}
            {room.payment !== "none" ? (
              <Badge tone={pay.tone}>
                <PaymentIcon state={room.payment} />
                {pay.label}
              </Badge>
            ) : null}
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label="Đóng thông tin phòng" aria-keyshortcuts="Escape">
          <X aria-hidden />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        <dl className="divide-y divide-border text-[15px]">
          <Row icon={Users} label="Người thuê">
            {room.tenantName ?? <span className="font-normal text-muted-foreground-subtle">Chưa có người thuê</span>}
          </Row>
          <Row label="Số người">
            {room.occupantCount}/{room.maxOccupants}
          </Row>
          {room.areaM2 ? <Row label="Diện tích">{room.areaM2} m²</Row> : null}
          <Row label="Giá thuê">{formatVND(room.rent)}</Row>
          <Row label="Tiền cọc">{formatVND(room.deposit)}</Row>
          <Row label="Hợp đồng đến">{room.contractEndDate ? formatDate(room.contractEndDate) : "—"}</Row>
          <Row label="Còn nợ">{room.outstanding > 0 ? <span className="text-danger-strong">{formatVND(room.outstanding)}</span> : "—"}</Row>
        </dl>

        <section className="mt-4 rounded-2xl border border-border bg-surface/70 p-4" aria-labelledby="room-3d-invoice">
          <h4 id="room-3d-invoice" className="flex items-center gap-2 text-sm font-bold text-primary">
            <ReceiptText className="size-4" aria-hidden />
            Hóa đơn gần nhất
          </h4>
          {inv ? (
            <div className="mt-2 text-[15px]">
              <p className="flex items-center justify-between gap-2">
                <span className="font-semibold">Kỳ {formatPeriod(inv.period)}</span>
                <Badge tone={inv.tone}>
                  <StatusIcon tone={inv.tone} />
                  {inv.label}
                </Badge>
              </p>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm tabular-nums">
                <dt className="text-muted-foreground">Tổng tiền</dt>
                <dd className="text-right font-semibold">{formatVND(inv.total)}</dd>
                <dt className="text-muted-foreground">Đã thu</dt>
                <dd className="text-right font-semibold">{formatVND(inv.paid)}</dd>
                {inv.dueDate ? (
                  <>
                    <dt className="text-muted-foreground">Hạn đóng</dt>
                    <dd className="text-right">{formatDate(inv.dueDate)}</dd>
                  </>
                ) : null}
              </dl>
              <Link href={`/dashboard/invoices/${inv.id}`} className="mt-2 inline-block text-sm font-semibold text-secondary hover:underline">
                Xem hóa đơn {inv.no}
              </Link>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{room.payment === "unbilled" ? "Chưa lập hóa đơn tháng này." : "Chưa có hóa đơn."}</p>
          )}
        </section>

        <DrawerAssets key={room.id} roomId={room.id} roomCode={room.code} canManage={canManage} />

        {room.utility.state !== "none" ? (
          <section className="mt-3 rounded-2xl border border-border bg-surface/70 p-4" aria-labelledby="room-3d-utility">
            <h4 id="room-3d-utility" className="flex items-center justify-between gap-2 text-sm font-bold text-primary">
              <span className="flex items-center gap-2">
                <Zap className="size-4" aria-hidden />
                Điện nước tháng này
              </span>
              <Badge tone={UTILITY_STATE[room.utility.state].tone}>
                <UtilityIcon state={room.utility.state} />
                {UTILITY_STATE[room.utility.state].label}
              </Badge>
            </h4>
            <ul className="mt-2 grid gap-1 text-sm font-semibold tabular-nums">
              {(
                [
                  ["Điện", "kWh", room.utility.electricity],
                  ["Nước", "m³", room.utility.water],
                ] as const
              ).map(([label, unit, meter]) => (
                <li key={label} className="grid gap-0.5">
                  <MeterLine label={label} unit={unit} meter={meter} />
                  {meter?.note ? <span className="text-[13px] font-normal text-warning-strong">{meter.note}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Link href={utilitiesHref} className="mt-3 flex items-center gap-2 rounded-2xl border border-border bg-surface/70 px-4 py-3 text-sm font-semibold text-secondary hover:bg-surface">
          <Zap className="size-4" aria-hidden />
          Chỉ số điện nước của tầng này
        </Link>
        {canManage ? (
          <div className="mt-3 flex justify-end">
            {/* deleted / archived rooms leave the model: close the drawer and reload the scene's data */}
            <RoomLifecycleButton
              roomId={room.id}
              roomCode={room.code}
              archived={false}
              variant="outline"
              size="sm"
              onDone={() => {
                onClose();
                router.refresh();
              }}
            />
          </div>
        ) : null}
      </div>

      <footer className="flex flex-wrap gap-2 border-t border-border px-5 py-3">
        <Button asChild variant="primary" size="md" className="flex-1">
          <Link href={`/dashboard/rooms/${room.id}`}>
            <Eye aria-hidden />
            Xem chi tiết
          </Link>
        </Button>
        {canManage ? <RoomQrButton roomId={room.id} roomCode={room.code} buildingName={buildingName} /> : null}
      </footer>
    </aside>
  );
}
