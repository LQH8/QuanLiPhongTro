"use client";

import * as React from "react";
import { CircleCheck, CircleDashed, Clock, Lock, PenLine, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { detectUsageAnomaly, formatNumber, UTILITY_LABEL, type UsageAnomaly } from "@smarthost/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MeterIcon } from "@/components/forms/billing-forms";
import { safeAction } from "@/lib/safe-action";
import { recordUtilityReadingAction } from "@/lib/server/owner-actions";
import { cn } from "@/lib/utils";

export type UType = "electricity" | "water";

export interface MeterCell {
  /** the latest earlier reading = this period's old value; null = none on record (typed next to the new one) */
  previousValue: number | null;
  /** last period's consumption (anomaly fallback reference) */
  previousUsage?: number;
  /** the meter's usual usage over the last periods (preferred anomaly reference) */
  baselineUsage?: number;
  saved?: { value: number; previousValue: number; usage: number; confirmed: boolean; meterReset: boolean };
}

export interface MeterTableRow {
  id: string;
  code: string;
  tenant: string | null;
  place: string;
  occupied: boolean;
  meters: Partial<Record<UType, MeterCell>>;
}

/*
 * Draft store: typed-but-unsaved readings live in sessionStorage per period, so switching filters, views or
 * reloading never silently drops what was typed. useSyncExternalStore keeps SSR (empty) and client in sync.
 */
type Drafts = Record<string, string>;
const EMPTY: Drafts = {};
const listeners = new Set<() => void>();
let cache: { key: string; value: Drafts } | null = null;

function readDrafts(key: string): Drafts {
  if (cache?.key === key) return cache.value;
  let value: Drafts = EMPTY;
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (parsed && typeof parsed === "object") {
      value = Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string"));
    }
  } catch {
    value = EMPTY;
  }
  cache = { key, value };
  return value;
}

function writeDrafts(key: string, next: Drafts) {
  cache = { key, value: next };
  try {
    if (Object.keys(next).length) sessionStorage.setItem(key, JSON.stringify(next));
    else sessionStorage.removeItem(key);
  } catch {
    /* storage full / disabled: drafts still live in memory for this page */
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const keyOf = (roomId: string, t: UType) => `${roomId}:${t}`;
/** the old value typed for a meter never read before */
const oldKeyOf = (roomId: string, t: UType) => `${roomId}:${t}:old`;

/** "2.815", "2815", "12,5" → number; "" → null; anything else → NaN. */
export function parseReading(raw: string): number | null {
  let s = raw.trim().replace(/\s/g, "");
  if (s === "") return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

const fmt = formatNumber;

interface CellCheck {
  value: number | null;
  error: string | null;
  usage: number | null;
  anomaly: UsageAnomaly | null;
}

function checkDraft(raw: string | undefined, cell: MeterCell, t: UType, occupied: boolean): CellCheck {
  const value = raw === undefined ? null : parseReading(raw);
  if (value === null) return { value: null, error: null, usage: null, anomaly: null };
  if (cell.previousValue === null) return { value: null, error: "Nhập thêm số cũ", usage: null, anomaly: null };
  if (Number.isNaN(cell.previousValue)) return { value: null, error: "Số cũ không hợp lệ", usage: null, anomaly: null };
  if (Number.isNaN(value)) return { value: null, error: "Số không hợp lệ", usage: null, anomaly: null };
  if (value < cell.previousValue) return { value, error: `Nhỏ hơn số cũ ${fmt(cell.previousValue)}`, usage: null, anomaly: null };
  const anomaly = detectUsageAnomaly({ utilityType: t, previousValue: cell.previousValue, currentValue: value, previousUsage: cell.previousUsage, baselineUsage: cell.baselineUsage, occupied });
  return { value, error: null, usage: value - cell.previousValue, anomaly };
}

/** A meter never read before takes the old value typed in the same cell. */
const withOld = (cell: MeterCell, old: string | undefined): MeterCell => (cell.previousValue === null ? { ...cell, previousValue: parseReading(old ?? "") } : cell);

/**
 * Spreadsheet-style meter entry for many rooms. Enter / ↓ → same meter, next room; Shift+Enter / ↑ → previous;
 * past the last room Enter lands on the save button. Nothing is sent per keystroke: one "Lưu" submits every valid
 * typed reading (same server action as the card view) and ends with ONE summary toast.
 */
export function MeterTable({ rows, shownIds, types, period }: { rows: MeterTableRow[]; shownIds: string[]; types: UType[]; period: string }) {
  const storeKey = `homi:meter-draft:${period}`;
  const drafts = React.useSyncExternalStore(
    subscribe,
    () => readDrafts(storeKey),
    () => EMPTY,
  );
  const tableRef = React.useRef<HTMLTableElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const [saving, startSaving] = React.useTransition();

  const byId = React.useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const shown = React.useMemo(() => shownIds.map((id) => byId.get(id)).filter((r): r is MeterTableRow => Boolean(r)), [shownIds, byId]);

  // Drafts that still point at an unsaved meter of a known room (a meter saved elsewhere drops its draft).
  const pending = Object.entries(drafts).flatMap(([k, raw]) => {
    const [roomId, t, old] = k.split(":") as [string, UType, string | undefined];
    const row = byId.get(roomId);
    const stored = row?.meters[t];
    if (old || !row || !stored || stored.saved || raw.trim() === "") return [];
    const cell = withOld(stored, drafts[oldKeyOf(roomId, t)]);
    return [{ key: k, row, t, previousValue: cell.previousValue, check: checkDraft(raw, cell, t, row.occupied) }];
  });
  const valid = pending.filter((p) => p.check.value !== null && !p.check.error);
  const invalid = pending.length - valid.length;
  const hidden = pending.filter((p) => !shownIds.includes(p.row.id)).length;

  React.useEffect(() => {
    if (!pending.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending.length]);

  const setDraft = (k: string, v: string) => {
    const next = { ...readDrafts(storeKey) };
    if (v === "") delete next[k];
    else next[k] = v;
    writeDrafts(storeKey, next);
  };

  const move = (from: HTMLInputElement, step: 1 | -1) => {
    const col = Array.from(tableRef.current?.querySelectorAll<HTMLInputElement>(`input[data-col="${from.dataset.col}"]`) ?? []);
    const next = col[col.indexOf(from) + step];
    if (next) {
      next.focus();
      next.select();
    } else if (step === 1) barRef.current?.querySelector<HTMLButtonElement>("[data-meter-save]")?.focus();
  };

  const save = () =>
    startSaving(async () => {
      const done: string[] = [];
      const failed: string[] = [];
      for (const p of valid) {
        const result = await safeAction(recordUtilityReadingAction({
          roomId: p.row.id,
          utilityType: p.t,
          period,
          previousValue: p.previousValue,
          currentValue: p.check.value,
          meterReset: false,
          source: "manual",
        }));
        if (result.ok) {
          done.push(p.key);
          continue;
        }
        if (result.error.code === "DEMO_READ_ONLY" || result.error.code === "NOT_CONFIGURED") {
          // Every other row would get the same answer: stop, keep the typed values, say it once.
          toast.warning(`${result.error.message} ${valid.length} chỉ số đã nhập vẫn được giữ trên trang.`);
          return;
        }
        failed.push(`${p.row.code} ${UTILITY_LABEL[p.t].label.toLowerCase()}: ${result.error.message}`);
      }
      if (done.length) {
        const next = { ...readDrafts(storeKey) };
        for (const k of done) {
          delete next[k];
          delete next[`${k}:old`];
        }
        writeDrafts(storeKey, next);
      }
      if (failed.length) toast.error(`Đã lưu ${done.length}/${valid.length} chỉ số. Chưa lưu: ${failed.slice(0, 3).join("; ")}${failed.length > 3 ? "…" : ""}`);
      else toast.success(`Đã lưu ${done.length} chỉ số`);
    });

  const rowState = (row: MeterTableRow) => {
    const cells = types.map((t) => row.meters[t]).filter((c): c is MeterCell => Boolean(c));
    if (cells.length && cells.every((c) => c.saved?.confirmed)) return { tone: "success" as const, icon: CircleCheck, label: "Đã xác nhận" };
    if (cells.length && cells.every((c) => c.saved)) return { tone: "info" as const, icon: Clock, label: "Chờ duyệt" };
    if (types.some((t) => drafts[keyOf(row.id, t)] || (row.meters[t]?.previousValue === null && drafts[oldKeyOf(row.id, t)]))) return { tone: "warning" as const, icon: PenLine, label: "Đang nhập" };
    return { tone: "neutral" as const, icon: CircleDashed, label: "Chưa ghi" };
  };

  return (
    <div>
      <div className="overflow-x-auto">
        <table ref={tableRef} className="w-full border-collapse text-left text-[15px]">
          <caption className="sr-only">Bảng ghi chỉ số điện nước — Enter để sang phòng kế tiếp</caption>
          <thead>
            <tr className="border-b border-border text-[13px] font-semibold text-muted-foreground-subtle">
              <th scope="col" className="py-2.5 pl-3 pr-1 sm:px-4">Phòng</th>
              <th scope="col" className="hidden px-3 py-2.5 md:table-cell">Tòa · Tầng</th>
              {types.map((t) => (
                <th key={t} scope="col" className="px-2 py-2.5 sm:px-3">
                  <span className="inline-flex items-center gap-1.5">
                    <MeterIcon type={t} />
                    {UTILITY_LABEL[t].label} <span className="hidden font-normal sm:inline">({UTILITY_LABEL[t].unit})</span>
                  </span>
                </th>
              ))}
              <th scope="col" className="hidden px-3 py-2.5 md:table-cell">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const st = rowState(row);
              return (
                <tr key={row.id} className="border-b border-border align-top last:border-b-0 focus-within:bg-brand-soft/40">
                  <th scope="row" className="py-2.5 pl-3 pr-1 font-normal sm:px-4">
                    <span className="flex items-center gap-1 font-bold text-foreground">
                      {row.code}
                      {/* phones: the state as an icon (its word is in the accessible name); md+: the Trạng thái column */}
                      <span className="md:hidden">
                        <StateIcon {...st} />
                      </span>
                    </span>
                    <span className="block max-w-20 truncate text-[13px] text-muted-foreground-subtle sm:max-w-36">{row.tenant ?? "Không có khách"}</span>
                  </th>
                  <td className="hidden px-3 py-2.5 text-[13px] text-muted-foreground-subtle md:table-cell">{row.place}</td>
                  {types.map((t) => {
                    const cell = row.meters[t];
                    if (!cell) return <td key={t} className="px-2 py-2.5 text-muted-foreground-subtle sm:px-3">—</td>;
                    return (
                      <td key={t} className="px-1.5 py-2.5 sm:px-3">
                        {cell.saved ? (
                          <SavedCell cell={cell} t={t} occupied={row.occupied} />
                        ) : cell.previousValue === null ? (
                          <FirstCell
                            row={row}
                            t={t}
                            cell={cell}
                            old={drafts[oldKeyOf(row.id, t)] ?? ""}
                            raw={drafts[keyOf(row.id, t)] ?? ""}
                            onOld={(v) => setDraft(oldKeyOf(row.id, t), v)}
                            onChange={(v) => setDraft(keyOf(row.id, t), v)}
                            onMove={move}
                          />
                        ) : (
                          <DraftCell
                            row={row}
                            t={t}
                            cell={{ ...cell, previousValue: cell.previousValue }}
                            raw={drafts[keyOf(row.id, t)] ?? ""}
                            onChange={(v) => setDraft(keyOf(row.id, t), v)}
                            onMove={move}
                          />
                        )}
                      </td>
                    );
                  })}
                  <td className="hidden px-3 py-2.5 md:table-cell">
                    <StateBadge {...st} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Save bar: sticky above the mobile bottom tabs, at the card's foot on desktop. */}
      <div
        ref={barRef}
        className={cn(
          "sticky bottom-20 z-20 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur lg:bottom-0",
          !pending.length && "hidden",
        )}
        role="region"
        aria-label="Lưu chỉ số đã nhập"
      >
        <p className="text-[13px] text-muted-foreground-subtle" aria-live="polite">
          <strong className="text-[15px] text-foreground">{pending.length} chỉ số đã nhập</strong>
          {invalid ? <span className="text-danger-strong"> · {invalid} cần sửa</span> : null}
          {hidden ? ` · ${hidden} đang bị ẩn bởi bộ lọc` : null}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => writeDrafts(storeKey, {})}>
            Xóa số đã nhập
          </Button>
          <Button data-meter-save="" type="button" size="sm" loading={saving} disabled={!valid.length} onClick={save}>
            Lưu {valid.length} chỉ số
          </Button>
        </div>
      </div>
    </div>
  );
}

function StateBadge({ tone, icon: Icon, label }: { tone: "success" | "info" | "warning" | "neutral"; icon: React.ComponentType<{ className?: string }>; label: string }) {
  return (
    <Badge tone={tone}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label}
    </Badge>
  );
}

const STATE_ICON_TONE = { success: "text-success-strong", info: "text-info-strong", warning: "text-warning-strong", neutral: "text-muted-foreground-subtle" } as const;

function StateIcon({ tone, icon: Icon, label }: { tone: keyof typeof STATE_ICON_TONE; icon: React.ComponentType<{ className?: string }>; label: string }) {
  return (
    <span className={STATE_ICON_TONE[tone]} title={label}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function Note({ anomaly, error, children }: { anomaly?: UsageAnomaly | null; error?: string | null; children?: React.ReactNode }) {
  if (error) {
    return (
      <span className="mt-1 flex items-start gap-1 text-[13px] font-medium text-danger-strong">
        <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
        {error}
      </span>
    );
  }
  return (
    <>
      <span className="mt-1 block text-[13px] text-muted-foreground-subtle">{children}</span>
      {anomaly ? (
        <span className="mt-0.5 flex items-start gap-1 text-[13px] font-semibold text-warning-strong">
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          {anomaly.message}
        </span>
      ) : null}
    </>
  );
}

function DraftCell({
  row,
  t,
  cell,
  raw,
  onChange,
  onMove,
}: {
  row: MeterTableRow;
  t: UType;
  cell: MeterCell & { previousValue: number };
  raw: string;
  onChange: (v: string) => void;
  onMove: (from: HTMLInputElement, step: 1 | -1) => void;
}) {
  const c = checkDraft(raw, cell, t, row.occupied);
  const id = `mt-${row.id}-${t}`;
  const label = UTILITY_LABEL[t];
  return (
    <div className="min-w-24 sm:min-w-28">
      <MeterInput
        id={id}
        col={t}
        value={raw}
        placeholder={fmt(cell.previousValue)}
        label={`Chỉ số ${label.label.toLowerCase()} mới phòng ${row.code}`}
        tone={c.error ? "error" : c.anomaly ? "warning" : undefined}
        onChange={onChange}
        onMove={onMove}
      />
      <span id={`${id}-note`} className="block">
        <Note anomaly={c.anomaly} error={c.error}>
          {/* phones: the old value is the field's ghost text; the line then only needs the usage */}
          <span className={cn(c.usage !== null && "hidden sm:inline")}>
            Cũ <strong className="font-semibold tabular-nums text-foreground">{fmt(cell.previousValue)}</strong>
          </span>
          {c.usage !== null ? (
            <>
              <span className="hidden sm:inline"> · </span>Dùng <strong className="font-semibold tabular-nums text-foreground">{fmt(c.usage)}</strong> {label.unit}
            </>
          ) : null}
        </Note>
      </span>
    </div>
  );
}

function MeterInput({
  id,
  col,
  value,
  placeholder,
  label,
  tone,
  className,
  onChange,
  onMove,
}: {
  id: string;
  /** inputs with the same `col` are one column for Enter / arrow keys */
  col: string;
  value: string;
  placeholder: string;
  label: string;
  tone?: "error" | "warning";
  className?: string;
  onChange: (v: string) => void;
  onMove: (from: HTMLInputElement, step: 1 | -1) => void;
}) {
  return (
    <input
      id={id}
      data-col={col}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={value}
      placeholder={placeholder}
      aria-label={label}
      aria-invalid={tone === "error" ? true : undefined}
      aria-describedby={`${id}-note`}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          onMove(e.currentTarget, e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey) ? -1 : 1);
        }
      }}
      className={cn(
        // editable = a bordered field; in dark mode a recessed well (bg-background) with a lighter edge, so it never melts into the row
        "h-10 w-full rounded-lg border border-border-strong bg-surface px-2.5 text-[17px] font-semibold tabular-nums text-foreground outline-none transition-colors dark:border-muted-foreground/60 dark:bg-background",
        "placeholder:font-normal placeholder:text-muted-foreground/50 focus-visible:border-secondary focus-visible:ring-2 focus-visible:ring-ring/40",
        tone === "error" && "border-danger bg-danger-soft",
        tone === "warning" && "border-warning bg-warning-soft",
        className,
      )}
    />
  );
}

/** First reading ever of a meter: the old and the new value are both typed here, so a new building is one pass down the table. */
function FirstCell({
  row,
  t,
  cell,
  old,
  raw,
  onOld,
  onChange,
  onMove,
}: {
  row: MeterTableRow;
  t: UType;
  cell: MeterCell;
  old: string;
  raw: string;
  onOld: (v: string) => void;
  onChange: (v: string) => void;
  onMove: (from: HTMLInputElement, step: 1 | -1) => void;
}) {
  const c = checkDraft(raw, withOld(cell, old), t, row.occupied);
  const id = `mt-${row.id}-${t}`;
  const { label, unit } = UTILITY_LABEL[t];
  const name = label.toLowerCase();
  const badOld = Number.isNaN(parseReading(old)) || (raw.trim() !== "" && old.trim() === "");
  return (
    <div className="grid min-w-24 gap-1.5 sm:min-w-28">
      <MeterInput id={`${id}-old`} col={`${t}-old`} value={old} placeholder="Số cũ" label={`Chỉ số ${name} cũ phòng ${row.code}`} tone={badOld ? "error" : undefined} onChange={onOld} onMove={onMove} />
      <MeterInput id={id} col={t} value={raw} placeholder="Số mới" label={`Chỉ số ${name} mới phòng ${row.code}`} tone={c.error && !badOld ? "error" : undefined} onChange={onChange} onMove={onMove} />
      <span id={`${id}-note`} className="-mt-1 block">
        <span id={`${id}-old-note`}>
          <Note anomaly={c.anomaly} error={c.error}>
            {c.usage === null ? "Lần đầu ghi" : <>Dùng <strong className="font-semibold tabular-nums text-foreground">{fmt(c.usage)}</strong> {unit}</>}
          </Note>
        </span>
      </span>
    </div>
  );
}

function SavedCell({ cell, t, occupied }: { cell: MeterCell; t: UType; occupied: boolean }) {
  const s = cell.saved!;
  const anomaly = detectUsageAnomaly({
    utilityType: t,
    previousValue: s.previousValue,
    currentValue: s.value,
    previousUsage: cell.previousUsage,
    baselineUsage: cell.baselineUsage,
    occupied,
    meterReset: s.meterReset,
  });
  return (
    <div className="min-w-24 sm:min-w-28">
      {/* saved = plain text + lock (confirmed) / clock (waits for approval): it must not look like an input you could type into */}
      <span className={cn("flex h-10 items-center gap-1.5 text-[17px] font-semibold tabular-nums", anomaly && "text-warning-strong")}>
        {fmt(s.value)}
        {s.confirmed ? (
          <Lock className="size-3.5 shrink-0 text-success-strong" aria-hidden />
        ) : (
          <Clock className="size-3.5 shrink-0 text-info-strong" aria-hidden />
        )}
        <span className="sr-only">{s.confirmed ? " (đã xác nhận, đã khóa)" : " (đã ghi, chờ duyệt)"}</span>
      </span>
      <Note anomaly={anomaly}>
        <span className="hidden sm:inline">
          Cũ <span className="tabular-nums">{fmt(s.previousValue)}</span> ·{" "}
        </span>
        Dùng <strong className="font-semibold tabular-nums text-foreground">{fmt(s.usage)}</strong> {UTILITY_LABEL[t].unit}
      </Note>
    </div>
  );
}
