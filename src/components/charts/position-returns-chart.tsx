"use client";

import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PositionValuation } from "@/domain/valuation";
import { formatAxisPercent, formatCurrency, formatPercent } from "@/lib/format";
import { ChartTooltipPill } from "./chart-tooltip";

interface Bar {
  key: string;
  label: string;
  name: string;
  // Número solo para la geometría; las etiquetas salen de Decimal.
  pct: number;
  pctLabel: string;
  gainLabel: string;
  up: boolean;
}

/** Rentabilidad no realizada de cada posición (verde si gana, rojo si pierde). */
export function PositionReturnsChart({
  positions,
  nameOf,
  tickerOf,
  pro = false,
}: {
  positions: PositionValuation[];
  nameOf: (assetId: string) => string;
  tickerOf: (assetId: string) => string;
  /** Escritorio: barras horizontales con nombre completo, % y euros, de todas las posiciones. */
  pro?: boolean;
}) {
  if (pro) return <DivergingBars positions={positions} nameOf={nameOf} />;
  const data: Bar[] = positions
    .filter((p) => p.unrealizedPct && p.unrealized)
    .sort((a, b) => b.unrealizedPct!.comparedTo(a.unrealizedPct!))
    // Más barras no caben con su etiqueta legible.
    .slice(0, 8)
    .map((p) => ({
      key: p.position.assetId,
      label: tickerOf(p.position.assetId),
      name: nameOf(p.position.assetId),
      pct: Number(p.unrealizedPct!.times(100).toFixed(2)),
      pctLabel: formatPercent(p.unrealizedPct!),
      gainLabel: formatCurrency(p.unrealized!, { signed: true }),
      up: !p.unrealizedPct!.isNegative(),
    }));

  if (data.length === 0) return <p className="text-sm text-text-muted">Sin precios todavía.</p>;

  return (
    <div className="h-44 w-full @md:h-52" role="img" aria-label="Rentabilidad de cada posición">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval={0}
            height={18}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={40}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            tickFormatter={formatAxisPercent}
          />
          <ReferenceLine y={0} stroke="var(--border)" />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={({ active, payload }) => {
              const bar = active ? (payload?.[0]?.payload as Bar | undefined) : undefined;
              if (!bar) return null;
              return (
                <ChartTooltipPill
                  title={bar.name}
                  rows={[
                    { label: "Rentabilidad", value: bar.pctLabel },
                    { label: "Ganancia", value: bar.gainLabel },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="pct" radius={[6, 6, 6, 6]} maxBarSize={28} animationDuration={200}>
            {data.map((d) => (
              <Cell key={d.key} fill={d.up ? "var(--positive)" : "var(--negative)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Barras horizontales divergentes desde el 0: ganancias a la derecha, pérdidas a la izquierda. */
function DivergingBars({ positions, nameOf }: { positions: PositionValuation[]; nameOf: (assetId: string) => string }) {
  const rows = positions
    .filter((p) => p.unrealizedPct && p.unrealized)
    .sort((a, b) => b.unrealizedPct!.comparedTo(a.unrealizedPct!));
  if (rows.length === 0) return <p className="text-sm text-text-muted">Sin precios todavía.</p>;
  const maxAbs = Math.max(...rows.map((p) => Math.abs(Number(p.unrealizedPct!.toFixed(4)))), 0.0001);
  const hasLosses = rows.some((p) => p.unrealizedPct!.isNegative());
  const hasGains = rows.some((p) => !p.unrealizedPct!.isNegative());
  // El 0 se coloca según haya solo ganancias, solo pérdidas o ambas.
  const zero = hasLosses && hasGains ? 50 : hasLosses ? 100 : 0;

  return (
    <ul className="grid gap-1.5" aria-label="Rentabilidad de cada posición">
      {rows.map((p) => {
        const pct = p.unrealizedPct!;
        const width = (Math.abs(Number(pct.toFixed(4))) / maxAbs) * (hasLosses && hasGains ? 50 : 100);
        const up = !pct.isNegative();
        return (
          <li key={p.position.assetId} className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)_7rem_8rem] items-center gap-4 text-sm">
            <span className="truncate">{nameOf(p.position.assetId)}</span>
            <span className="relative h-6 rounded-md bg-surface-2/60">
              <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${zero}%` }} aria-hidden />
              <span
                className={`absolute inset-y-1 rounded ${up ? "bg-positive" : "bg-negative"}`}
                style={up ? { left: `${zero}%`, width: `${width}%` } : { right: `${100 - zero}%`, width: `${width}%` }}
                aria-hidden
              />
            </span>
            <span className={`text-right font-medium tabular-nums ${up ? "text-positive" : "text-negative"}`}>{formatPercent(pct)}</span>
            <span className="text-right text-text-muted tabular-nums">{formatCurrency(p.unrealized!, { signed: true })}</span>
          </li>
        );
      })}
    </ul>
  );
}
