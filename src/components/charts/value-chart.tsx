"use client";

import type Decimal from "decimal.js";
import { useId } from "react";
import { Area, AreaChart, CartesianGrid, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { VariationAmount } from "@/components/variation-badge";
import { extremes } from "@/domain/technical";
import type { HistoryPoint } from "@/domain/history";
import { axisWidth, currencyAxisFormatter, formatPointDate, formatTimeTick, hasTime, niceScale, timeAxisTicks } from "@/lib/chart-axis";
import { areAmountsHidden, formatAxisDate, formatCompactCurrency, formatCurrency, formatPercent, isLongRange } from "@/lib/format";
import { ChartTooltipPill } from "./chart-tooltip";
import { alignAt, axisPill, ChartReadout, ChartStats, dotLabel, useHoverIndex } from "./pro-chart";

interface Point {
  date: string;
  // Números solo para la geometría; las etiquetas salen de Decimal.
  value: number;
  /** null si la línea de lo invertido se sale mucho de la escala del valor. */
  invested: number | null;
  valueLabel: string;
  investedLabel: string;
}

const signed = (v: Decimal) => formatCurrency(v, { signed: true });

/**
 * Patrimonio (área con degradado de acento) y lo aportado (línea). Con `pro`
 * (escritorio): más alta, eje a la derecha, cruz con el valor, máximo y
 * mínimo marcados, lectura fija arriba y estadísticas del periodo debajo.
 */
export function ValueChart({ points: all, investedLabel, pro = false }: { points: HistoryPoint[]; investedLabel: string; pro?: boolean }) {
  // Los días previos a la primera compra no tienen nada que dibujar: fuera, o la
  // gráfica arranca con un tramo plano en 0 y un salto vertical.
  const firstHeld = all.findIndex((p) => !p.value.isZero() || !p.invested.isZero());
  const points = firstHeld <= 0 ? all : all.slice(Math.min(firstHeld, all.length - 2));
  const data: Point[] = points.map((p) => ({
    date: p.date,
    value: Number(p.value.toFixed(2)),
    invested: Number(p.invested.toFixed(2)),
    valueLabel: formatCurrency(p.value),
    investedLabel: formatCurrency(p.invested),
  }));
  const longRange = isLongRange(points[0]?.date, points.at(-1)?.date);
  const dates = data.map((d) => d.date);
  const intraday = dates.length > 0 && hasTime(dates[0]);
  const xTicks = timeAxisTicks(dates);
  // Lo invertido solo se dibuja si cae dentro del rango del valor; si no,
  // aplastaría la curva (sigue en el tooltip).
  const values = data.map((d) => d.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // Igual que el precio medio en la ficha de cada activo: nunca estira la escala.
  const margin = Math.max(high - low, high * 0.002) * 0.1;
  const investedFits = data.every((d) => d.invested === null || (d.invested >= low - margin && d.invested <= high + margin));
  if (!investedFits) for (const d of data) d.invested = null;
  const yScale = niceScale(data.flatMap((d) => (d.invested === null ? [d.value] : [d.value, d.invested])));
  const axisLabel = currencyAxisFormatter(yScale.ticks, { hidden: areAmountsHidden() });
  const yWidth = axisWidth(yScale.ticks.map(axisLabel));
  const gradientId = `fill-value-${useId().replace(/[^\w-]/g, "")}`;
  const hover = useHoverIndex();

  if (pro) {
    const active = hover.index !== null && hover.index < points.length ? hover.index : points.length - 1;
    const point = points[active];
    const gain = point.value.minus(point.invested);
    const range = extremes(points.map((p) => p.value));
    const gains = extremes(points.map((p) => p.value.minus(p.invested)));
    const hidden = areAmountsHidden();
    const pillWidth = Math.ceil(formatCurrency(point.value).length * 6.4) + 14;
    return (
      <div className="grid gap-3">
        <ChartReadout
          title={formatPointDate(point.date)}
          items={[
            { label: "Patrimonio", value: formatCurrency(point.value), dotClassName: "bg-accent" },
            { label: investedLabel, value: formatCurrency(point.invested), dotClassName: "bg-series-2" },
            {
              label: "Resultado",
              value: (
                <>
                  <VariationAmount value={gain} format={signed} />
                  {point.invested.gt(0) && (
                    <span className="ml-1.5 text-xs text-text-muted">{formatPercent(gain.div(point.invested))}</span>
                  )}
                </>
              ),
            },
          ]}
        />
        <div className="h-[26rem] w-full 2xl:h-[30rem]" role="img" aria-label="Evolución del patrimonio en el periodo">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 24, right: Math.max(8, pillWidth - yWidth + 8), bottom: 0, left: 8 }}
              onMouseMove={hover.handlers.onMouseMove}
              onMouseLeave={hover.handlers.onMouseLeave}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 4" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                ticks={timeAxisTicks(dates, 8)}
                interval={xTicks ? 0 : "preserveEnd"}
                tickFormatter={(d: string) => (intraday ? formatTimeTick(d, dates) : formatAxisDate(d, longRange))}
                minTickGap={40}
              />
              <YAxis
                orientation="right"
                tickLine={false}
                axisLine={false}
                width={yWidth}
                domain={yScale.domain}
                ticks={yScale.ticks}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickFormatter={axisLabel}
              />
              {/* Solo la línea vertical de la cruz: la lectura va arriba. */}
              <Tooltip cursor={{ stroke: "var(--text-muted)", strokeDasharray: "3 3" }} content={() => null} />
              <ReferenceLine y={data[0].value} stroke="var(--border)" strokeDasharray="6 4" ifOverflow="hidden" />
              <Area
                type="linear"
                dataKey="value"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeLinejoin="round"
                fill={`url(#${gradientId})`}
                activeDot={{ r: 4.5, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }}
                animationDuration={200}
              />
              <Line type="stepAfter" dataKey="invested" stroke="var(--series-2)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} activeDot={false} animationDuration={200} />
              {range && !hidden && range.max.index !== range.min.index && (
                <>
                  <ReferenceDot x={data[range.max.index].date} y={data[range.max.index].value} r={3} fill="var(--text-muted)" stroke="none" label={{ content: dotLabel(`Máx. ${formatCompactCurrency(range.max.value)}`, "above", alignAt(range.max.index, data.length)) }} />
                  <ReferenceDot x={data[range.min.index].date} y={data[range.min.index].value} r={3} fill="var(--text-muted)" stroke="none" label={{ content: dotLabel(`Mín. ${formatCompactCurrency(range.min.value)}`, "below", alignAt(range.min.index, data.length)) }} />
                </>
              )}
              <ReferenceLine
                y={data[active].value}
                stroke={hover.index === null ? "transparent" : "var(--text-muted)"}
                strokeDasharray="3 3"
                label={{ content: axisPill(formatCurrency(point.value)) }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {range && gains && (
          <ChartStats
            items={[
              { label: "Máximo del periodo", value: formatCurrency(range.max.value), hint: formatPointDate(points[range.max.index].date) },
              { label: "Mínimo del periodo", value: formatCurrency(range.min.value), hint: formatPointDate(points[range.min.index].date) },
              {
                label: "Mejor resultado",
                value: <VariationAmount value={gains.max.value} format={signed} />,
                hint: formatPointDate(points[gains.max.index].date),
              },
              {
                label: "Peor resultado",
                value: <VariationAmount value={gains.min.value} format={signed} />,
                hint: formatPointDate(points[gains.min.index].date),
              },
            ]}
          />
        )}
      </div>
    );
  }

  return (
    <div className="h-52 w-full md:h-64 xl:h-80" role="img" aria-label="Evolución del patrimonio en el periodo">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
            ticks={xTicks}
            interval={xTicks ? 0 : "preserveEnd"}
            tickFormatter={(d: string) => (intraday ? formatTimeTick(d, dates) : formatAxisDate(d, longRange))}
            minTickGap={24}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={yWidth}
            domain={yScale.domain}
            ticks={yScale.ticks}
            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
            tickFormatter={axisLabel}
          />
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            content={({ active, payload }) => {
              const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined;
              if (!point) return null;
              return (
                <ChartTooltipPill
                  title={formatPointDate(point.date)}
                  rows={[
                    { label: "Patrimonio", value: point.valueLabel, dotClassName: "bg-accent" },
                    { label: investedLabel, value: point.investedLabel, dotClassName: "bg-series-2" },
                  ]}
                />
              );
            }}
          />
          <Area
            type="linear"
            dataKey="value"
            stroke="var(--accent)"
            strokeWidth={1.75}
            strokeLinejoin="round"
            fill={`url(#${gradientId})`}
            activeDot={{ r: 4, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }}
            animationDuration={200}
          />
          <Line
            type="stepAfter"
            dataKey="invested"
            stroke="var(--series-2)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            animationDuration={200}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
