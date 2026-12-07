"use client";

import Decimal from "decimal.js";
import { useMemo } from "react";
import { addDays } from "@/domain/history";
import type { ClosePoint } from "@/domain/history";
import type { Asset } from "@/domain/models";
import type { PortfolioData } from "@/hooks/use-portfolio";
import { usePriceHistories } from "@/hooks/use-price-histories";
import { formatPercent, todayIso } from "@/lib/format";
import { buildSparkline } from "@/lib/sparkline";
import { cn } from "@/lib/utils";

const DAYS = 91;

/**
 * Cierres diarios de los últimos 3 meses de cada activo, terminando en el
 * precio actual. Un solo histórico para toda la lista (y compartido con la
 * caché del navegador).
 */
export function useSparklineSeries(assets: Asset[], data: PortfolioData): Map<string, ClosePoint[]> | null {
  const today = todayIso();
  const start = addDays(today, -DAYS);
  const histories = usePriceHistories(assets, addDays(start, -7));
  return useMemo(() => {
    if (histories.status !== "ready") return null;
    const out = new Map<string, ClosePoint[]>();
    for (const asset of assets) {
      const closes = (histories.closes.get(asset.id) ?? []).filter((p) => p.date >= start && p.date < today);
      const current = data.prices.get(asset.id);
      if (current) closes.push({ date: today, close: new Decimal(current.price) });
      out.set(asset.id, closes);
    }
    return out;
  }, [histories, assets, data.prices, start, today]);
}

/**
 * Minigráfica del precio en 3 meses: verde si sube y rojo si baja en el tramo
 * (variación del precio, no tu rentabilidad). Sin ejes ni puntos.
 */
export function Sparkline({
  closes,
  name,
  width = 64,
  height = 24,
  className,
}: {
  /** null mientras carga. */
  closes: ClosePoint[] | null | undefined;
  name: string;
  width?: number;
  height?: number;
  className?: string;
}) {
  const line = useMemo(() => (closes ? buildSparkline(closes, width, height) : null), [closes, width, height]);
  if (closes === null) return <span className={cn("block animate-pulse rounded-md bg-surface-2", className)} style={{ width, height }} aria-hidden />;
  if (!line) return <span className={cn("block", className)} style={{ width, height }} aria-hidden />;
  const tone = line.change.isZero() ? "var(--text-muted)" : line.change.isPositive() ? "var(--positive)" : "var(--negative)";
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={`${name}: ${formatPercent(line.change)} en 3 meses`}
      className={cn("block shrink-0 overflow-visible", className)}
    >
      <path d={line.path} fill="none" stroke={tone} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
