"use client";

import Decimal from "decimal.js";
import { useEffect, useState } from "react";
import type { ClosePoint } from "@/domain/history";
import { getRepositories } from "@/data/repositories";
import { isCacheUsable, mergeHistory, pointsFrom } from "@/domain/history-cache";
import type { Asset, PriceHistoryEntry } from "@/domain/models";
import { priceKey, type IntradayRange, type PriceHistoryResponse } from "@/prices/types";

const MAX_PARALLEL = 4;

/** Un histórico y si viene de lo guardado en el dispositivo por falta de conexión. */
interface Loaded {
  points: ClosePoint[];
  /** true si la fuente no respondió y se usa la copia guardada (puede ser antigua). */
  stale: boolean;
}

const toCloses = (points: PriceHistoryEntry["points"]): ClosePoint[] =>
  points.map((p) => ({ date: p.date, close: new Decimal(p.close) }));

// La caché del dispositivo nunca rompe una gráfica: si IndexedDB falla, se ignora.
async function readStored(key: string): Promise<PriceHistoryEntry | undefined> {
  try {
    return await getRepositories().priceHistory.get(key);
  } catch {
    return undefined;
  }
}
function store(entry: PriceHistoryEntry) {
  try {
    void getRepositories().priceHistory.put(entry).catch(() => undefined);
  } catch {
    // Sin IndexedDB (navegación privada estricta): solo memoria.
  }
}

async function requestPoints(url: string): Promise<PriceHistoryEntry["points"]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as PriceHistoryResponse).points;
}

/**
 * Primero el dispositivo (si cubre el rango y es reciente), después la fuente;
 * sin conexión, lo último guardado aunque sea antiguo.
 */
async function load(
  key: string,
  from: string | null,
  maxAgeMs: number,
  url: string,
  merge: (stored: PriceHistoryEntry | undefined, points: PriceHistoryEntry["points"]) => PriceHistoryEntry,
): Promise<Loaded> {
  const stored = await readStored(key);
  if (stored && isCacheUsable(stored, from, maxAgeMs)) return { points: toCloses(pointsFrom(stored, from)), stale: false };
  try {
    const points = await requestPoints(url);
    store(merge(stored, points));
    return { points: toCloses(points), stale: false };
  } catch (error) {
    if (stored?.points.length) return { points: toCloses(pointsFrom(stored, from)), stale: true };
    throw error;
  }
}

/** Los cierres de días pasados no cambian; el de hoy sí, con el mercado abierto. */
const DAILY_MAX_AGE_MS = 30 * 60_000;
const cache = new Map<string, Promise<Loaded>>();

function loadHistory(asset: Asset, from: string): Promise<Loaded> {
  const source = priceKey(asset.priceSource as "yahoo" | "coingecko", asset.priceSourceId);
  const cacheKey = `${source}|${from}`;
  let promise = cache.get(cacheKey);
  if (!promise) {
    promise = load(source, from, DAILY_MAX_AGE_MS, `/api/prices/history?key=${encodeURIComponent(source)}&from=${from}`, (stored, points) =>
      mergeHistory(stored, source, from, points, new Date().toISOString()),
    );
    // Un fallo o una copia antigua no se quedan en memoria: se reintentará.
    promise.then((r) => r.stale && cache.delete(cacheKey)).catch(() => cache.delete(cacheKey));
    cache.set(cacheKey, promise);
  }
  return promise;
}

/** Cierres diarios en EUR de un activo desde `from` (memoria, dispositivo y red). */
export function fetchHistory(asset: Asset, from: string): Promise<ClosePoint[]> {
  return loadHistory(asset, from).then((r) => r.points);
}

/** Vida de la caché intradía: la del CDN, para no pedir de más. */
const INTRADAY_TTL: Record<IntradayRange, number> = { "1D": 60_000, "1W": 300_000, "1M": 900_000 };
const intradayCache = new Map<string, { at: number; promise: Promise<Loaded> }>();

function loadIntraday(asset: Asset, range: IntradayRange): Promise<Loaded> {
  const source = priceKey(asset.priceSource as "yahoo" | "coingecko", asset.priceSourceId);
  const cacheKey = `${source}|${range}`;
  const cached = intradayCache.get(cacheKey);
  if (cached && Date.now() - cached.at < INTRADAY_TTL[range]) return cached.promise;
  const promise = load(cacheKey, null, INTRADAY_TTL[range], `/api/prices/intraday?key=${encodeURIComponent(source)}&range=${range}`, (_, points) => ({
    key: cacheKey,
    from: points[0]?.date.slice(0, 10) ?? "",
    points,
    fetchedAt: new Date().toISOString(),
  }));
  promise.then((r) => r.stale && intradayCache.delete(cacheKey)).catch(() => intradayCache.delete(cacheKey));
  intradayCache.set(cacheKey, { at: Date.now(), promise });
  return promise;
}

/** Precios intradía en EUR (fecha = instante ISO) de un activo. */
export function fetchIntraday(asset: Asset, range: IntradayRange): Promise<ClosePoint[]> {
  return loadIntraday(asset, range).then((r) => r.points);
}

export type HistoriesState =
  | { status: "loading" }
  | {
      status: "ready";
      closes: Map<string, ClosePoint[]>;
      failed: number;
      /** Activos dibujados con la copia guardada porque la fuente no respondió. */
      offline: number;
    };

/**
 * Cierres diarios en EUR desde `from` para los activos con fuente remota. Con
 * `intraday`, en su lugar precios intradía (la fecha de cada punto es un instante ISO).
 */
export function usePriceHistories(assets: Asset[], from: string | null, intraday?: IntradayRange | null): HistoriesState {
  const [state, setState] = useState<HistoriesState & { signature?: string }>({ status: "loading" });
  const remote = assets.filter((a) => a.priceSource !== "manual" && a.priceSourceId);
  const signature = `${intraday ?? from}|${remote.map((a) => a.id).sort().join(",")}`;

  useEffect(() => {
    if (!from) return;
    let cancelled = false;
    const queue = remote.slice();
    const closes = new Map<string, ClosePoint[]>();
    let failed = 0;
    let offline = 0;

    const worker = async () => {
      for (let asset = queue.shift(); asset; asset = queue.shift()) {
        try {
          const loaded = await (intraday ? loadIntraday(asset, intraday) : loadHistory(asset, from));
          closes.set(asset.id, loaded.points);
          if (loaded.stale) offline++;
        } catch {
          failed++;
        }
      }
    };
    Promise.all(Array.from({ length: MAX_PARALLEL }, worker)).then(() => {
      if (!cancelled) setState({ status: "ready", closes, failed, offline, signature });
    });
    return () => {
      cancelled = true;
    };
    // `remote` se deriva de `signature`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  if (!from || state.status !== "ready" || state.signature !== signature) return { status: "loading" };
  return state;
}
