"use client";

import Decimal from "decimal.js";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { AnimatedAmount } from "@/components/animated-amount";
import { AssetAvatar } from "@/components/asset-avatar";
import { PeriodSelector } from "@/components/charts/period-selector";
import { InstallCard } from "@/components/install-card";
import { LogoLockup } from "@/components/logo";
import { PageHeader } from "@/components/layout/page-header";
import { QuoteFreshness, quotesOf } from "@/components/portfolio/quote-freshness";
import { RefreshPricesButton } from "@/components/portfolio/refresh-prices-button";
import { TriggeredAlerts } from "./triggered-alerts";
import { FirstSteps } from "./first-steps";
import { Welcome } from "./welcome";
import { CalendarWidget } from "@/components/calendar/calendar-widget";
import { GoalWidget } from "@/components/goals/goal-widget";
import { AssetSwitcher } from "./asset-switcher";
import { Sparkline, useSparklineSeries } from "@/components/charts/sparkline";
import { Card } from "@/components/ui/card";
import { VariationAmount, VariationBadge } from "@/components/variation-badge";
import type { Repositories } from "@/data/repositories";
import { allocationByAsset, allocationByType } from "@/domain/allocation";
import { addDays, intradayDates, isIntradayPeriod, periodChange, periodDates, portfolioHistory } from "@/domain/history";
import { MAIN_PERIODS, PERIODS, type PeriodKey } from "@/domain/models";
import { sortTransactions } from "@/domain/portfolio";
import { useLiveQuery } from "@/hooks/use-live-query";
import { usePortfolio, type PortfolioData } from "@/hooks/use-portfolio";
import { useWideScreen } from "@/hooks/use-media-query";
import { usePriceHistories } from "@/hooks/use-price-histories";
import { formatCurrency, formatPercent, todayIso } from "@/lib/format";
import { annualReturn } from "@/domain/performance";
import { ASSET_TYPE_LABELS } from "@/lib/labels";
import type { IntradayRange } from "@/prices/types";
import { cn } from "@/lib/utils";

// Recharts se carga aparte para no retrasar el primer pintado.
const ValueChart = dynamic(() => import("@/components/charts/value-chart").then((m) => m.ValueChart), {
  ssr: false,
  loading: () => <div className="h-52 animate-pulse rounded-2xl bg-surface-2 md:h-64 xl:h-80" aria-hidden />,
});
const AllocationDonut = dynamic(() => import("@/components/charts/allocation-donut").then((m) => m.AllocationDonut), {
  ssr: false,
  loading: () => <div className="h-40 animate-pulse rounded-2xl bg-surface-2" aria-hidden />,
});

const BenchmarkCard = dynamic(() => import("./benchmark-card").then((m) => m.BenchmarkCard), {
  ssr: false,
  loading: () => <div className="h-80 animate-pulse rounded-card bg-surface" aria-hidden />,
});

const PositionReturnsChart = dynamic(
  () => import("@/components/charts/position-returns-chart").then((m) => m.PositionReturnsChart),
  { ssr: false, loading: () => <div className="h-44 animate-pulse rounded-2xl bg-surface-2" aria-hidden /> },
);

/** Etiqueta corta para el eje: ticker sin mercado o iniciales. */
const shortTicker = (asset?: { ticker?: string; name: string }) =>
  (asset?.ticker ?? asset?.name ?? "?").split(".")[0].slice(0, 4).toUpperCase();

const loadSettings = (repositories: Repositories) => repositories.settings.get();
const NO_ASSETS: never[] = [];
const signedCurrency = (v: Decimal) => formatCurrency(v, { signed: true });

export function HomeScreen() {
  const portfolio = usePortfolio();
  const settings = useLiveQuery(loadSettings);
  const greeting = settings.status === "ready" && settings.data.profileName ? `Hola, ${settings.data.profileName}` : "Inicio";

  return (
    <>
      <LogoLockup className="mb-4 md:hidden" />
      <PageHeader title={greeting} description="Tus inversiones, de un vistazo." />
      <InstallCard className="mb-4 md:mb-5" />
      {portfolio.status === "loading" && <div className="h-72 animate-pulse rounded-card bg-surface" aria-hidden />}
      {portfolio.status === "error" && (
        <Card className="text-sm text-pretty text-text-muted">
          Hay una incoherencia en tus operaciones: {portfolio.error.message} Revísala en Operaciones.
        </Card>
      )}
      {portfolio.status === "ready" &&
        (portfolio.data.transactions.length === 0 ? (
          <Welcome />
        ) : (
          <HomeContent
            data={portfolio.data}
            failed={portfolio.failedIds.length}
            refreshing={portfolio.refreshing}
            onRefresh={() => portfolio.refresh(true)}
            defaultPeriod={settings.status === "ready" ? settings.data.defaultPeriod : "1M"}
          />
        ))}
    </>
  );
}

function HomeContent({
  data,
  failed,
  defaultPeriod,
  refreshing,
  onRefresh,
}: {
  data: PortfolioData;
  failed: number;
  defaultPeriod: PeriodKey;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [chosen, setChosen] = useState<PeriodKey | null>(null);
  const period = chosen ?? defaultPeriod;
  const v = data.valuation;
  const today = todayIso();
  // Activo enfocado en la gráfica principal (null = toda la cartera).
  const [focusId, setFocusId] = useState<string | null>(null);
  // "Todo" empieza en la primera operación de lo que se mira (la cartera o el activo).
  const firstDate = useMemo(
    () => sortTransactions(focusId ? data.transactions.filter((t) => t.assetId === focusId) : data.transactions)[0]?.date ?? null,
    [data.transactions, focusId],
  );
  const dates = useMemo(() => periodDates(period, today, firstDate), [period, today, firstDate]);

  const involvedAssets = useMemo(
    () => [...data.state.positions.keys()].map((id) => data.assets.get(id)).filter((a) => a !== undefined),
    [data.state.positions, data.assets],
  );
  const from = useMemo(() => {
    const d = new Date(`${dates[0]}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 7);
    return d.toISOString().slice(0, 10);
  }, [dates]);
  const intraday = isIntradayPeriod(period) ? (period as IntradayRange) : null;
  // En 1D, 1S y 1M solo hacen falta los activos que se tenían en ese tiempo.
  const recentAssets = useMemo(() => {
    const since = addDays(today, -35);
    const ids = new Set([
      ...[...data.state.positions.values()].filter((p) => p.quantity.gt(0)).map((p) => p.assetId),
      ...data.transactions.filter((t) => t.assetId && t.date.slice(0, 10) >= since).map((t) => t.assetId!),
    ]);
    return involvedAssets.filter((a) => ids.has(a.id));
  }, [involvedAssets, data.state.positions, data.transactions, today]);
  const daily = usePriceHistories(involvedAssets, intraday ? null : from);
  const detailed = usePriceHistories(recentAssets, intraday ? from : null, intraday);
  const histories = intraday ? detailed : daily;

  const openAssets = useMemo(
    () => v.positions.map((p) => data.assets.get(p.position.assetId)).filter((a): a is NonNullable<typeof a> => Boolean(a)),
    [v.positions, data.assets],
  );
  const focused = focusId ? v.positions.find((p) => p.position.assetId === focusId) ?? null : null;
  const focusAsset = focused ? data.assets.get(focused.position.assetId) : undefined;

  const history = useMemo(() => {
    if (histories.status !== "ready") return null;
    const currentPrices = new Map([...data.prices].map(([id, p]) => [id, new Decimal(p.price)]));
    const transactions = focused ? data.transactions.filter((t) => t.assetId === focused.position.assetId) : data.transactions;
    const relevant = focused ? [histories.closes.get(focused.position.assetId) ?? []] : histories.closes.values();
    const chartDates = intraday ? intradayDates(relevant, intraday, new Date()) : dates;
    if (chartDates.length === 0) return null;
    const points = portfolioHistory(transactions, histories.closes, chartDates, { currentPrices });
    return { points, change: periodChange(points) };
  }, [histories, intraday, data.prices, data.transactions, dates, focused]);

  const heroValue = focused ? (focused.marketValue ?? new Decimal(0)) : v.totalValue;
  const invested = focused ? focused.position.cost : v.invested;
  const unrealized = focused ? focused.unrealized : v.unrealized;
  const unrealizedPct = focused ? focused.unrealizedPct : v.unrealizedPct;

  // Escritorio: atajos de teclado para el periodo (1–6) y el activo (← →).
  const wide = useWideScreen();
  const sparks = useSparklineSeries(wide ? openAssets : NO_ASSETS, data);
  useEffect(() => {
    if (!wide) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable], [role=dialog], [role=radiogroup]")) return;
      const byNumber = MAIN_PERIODS[Number(event.key) - 1];
      if (byNumber) {
        setChosen(byNumber.key);
        return;
      }
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const ids = [null, ...openAssets.map((a) => a.id)];
      const index = ids.indexOf(focusId);
      const next = ids[(index + (event.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length];
      event.preventDefault();
      setFocusId(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [wide, openAssets, focusId]);

  const annual = useMemo(() => annualReturn(data.transactions, v.totalValue, today), [data.transactions, v.totalValue, today]);
  const periodLabel = PERIODS.find((p) => p.key === period)!.label;
  const byType = allocationByType(v, (id) => data.assets.get(id)?.type ?? "other");
  const byAsset = allocationByAsset(v);
  const ranked = v.positions.filter((p) => p.unrealizedPct).sort((a, b) => b.unrealizedPct!.comparedTo(a.unrealizedPct!));
  const best = ranked.slice(0, 3);
  const worst = ranked.length > 3 ? ranked.slice(-3).reverse().filter((p) => !best.includes(p)) : [];

  const label = <p className="min-w-0 truncate text-sm text-text-muted">{focusAsset ? focusAsset.name : "Valor de la cartera"}</p>;
  const refresh = <RefreshPricesButton refreshing={refreshing} lastFetchedAt={data.lastFetchedAt} onRefresh={onRefresh} />;
  const hero = (
    <div className="@container">
      <AnimatedAmount value={heroValue} className="hero-figure mt-1 block whitespace-nowrap" />
    </div>
  );
  const boxes = (
    <dl className={cn("mt-3 grid gap-2", wide ? "grid-cols-1" : "grid-cols-2 sm:max-w-md")}>
      <div className="rounded-2xl bg-surface-2 px-3.5 py-2.5">
        <dt className="text-xs text-text-muted">Invertido</dt>
        <dd className="mt-0.5 font-medium tabular-nums">{formatCurrency(invested)}</dd>
      </div>
      <div className="rounded-2xl bg-surface-2 px-3.5 py-2.5">
        <dt className="text-xs text-text-muted">{unrealized && unrealized.isNegative() ? "Pérdida" : "Ganancia"}</dt>
        <dd className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
          {unrealized ? <VariationAmount value={unrealized} format={signedCurrency} /> : "—"}
          <VariationBadge ratio={unrealizedPct} />
        </dd>
      </div>
    </dl>
  );
  const change = (
    <div className="mt-3 flex min-h-6 flex-wrap items-center gap-2">
      {history?.change ? (
        <>
          <VariationBadge ratio={history.change.pct} />
          <VariationAmount value={history.change.gain} format={signedCurrency} className="text-sm" />
          <span className="text-sm text-text-muted">{period === "ALL" ? "desde el inicio" : `en ${periodLabel}`}</span>
        </>
      ) : (
        <span className="h-5 w-40 animate-pulse rounded-full bg-surface-2" aria-hidden />
      )}
    </div>
  );
  const switcher = <AssetSwitcher assets={openAssets} value={focused ? focused.position.assetId : null} onChange={setFocusId} />;
  const chartPlaceholder = <div className={cn("animate-pulse rounded-2xl bg-surface-2", wide ? "h-[30rem]" : "h-52 md:h-64 xl:h-80")} aria-hidden />;
  const chart = history ? <ValueChart points={history.points} investedLabel="Invertido" pro={wide} /> : chartPlaceholder;
  const freshness = (
    <QuoteFreshness
      quotes={quotesOf(data, focused?.position.assetId)}
      failed={failed + (histories.status === "ready" ? histories.failed : 0)}
      missing={v.missingPrices}
      className="mt-3"
    />
  );
  const offline = histories.status === "ready" && histories.offline > 0 && (
    <p className="mt-2 text-xs text-text-muted">Sin conexión: la gráfica usa los últimos precios guardados en este dispositivo.</p>
  );

  return (
    // En escritorio ancho (xl): la gráfica grande junto a las cifras y, debajo,
    // distribución, calendario, objetivo y comparación con el índice.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:gap-5 xl:grid-cols-12 xl:items-start">
      <TriggeredAlerts className="xl:col-span-12" />
      {wide ? (
        <Card className="col-span-12 grid grid-cols-[minmax(0,19rem)_minmax(0,1fr)] gap-8 p-7">
          <div className="flex min-w-0 flex-col">
            <div className="flex items-start justify-between gap-3">
              {label}
              {refresh}
            </div>
            {hero}
            {boxes}
            {change}
            {/* Las posiciones llenan la columna hasta la altura de la gráfica y, si no caben, se desplazan. */}
            <HomePositions
              positions={v.positions}
              data={data}
              sparks={sparks}
              selected={focusId}
              onSelect={(id) => setFocusId(id === focusId ? null : id)}
            />
            <div className="pt-3">
              {freshness}
              {offline}
              <p className="mt-2 text-xs text-text-muted">
                Atajos: <Kbd>1</Kbd>–<Kbd>6</Kbd> periodo · <Kbd>←</Kbd> <Kbd>→</Kbd> activo
              </p>
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-6">
              <div className="min-w-0 flex-1">{switcher}</div>
              <PeriodSelector value={period} onChange={setChosen} className="w-80 shrink-0" />
            </div>
            <div className="mt-3">{chart}</div>
          </div>
        </Card>
      ) : (
        <Card className="xl:col-span-8">
          <div className="flex items-start justify-between gap-3">
            {label}
            {refresh}
          </div>
          {hero}
          {boxes}
          {change}
          <div className="mt-5">{switcher}</div>
          <PeriodSelector value={period} onChange={setChosen} className="mt-2" />
          <div className="mt-4 -mx-1">{chart}</div>
          {freshness}
          {offline}
        </Card>
      )}

      <FirstSteps className="xl:col-span-12" />
      {/* En móvil `contents` deja cada tarjeta en su sitio; en escritorio, dos columnas. */}
      <div className="contents xl:col-span-5 xl:flex xl:flex-col xl:gap-5">
        {/* Distribución y calendario del mes, siempre en dos columnas. */}
        {byAsset.length > 0 && (
          <div className="grid grid-cols-2 gap-3 md:gap-5">
            <AllocationCard byType={byType} byAsset={byAsset} data={data} />
            <CalendarWidget transactions={data.transactions} />
          </div>
        )}
        <GoalWidget value={v.totalValue} transactions={data.transactions} />
      </div>
      {byAsset.length > 0 && (
        <div className="contents xl:col-span-7 xl:block">
          <BenchmarkCard data={data} />
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 md:gap-5 md:items-start xl:col-span-12">
      <Card>
        <h2 className="font-medium">Resumen</h2>
        <dl className="mt-3 divide-y divide-border text-sm">
          <Row label="Invertido ahora" value={formatCurrency(v.invested)} />
          <Row label="Total comprado" value={formatCurrency(data.state.bought)} />
          <Row label="Cobrado en ventas" value={formatCurrency(v.saleProceeds)} />
          <Row label="Ganancia total" value={<VariationAmount value={v.totalGain} format={signedCurrency} />} />
          <Row
            label="Rentabilidad anual (TIR)"
            value={annual ? <VariationAmount value={annual} format={(r) => formatPercent(r)} /> : <span className="text-text-muted">Menos de 1 año</span>}
          />
          <Row label="No realizado" value={<VariationAmount value={v.unrealized} format={signedCurrency} />} />
          <Row label="Realizado" value={<VariationAmount value={v.realized} format={signedCurrency} />} />
          {!data.state.dividends.isZero() && <Row label="Dividendos netos" value={formatCurrency(data.state.dividends)} />}
          {!data.state.interest.isZero() && <Row label="Intereses netos" value={formatCurrency(data.state.interest)} />}
          {!data.state.fees.isZero() && <Row label="Comisiones" value={formatCurrency(data.state.fees.negated())} />}
        </dl>
      </Card>

      {best.length > 0 && (
        <Card>
          <h2 className="font-medium">Movimientos de tus posiciones</h2>
          <div className="mt-3 grid gap-4">
            <RankList title="Más suben" items={best} data={data} />
            {worst.length > 0 && <RankList title="Más bajan" items={worst} data={data} />}
          </div>
        </Card>
      )}
      </div>

      {byAsset.length > 0 && (
        <Card className="min-w-0 xl:col-span-12">
          <h2 className="font-medium">Rentabilidad por posición</h2>
          <p className="mt-0.5 text-xs text-text-muted">No realizado</p>
          <div className="@container mt-3">
            <PositionReturnsChart
              positions={v.positions}
              nameOf={(id) => data.assets.get(id)?.name ?? "Activo"}
              tickerOf={(id) => shortTicker(data.assets.get(id))}
              pro={wide}
            />
          </div>
        </Card>
      )}
    </div>
  );
}

/** Lista compacta de posiciones con su minigráfica de 3 meses; al pulsar, la gráfica grande se centra en ese activo. */
function HomePositions({
  positions,
  data,
  sparks,
  selected,
  onSelect,
}: {
  positions: PortfolioData["valuation"]["positions"];
  data: PortfolioData;
  sparks: ReturnType<typeof useSparklineSeries>;
  selected: string | null;
  onSelect: (assetId: string) => void;
}) {
  const sorted = [...positions].sort((a, b) => (b.marketValue ?? new Decimal(0)).comparedTo(a.marketValue ?? new Decimal(0)));
  if (sorted.length === 0) return <div className="flex-1" />;
  return (
    <section aria-labelledby="home-positions" className="mt-5 flex min-h-0 flex-1 flex-col">
      <h2 id="home-positions" className="flex items-baseline justify-between text-xs text-text-muted">
        <span>Tus posiciones · {sorted.length}</span>
        <span>3 meses</span>
      </h2>
      <ul className="-mx-2 mt-1.5 min-h-24 flex-1 overflow-y-auto [contain:size]">
        {sorted.map((p) => {
          const asset = data.assets.get(p.position.assetId);
          const active = p.position.assetId === selected;
          return (
            <li key={p.position.assetId}>
              <button
                type="button"
                onClick={() => onSelect(p.position.assetId)}
                aria-pressed={active}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors duration-150 ease-out outline-none focus-visible:ring-3 focus-visible:ring-accent/40",
                  active ? "bg-accent/10" : "hover:bg-surface-2",
                )}
              >
                {asset && <AssetAvatar asset={asset} className="size-7 text-[9px]" />}
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm font-medium", active && "text-accent")}>{asset?.name ?? "Activo"}</span>
                  <span className="block truncate text-xs text-text-muted tabular-nums">
                    {p.marketValue ? formatCurrency(p.marketValue) : "Sin precio"}
                  </span>
                </span>
                <Sparkline closes={sparks ? (sparks.get(p.position.assetId) ?? []) : null} name={asset?.name ?? "Activo"} width={52} height={22} />
                <VariationBadge ratio={p.unrealizedPct} className="w-[4.25rem] justify-center" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-border bg-surface-2 px-1 font-sans text-[11px] text-text">
      {children}
    </kbd>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-text-muted">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function AllocationCard({
  byType,
  byAsset,
  data,
}: {
  byType: ReturnType<typeof allocationByType>;
  byAsset: ReturnType<typeof allocationByAsset>;
  data: PortfolioData;
}) {
  const [mode, setMode] = useState<"asset" | "type">("asset");
  const slices = mode === "asset" ? byAsset : byType;
  const labelOf = (key: string) =>
    mode === "type"
      ? ASSET_TYPE_LABELS[key as keyof typeof ASSET_TYPE_LABELS]
      : key === "other"
        ? "Otros"
        : (data.assets.get(key)?.name ?? "Activo");

  return (
    <Card className="@container min-w-0 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium @[15rem]:text-base">Distribución</h2>
        <div role="radiogroup" aria-label="Agrupar por" className="flex gap-0.5 rounded-full bg-surface-2 p-0.5">
          {(["asset", "type"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "h-6 rounded-full px-2.5 text-[11px] font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-accent/40",
                mode === m ? "bg-accent text-accent-foreground" : "text-text-muted hover:text-text",
              )}
            >
              {m === "asset" ? "Activo" : "Tipo"}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4">
        <AllocationDonut slices={slices} labelOf={labelOf} />
      </div>
    </Card>
  );
}

function RankList({ title, items, data }: { title: string; items: PortfolioData["valuation"]["positions"]; data: PortfolioData }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-xs text-text-muted">{title}</h3>
      <ul>
        {items.map((p) => {
          const asset = data.assets.get(p.position.assetId);
          return (
            <li key={p.position.assetId} className="flex items-center gap-3 py-2">
              {asset && <AssetAvatar asset={asset} className="size-8 text-[10px]" />}
              <span className="min-w-0 flex-1 truncate text-sm">{asset?.name}</span>
              <VariationBadge ratio={p.unrealizedPct} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
