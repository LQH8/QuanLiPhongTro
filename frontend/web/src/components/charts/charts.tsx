"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useState } from "react";
import { duration } from "@smarthost/config";
import { formatPeriodShort, formatVND } from "@smarthost/shared";
import { prefersReducedMotion } from "@/lib/motion";
import { formatPercent } from "@/lib/utils";

/** Bars grow from the baseline / the area draws in (700 ms, ease-out) — off under reduced motion. */
function useChartAnimation() {
  const [active] = useState(() => typeof window !== "undefined" && !prefersReducedMotion());
  return { isAnimationActive: active, animationDuration: duration.fill, animationEasing: "ease-out" as const };
}

/** Short money labels for chart axes: "500 k", "50 tr", "1,2 tỷ" (full amounts live in the tooltip). */
export function formatAxisVND(value: number): string {
  const v = Math.abs(value);
  const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  if (v >= 1e9) return `${fmt(value / 1e9)} tỷ`;
  if (v >= 1e6) return `${fmt(value / 1e6)} tr`;
  if (v >= 1e3) return `${fmt(value / 1e3)} k`;
  return fmt(value);
}

const axis = { fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "inherit" };
const tooltipStyle = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 14, fontSize: 13, boxShadow: "0 12px 32px -12px rgb(var(--shadow-color) / 0.25)" },
  labelStyle: { color: "var(--foreground)", fontWeight: 600 },
};

export function RevenueChart({ data, height = 280 }: { data: Array<{ period: string; invoicedAmount: number; collectedAmount: number }>; height?: number }) {
  const anim = useChartAnimation();
  return (
    <figure aria-label="Biểu đồ doanh thu theo tháng">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={4}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="period" tickFormatter={formatPeriodShort} tick={axis} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={formatAxisVND} tick={axis} axisLine={false} tickLine={false} width={56} />
          <Tooltip
            {...tooltipStyle}
            cursor={{ fill: "var(--surface-muted)" }}
            labelFormatter={(l) => formatPeriodShort(String(l))}
            formatter={(value, name) => [formatVND(Number(value)), name === "invoicedAmount" ? "Phát sinh" : "Đã thu"]}
          />
          {/* legend TEXT uses the muted token (AA); the swatch keeps the series colour */}
          <Legend
            formatter={(v) => <span style={{ color: "var(--muted-foreground)" }}>{v === "invoicedAmount" ? "Phát sinh" : "Đã thu"}</span>}
            wrapperStyle={{ fontSize: 12, fontFamily: "inherit" }}
          />
          <Bar dataKey="invoicedAmount" fill="var(--chart-2)" stroke="var(--chart-1)" strokeWidth={1.5} radius={[6, 6, 0, 0]} maxBarSize={28} {...anim} />
          <Bar dataKey="collectedAmount" fill="var(--chart-1)" radius={[6, 6, 0, 0]} maxBarSize={28} {...anim} />
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {data.map((d) => `${formatPeriodShort(d.period)}: phát sinh ${formatVND(d.invoicedAmount)}, đã thu ${formatVND(d.collectedAmount)}`).join("; ")}
      </figcaption>
    </figure>
  );
}

export function OccupancyChart({ data, height = 280 }: { data: Array<{ period: string; occupancyRate: number }>; height?: number }) {
  const anim = useChartAnimation();
  return (
    <figure aria-label="Biểu đồ tỷ lệ lấp đầy">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 12, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="period" tickFormatter={formatPeriodShort} tick={axis} axisLine={false} tickLine={false} />
          <YAxis domain={[0, 1]} tickFormatter={(v: number) => formatPercent(v)} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip {...tooltipStyle} labelFormatter={(l) => formatPeriodShort(String(l))} formatter={(v) => [formatPercent(Number(v), 1), "Lấp đầy"]} />
          <Area type="monotone" dataKey="occupancyRate" stroke="var(--chart-1)" strokeWidth={2} fill="var(--chart-1)" fillOpacity={0.12} baseValue={0} dot={{ r: 3, fill: "var(--surface)", stroke: "var(--chart-1)", strokeWidth: 1.5 }} activeDot={{ r: 5 }} {...anim} />
        </AreaChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {data.map((d) => `${formatPeriodShort(d.period)}: ${formatPercent(d.occupancyRate, 1)}`).join("; ")}
      </figcaption>
    </figure>
  );
}

/** Compact 6-month "đã thu" trend for the dashboard (area + dots, last point highlighted). */
export function RevenueTrend({ data, height = 190 }: { data: Array<{ period: string; collectedAmount: number }>; height?: number }) {
  const anim = useChartAnimation();
  return (
    <figure aria-label="Xu hướng tiền đã thu 6 tháng">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={data} margin={{ top: 10, right: 24, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
          <XAxis dataKey="period" tickFormatter={formatPeriodShort} tick={axis} axisLine={false} tickLine={false} interval={0} tickMargin={6} />
          <YAxis tickFormatter={formatAxisVND} tick={axis} axisLine={false} tickLine={false} width={48} tickCount={4} />
          <Tooltip
            {...tooltipStyle}
            cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }}
            labelFormatter={(l) => formatPeriodShort(String(l))}
            formatter={(v) => [formatVND(Number(v)), "Đã thu"]}
          />
          <Area type="monotone" dataKey="collectedAmount" stroke="var(--chart-1)" strokeWidth={2.5} fill="var(--chart-1)" fillOpacity={0.12} dot={{ r: 3, fill: "var(--surface)", stroke: "var(--chart-1)", strokeWidth: 2 }} activeDot={{ r: 6 }} {...anim} />
        </AreaChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{data.map((d) => `${formatPeriodShort(d.period)}: ${formatVND(d.collectedAmount)}`).join("; ")}</figcaption>
    </figure>
  );
}
