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
import { formatPeriodShort, formatVND, formatVNDCompact } from "@smarthost/shared";
import { prefersReducedMotion } from "@/lib/motion";

/** Bars grow from the baseline / the area draws in (700 ms, ease-out) — off under reduced motion. */
function useChartAnimation() {
  const [active] = useState(() => typeof window !== "undefined" && !prefersReducedMotion());
  return { isAnimationActive: active, animationDuration: duration.fill, animationEasing: "ease-out" as const };
}

const axis = { fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "inherit" };
const tooltipStyle = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 0, fontSize: 13 },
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
          <YAxis tickFormatter={(v: number) => formatVNDCompact(v).replace(" ₫", "")} tick={axis} axisLine={false} tickLine={false} width={56} />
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
          <Bar dataKey="invoicedAmount" fill="var(--chart-2)" radius={0} maxBarSize={28} {...anim} />
          <Bar dataKey="collectedAmount" fill="var(--chart-1)" radius={0} maxBarSize={28} {...anim} />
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
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="period" tickFormatter={formatPeriodShort} tick={axis} axisLine={false} tickLine={false} />
          <YAxis domain={[0, 1]} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} tick={axis} axisLine={false} tickLine={false} width={44} />
          <Tooltip {...tooltipStyle} labelFormatter={(l) => formatPeriodShort(String(l))} formatter={(v) => [`${(Number(v) * 100).toFixed(1)}%`, "Lấp đầy"]} />
          <Area type="monotone" dataKey="occupancyRate" stroke="var(--chart-1)" strokeWidth={2} fill="var(--chart-1)" fillOpacity={0.08} dot={{ r: 3, fill: "var(--surface)", stroke: "var(--chart-1)", strokeWidth: 1.5 }} activeDot={{ r: 5 }} {...anim} />
        </AreaChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">
        {data.map((d) => `${formatPeriodShort(d.period)}: ${(d.occupancyRate * 100).toFixed(1)}%`).join("; ")}
      </figcaption>
    </figure>
  );
}
