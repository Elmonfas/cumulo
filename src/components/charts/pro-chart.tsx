"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { MouseHandlerDataParam } from "recharts";
import { cn } from "@/lib/utils";

/**
 * Piezas de las gráficas de escritorio, más técnicas que las del móvil: una
 * lectura fija encima (en vez del tooltip flotante), una cruz con la etiqueta
 * del valor sobre el eje y una franja de estadísticas debajo.
 */

/** Índice del punto bajo el ratón (null fuera de la gráfica). */
export function useHoverIndex() {
  const [index, setIndex] = useState<number | null>(null);
  const onMouseMove = useCallback((state: MouseHandlerDataParam) => {
    const i = state.isTooltipActive ? Number(state.activeTooltipIndex) : Number.NaN;
    setIndex(Number.isInteger(i) ? i : null);
  }, []);
  const onMouseLeave = useCallback(() => setIndex(null), []);
  return { index, handlers: { onMouseMove, onMouseLeave } };
}

export interface ReadoutItem {
  label: string;
  value: ReactNode;
  /** Clase de color del punto: "bg-accent", "bg-series-2"… */
  dotClassName?: string;
}

/** Lectura del punto señalado (o del último): fecha y valores en una línea. */
export function ChartReadout({ title, items, className }: { title: ReactNode; items: ReadoutItem[]; className?: string }) {
  return (
    <div className={cn("flex min-h-10 flex-wrap items-baseline gap-x-6 gap-y-1 tabular-nums", className)} aria-live="polite">
      <span className="text-xs font-medium text-text-muted">{title}</span>
      {items.map((item) => (
        <span key={item.label} className="flex items-baseline gap-2 text-sm">
          {item.dotClassName && <span className={cn("size-2 translate-y-[-1px] self-center rounded-full", item.dotClassName)} aria-hidden />}
          <span className="text-xs text-text-muted">{item.label}</span>
          <span className="font-medium">{item.value}</span>
        </span>
      ))}
    </div>
  );
}

export interface StatItem {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}

/** Franja de estadísticas del periodo bajo la gráfica. */
export function ChartStats({ items, className }: { items: StatItem[]; className?: string }) {
  return (
    <dl
      className={cn("grid divide-x divide-border overflow-hidden rounded-2xl border border-border", className)}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <div key={item.label} className="min-w-0 px-4 py-3">
          <dt className="truncate text-xs text-text-muted">{item.label}</dt>
          <dd className="mt-0.5 truncate text-sm font-medium tabular-nums">{item.value}</dd>
          {item.hint && <dd className="truncate text-xs text-text-muted tabular-nums">{item.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

/**
 * Etiqueta en píldora pegada al eje derecho para una línea horizontal
 * (la cruz o una referencia). Para `label.content` de un ReferenceLine.
 */
export function axisPill(text: string, { tone = "accent" }: { tone?: "accent" | "muted" | "series-2" } = {}) {
  const fill = tone === "accent" ? "var(--accent)" : tone === "series-2" ? "var(--series-2)" : "var(--surface-2)";
  const color = tone === "muted" ? "var(--text)" : "var(--accent-foreground)";
  function AxisPill(props: { viewBox?: object }) {
    const { x = 0, y = 0, width = 0 } = (props.viewBox ?? {}) as { x?: number; y?: number; width?: number };
    const w = Math.ceil(text.length * 6.4) + 14;
    return (
      <g pointerEvents="none">
        <rect x={x + width + 4} y={y - 10} width={w} height={20} rx={10} fill={fill} />
        <text x={x + width + 4 + w / 2} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={color} style={{ fontVariantNumeric: "tabular-nums" }}>
          {text}
        </text>
      </g>
    );
  }
  return AxisPill;
}

/** Alineación de la etiqueta de un punto para que no se salga por los bordes. */
export const alignAt = (index: number, length: number): "start" | "middle" | "end" =>
  index < length * 0.12 ? "start" : index > length * 0.88 ? "end" : "middle";

/** Etiqueta pequeña junto a un punto (máximo, mínimo) para `label.content` de un ReferenceDot. */
export function dotLabel(text: string, position: "above" | "below", align: "start" | "middle" | "end" = "middle") {
  function DotLabel(props: { viewBox?: object }) {
    const vb = (props.viewBox ?? {}) as { cx?: number; cy?: number; x?: number; y?: number };
    const cx = vb.cx ?? vb.x ?? 0;
    const cy = vb.cy ?? vb.y ?? 0;
    return (
      <text
        x={cx}
        y={position === "above" ? cy - 10 : cy + 18}
        textAnchor={align}
        dx={align === "start" ? -4 : align === "end" ? 4 : 0}
        fontSize={11}
        fill="var(--text-muted)"
        stroke="var(--surface)"
        strokeWidth={4}
        paintOrder="stroke"
        pointerEvents="none"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {text}
      </text>
    );
  }
  return DotLabel;
}
