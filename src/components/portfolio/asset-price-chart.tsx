"use client";

import Decimal from "decimal.js";
import { useEffect, useId, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { alignAt, axisPill, ChartReadout, ChartStats, dotLabel, useHoverIndex, type ReadoutItem } from "@/components/charts/pro-chart";
import { annualizedVolatility, extremes, maxDrawdown, movingAverage } from "@/domain/technical";
import { cn } from "@/lib/utils";
import { ChartTooltipPill, type TooltipRow } from "@/components/charts/chart-tooltip";
import { PeriodSelector } from "@/components/charts/period-selector";
import { VariationBadge } from "@/components/variation-badge";
import { addDays, intradayDates, isIntradayPeriod, periodStart } from "@/domain/history";
import type { Asset, PeriodKey, Transaction } from "@/domain/models";
import { averageCostSeries, priceSeriesWithTrades, type TradeMarker } from "@/domain/trade-markers";
import { usePriceHistories } from "@/hooks/use-price-histories";
import { axisWidth, currencyAxisFormatter, formatPointDate, formatTimeTick, hasTime, niceScale, timeAxisTicks } from "@/lib/chart-axis";
import { areAmountsHidden, formatAxisDate, formatCompactCurrency, formatCurrency, formatPercent, formatQuantity, isLongRange, todayIso } from "@/lib/format";
import type { IntradayRange } from "@/prices/types";

interface AssetPriceChartProps {
  asset: Asset;
  transactions: Transaction[];
  currentPrice: Decimal | null;
  /** Precio medio de compra de la posición abierta; null si está cerrada. */
  averageCost: Decimal | null;
  /** Hora de la cotización actual (ISO): cierra la serie intradía en su instante real. */
  currentAt?: string;
  /** Escritorio: gráfica grande y técnica (medias móviles, máximo y mínimo, caída máxima, volatilidad). */
  pro?: boolean;
}

interface Point {
  date: string;
  // Número solo para la geometría; las etiquetas salen de Decimal.
  close: number;
  label: string;
  /** Precio medio de la posición ese día (null sin posición o fuera de escala). */
  avg: number | null;
  avgLabel: string | null;
  /** Medias móviles (solo en la vista técnica). */
  ma20?: number | null;
  ma50?: number | null;
}

const PERIODS: PeriodKey[] = ["1D", "1W", "1M", "3M", "YTD", "1Y", "ALL"];
const toNumber = (d: Decimal) => Number(d.toFixed(6));
/** "6 oct" (con año si no es el actual): para rangos en poco espacio. */
const shortDay = (date: string) => formatAxisDate(date.slice(0, 10), date.slice(0, 4) !== todayIso().slice(0, 4));
const tradeLabel = (m: TradeMarker) =>
  `${formatQuantity(m.quantity)} × ${formatCurrency(m.price)}`;

/**
 * Precio del activo con un punto sobre la curva en cada compra y venta, y la
 * línea del precio medio de compra para ver de un vistazo si vas en positivo.
 */
export function AssetPriceChart({ asset, transactions, currentPrice, averageCost, currentAt, pro = false }: AssetPriceChartProps) {
  const today = todayIso();
  const trades = useMemo(() => transactions.filter((t) => t.type === "buy" || t.type === "sell"), [transactions]);
  // Al abrir una ficha se ve la última semana (datos intradía), como en el bróker.
  const [period, setPeriod] = useState<PeriodKey>("1W");
  const firstTrade = useMemo(() => trades.map((t) => t.date.slice(0, 10)).sort()[0] ?? today, [trades, today]);
  const offered = useMemo(() => (trades.length ? PERIODS : PERIODS.filter((p) => p !== "ALL")), [trades.length]);
  // Escritorio: 1–7 cambian el periodo (fuera de campos de texto y diálogos).
  useEffect(() => {
    if (!pro) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      const next = offered[Number(event.key) - 1];
      if (next) setPeriod(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pro, offered]);

  // Un único histórico que cubre todos los periodos; luego se recorta.
  const fetchFrom = useMemo(() => {
    const yearAgo = addDays(today, -366);
    return addDays(firstTrade < yearAgo ? firstTrade : yearAgo, -7);
  }, [firstTrade, today]);
  const assets = useMemo(() => [asset], [asset]);
  const remote = asset.priceSource !== "manual";
  const intraday = isIntradayPeriod(period) ? (period as IntradayRange) : null;
  // Cierres diarios para los periodos largos; precios intradía (5 min–1 h) para 1D, 1S y 1M.
  const daily = usePriceHistories(assets, remote && !intraday ? fetchFrom : null);
  const detailed = usePriceHistories(assets, remote && intraday ? fetchFrom : null, intraday);
  const histories = intraday ? detailed : daily;

  const series = useMemo(() => {
    if (histories.status !== "ready") return null;
    const closes = histories.closes.get(asset.id) ?? [];
    if (intraday) {
      const window = new Set(intradayDates([closes], intraday, new Date()));
      const points = closes.filter((p) => window.has(p.date));
      const current = currentPrice && currentAt ? { date: new Date(currentAt).toISOString(), price: currentPrice } : undefined;
      return priceSeriesWithTrades(points, trades, current, points[0]?.date.slice(0, 10));
    }
    const start = period === "ALL" ? (trades.length ? firstTrade : addDays(today, -365)) : periodStart(period, today, firstTrade);
    return priceSeriesWithTrades(closes, trades, currentPrice ? { date: today, price: currentPrice } : undefined, start);
  }, [histories, intraday, asset.id, trades, currentPrice, currentAt, period, firstTrade, today]);

  if (asset.priceSource === "manual") {
    return <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-text-muted">Sin histórico: este activo tiene precio manual.</p>;
  }

  const change =
    series && series.points.length > 1 ? series.points.at(-1)!.close.div(series.points[0].close).minus(1) : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <PeriodSelector
        value={period}
        onChange={setPeriod}
        periods={offered}
        className={pro ? "w-full max-w-lg" : "w-full sm:w-80"}
      />
      {change && !pro && (
        <p className="flex items-center gap-1.5 text-xs text-text-muted">
          <VariationBadge ratio={change} />
          variación del precio en el periodo
        </p>
      )}
      {!series ? (
        <div className={cn("animate-pulse rounded-2xl bg-surface-2", pro ? "h-[26rem]" : "h-48 md:h-56")} aria-hidden />
      ) : series.points.length < 2 ? (
        <p className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-text-muted">Aún no hay histórico de precios en este periodo.</p>
      ) : (
        <Chart
          asset={asset}
          points={series.points}
          markers={series.markers}
          trades={trades}
          averageCost={averageCost}
          pro={pro}
          periodsPerYear={asset.type === "crypto" ? 365 : 252}
        />
      )}
      {histories.status === "ready" && histories.offline > 0 && (
        <p className="text-xs text-text-muted">Sin conexión: se muestran los últimos precios guardados en este dispositivo.</p>
      )}
      {histories.status === "ready" && histories.failed > 0 && (
        <p className="text-xs text-text-muted">No se pudo cargar el histórico; se muestra lo disponible.</p>
      )}
    </div>
  );
}

function Chart({
  asset,
  points,
  markers,
  trades,
  averageCost,
  pro,
  periodsPerYear,
}: {
  asset: Asset;
  points: { date: string; close: Decimal }[];
  markers: TradeMarker[];
  trades: Transaction[];
  averageCost: Decimal | null;
  pro: boolean;
  periodsPerYear: number;
}) {
  const hover = useHoverIndex();
  const [overlays, setOverlays] = useState({ ma20: true, ma50: false });
  const gradientId = `fill-asset-price-${useId().replace(/[^\w-]/g, "")}`;
  // La línea del precio medio cambia justo donde se dibuja cada operación.
  const averages = averageCostSeries(
    trades,
    points.map((p) => p.date),
    new Map(markers.map((m) => [m.transactionId, m.date])),
  );
  const closesNum = points.map((p) => toNumber(p.close));
  const low = Math.min(...closesNum);
  const high = Math.max(...closesNum);
  const span = high - low;
  // La línea del precio medio nunca estira la escala: solo se dibuja si cae
  // dentro del rango del precio visible (con un 10 % de margen). Si no, la
  // leyenda dice si está por encima o por debajo.
  const margin = Math.max(span, high * 0.002) * 0.1;
  // Tramo a tramo: si el precio medio de otra época se sale, solo se oculta ese tramo.
  const fits = (a: Decimal) => toNumber(a) >= low - margin && toNumber(a) <= high + margin;
  const data: Point[] = points.map((p, i) => ({
    date: p.date,
    close: closesNum[i],
    label: formatCurrency(p.close),
    avg: averages[i] && fits(averages[i]) ? toNumber(averages[i]) : null,
    avgLabel: averages[i] ? formatCurrency(averages[i]) : null,
  }));
  const showAvgLine = data.some((d) => d.avg !== null);
  const markersByDate = new Map<string, TradeMarker[]>();
  for (const m of markers) markersByDate.set(m.date, [...(markersByDate.get(m.date) ?? []), m]);
  const longRange = isLongRange(data[0].date, data.at(-1)!.date);
  const dates = data.map((d) => d.date);
  const intraday = hasTime(dates[0]);
  const xTicks = timeAxisTicks(dates);
  const yScale = niceScale([
    ...closesNum,
    ...data.flatMap((d) => (d.avg === null ? [] : [d.avg])),
    ...markers.map((m) => toNumber(m.price)),
  ]);
  const axisLabel = currencyAxisFormatter(yScale.ticks, { hidden: areAmountsHidden() });
  const yWidth = axisWidth(yScale.ticks.map(axisLabel));
  const hasSells = markers.some((m) => m.type === "sell");
  // Cada operación a la altura de su precio real, no a la de la curva: con
  // cierres diarios o un proveedor distinto del bróker, la curva no es el
  // precio exacto al que se operó.
  const dots = markers.map((m) => ({ id: m.transactionId, date: m.date, price: toNumber(m.price), type: m.type }));

  if (pro) {
    const closes = points.map((p) => p.close);
    const ma20 = movingAverage(closes, 20);
    const ma50 = movingAverage(closes, 50);
    const canMa20 = closes.length >= 25;
    const canMa50 = closes.length >= 60;
    const proData: Point[] = data.map((d, i) => ({
      ...d,
      ma20: overlays.ma20 && canMa20 && ma20[i] ? toNumber(ma20[i]!) : null,
      ma50: overlays.ma50 && canMa50 && ma50[i] ? toNumber(ma50[i]!) : null,
    }));
    const proScale = niceScale([
      ...closesNum,
      ...proData.flatMap((d) => [d.avg, d.ma20, d.ma50].filter((v): v is number => v !== null && v !== undefined)),
      ...markers.map((m) => toNumber(m.price)),
    ]);
    const proLabel = currencyAxisFormatter(proScale.ticks, { hidden: areAmountsHidden() });
    const proWidth = axisWidth(proScale.ticks.map(proLabel));
    const active = hover.index !== null && hover.index < points.length ? hover.index : points.length - 1;
    const point = points[active];
    const fromStart = point.close.div(points[0].close).minus(1);
    const range = extremes(closes);
    const drawdown = maxDrawdown(closes);
    // La volatilidad solo con cierres diarios: con velas intradía no es anual.
    const volatility = intraday ? null : annualizedVolatility(closes, periodsPerYear);
    const pillWidth = Math.ceil(formatCurrency(point.close).length * 6.4) + 14;
    const hidden = areAmountsHidden();

    const readout: ReadoutItem[] = [
      { label: intraday ? "Precio" : "Cierre", value: formatCurrency(point.close), dotClassName: "bg-accent" },
      { label: "Desde el inicio", value: <span className={fromStart.isNegative() ? "text-negative" : fromStart.isZero() ? "" : "text-positive"}>{formatPercent(fromStart)}</span> },
    ];
    if (averages[active]) readout.push({ label: "Tu precio medio", value: formatCurrency(averages[active]!), dotClassName: "bg-series-2" });
    for (const m of markersByDate.get(point.date) ?? []) {
      readout.push({ label: m.type === "buy" ? "Compra" : "Venta", value: tradeLabel(m), dotClassName: m.type === "buy" ? "bg-accent" : "bg-series-3" });
    }

    return (
      <div className="grid gap-3">
        <ChartReadout title={formatPointDate(point.date)} items={readout} />
        <div className="h-[26rem] w-full 2xl:h-[30rem]" role="img" aria-label={`Precio de ${asset.name} con ${markers.length} operaciones marcadas`}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={proData}
              margin={{ top: 24, right: Math.max(8, pillWidth - proWidth + 8), bottom: 0, left: 8 }}
              onMouseMove={hover.handlers.onMouseMove}
              onMouseLeave={hover.handlers.onMouseLeave}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.28} />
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
                width={proWidth}
                domain={proScale.domain}
                ticks={proScale.ticks}
                tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                tickFormatter={proLabel}
              />
              <Tooltip cursor={{ stroke: "var(--text-muted)", strokeDasharray: "3 3" }} content={() => null} />
              <ReferenceLine y={closesNum[0]} stroke="var(--border)" strokeDasharray="6 4" ifOverflow="hidden" />
              <Area
                type="linear"
                dataKey="close"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeLinejoin="round"
                fill={`url(#${gradientId})`}
                activeDot={{ r: 4.5, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }}
                animationDuration={200}
              />
              {proData.some((d) => d.ma20 !== null) && (
                <Line type="linear" dataKey="ma20" stroke="var(--series-5)" strokeWidth={1.5} dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />
              )}
              {proData.some((d) => d.ma50 !== null) && (
                <Line type="linear" dataKey="ma50" stroke="var(--series-6)" strokeWidth={1.5} dot={false} activeDot={false} isAnimationActive={false} connectNulls={false} />
              )}
              {showAvgLine && (
                <Line type="stepAfter" dataKey="avg" stroke="var(--series-2)" strokeDasharray="4 4" strokeWidth={1.5} dot={false} activeDot={false} isAnimationActive={false} />
              )}
              {range && !hidden && range.max.index !== range.min.index && (
                <>
                  <ReferenceDot x={data[range.max.index].date} y={closesNum[range.max.index]} r={3} fill="var(--text-muted)" stroke="none" label={{ content: dotLabel(`Máx. ${formatCompactCurrency(range.max.value)}`, "above", alignAt(range.max.index, data.length)) }} />
                  <ReferenceDot x={data[range.min.index].date} y={closesNum[range.min.index]} r={3} fill="var(--text-muted)" stroke="none" label={{ content: dotLabel(`Mín. ${formatCompactCurrency(range.min.value)}`, "below", alignAt(range.min.index, data.length)) }} />
                </>
              )}
              {dots.map((d) => (
                <ReferenceDot key={d.id} x={d.date} y={d.price} r={5.5} fill={d.type === "sell" ? "var(--series-3)" : "var(--accent)"} stroke="var(--surface)" strokeWidth={2} />
              ))}
              <ReferenceLine
                y={closesNum[active]}
                stroke={hover.index === null ? "transparent" : "var(--text-muted)"}
                strokeDasharray="3 3"
                label={{ content: axisPill(formatCurrency(point.close)) }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
            {markers.some((m) => m.type === "buy") && (
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-accent" aria-hidden />
                Compra
              </li>
            )}
            {hasSells && (
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-series-3" aria-hidden />
                Venta
              </li>
            )}
            {averageCost && (
              <li className="flex items-center gap-1.5">
                <span className="h-0 w-4 border-t-[1.5px] border-dashed border-series-2" aria-hidden />
                Tu precio medio hoy · {formatCurrency(averageCost)}
              </li>
            )}
          </ul>
          <div className="flex gap-1.5" role="group" aria-label="Indicadores">
            <OverlayToggle
              label="Media 20"
              colorClassName="bg-series-5"
              pressed={overlays.ma20}
              disabled={!canMa20}
              onToggle={() => setOverlays((o) => ({ ...o, ma20: !o.ma20 }))}
            />
            <OverlayToggle
              label="Media 50"
              colorClassName="bg-series-6"
              pressed={overlays.ma50}
              disabled={!canMa50}
              onToggle={() => setOverlays((o) => ({ ...o, ma50: !o.ma50 }))}
            />
          </div>
        </div>
        {range && (
          <ChartStats
            items={[
              { label: "Máximo", value: formatCurrency(range.max.value), hint: formatPointDate(points[range.max.index].date) },
              { label: "Mínimo", value: formatCurrency(range.min.value), hint: formatPointDate(points[range.min.index].date) },
              {
                label: "Caída máxima",
                value: drawdown && !drawdown.ratio.isZero() ? <span className="text-negative">{formatPercent(drawdown.ratio)}</span> : "—",
                hint: drawdown && !drawdown.ratio.isZero() ? `${shortDay(points[drawdown.peak].date)} → ${shortDay(points[drawdown.trough].date)}` : "Sin caídas",
              },
              {
                label: "Volatilidad anual",
                value: volatility ? formatPercent(volatility, { signed: false }) : "—",
                hint: volatility ? "De las variaciones diarias" : intraday ? "En YTD, 1A y Todo" : "Pocos cierres",
              },
            ]}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="h-48 w-full md:h-56" role="img" aria-label={`Precio de ${asset.name} con ${markers.length} operaciones marcadas`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--text-muted)", fontSize: 11 }}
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
              tick={{ fill: "var(--text-muted)", fontSize: 11 }}
              tickFormatter={axisLabel}
            />
            <Tooltip
              cursor={{ stroke: "var(--border)" }}
              content={({ active, payload }) => {
                const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined;
                if (!point) return null;
                const rows: TooltipRow[] = [{ label: intraday ? "Precio" : "Cierre", value: point.label }];
                for (const m of markersByDate.get(point.date) ?? []) {
                  rows.push({
                    label: m.type === "buy" ? "Compra" : "Venta",
                    value: tradeLabel(m),
                    dotClassName: m.type === "buy" ? "bg-accent" : "bg-series-3",
                  });
                }
                if (point.avgLabel) rows.push({ label: "Tu precio medio", value: point.avgLabel, dotClassName: "bg-series-2" });
                return <ChartTooltipPill title={formatPointDate(point.date)} rows={rows} />;
              }}
            />
            <Area
              type="linear"
              dataKey="close"
              stroke="var(--accent)"
              strokeWidth={1.75}
              strokeLinejoin="round"
              fill={`url(#${gradientId})`}
              activeDot={{ r: 4, fill: "var(--accent)", stroke: "var(--surface)", strokeWidth: 2 }}
              animationDuration={200}
            />
            {showAvgLine && (
              <Line
                type="stepAfter"
                dataKey="avg"
                stroke="var(--series-2)"
                strokeDasharray="4 4"
                strokeWidth={1.5}
                dot={false}
                activeDot={false}
                isAnimationActive={false}
              />
            )}
            {dots.map((d) => (
              <ReferenceDot
                key={d.id}
                x={d.date}
                y={d.price}
                r={5.5}
                fill={d.type === "sell" ? "var(--series-3)" : "var(--accent)"}
                stroke="var(--surface)"
                strokeWidth={2}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
        {markers.some((m) => m.type === "buy") && (
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-accent" aria-hidden />
            Compra
          </li>
        )}
        {hasSells && (
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-series-3" aria-hidden />
            Venta
          </li>
        )}
        {averageCost && (
          <li className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-[1.5px] border-dashed border-series-2" aria-hidden />
            Tu precio medio hoy · {formatCurrency(averageCost)}
            {!fits(averageCost) && (
              <span className="text-text-muted/80">
                {" "}({toNumber(averageCost) > high ? "por encima de la gráfica" : "por debajo de la gráfica"})
              </span>
            )}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Botón para mostrar u ocultar un indicador sobre la gráfica. */
function OverlayToggle({
  label,
  colorClassName,
  pressed,
  disabled,
  onToggle,
}: {
  label: string;
  colorClassName: string;
  pressed: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed && !disabled}
      disabled={disabled}
      onClick={onToggle}
      title={disabled ? "No hay puntos suficientes en este periodo" : undefined}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-40",
        pressed && !disabled ? "border-transparent bg-surface-2 text-text" : "border-border text-text-muted hover:text-text",
      )}
    >
      <span className={cn("h-0.5 w-3 rounded-full", colorClassName, !pressed && "opacity-40")} aria-hidden />
      {label}
    </button>
  );
}
