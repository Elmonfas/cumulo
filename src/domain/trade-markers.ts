import Decimal from "decimal.js";
import type { ClosePoint } from "./history";
import type { Transaction } from "./models";
import { applyTransaction, createPortfolioState, sortTransactions } from "./portfolio";

export interface TradeMarker {
  transactionId: string;
  type: "buy" | "sell";
  /**
   * Punto de la serie en el que se dibuja: en series diarias, el día de la
   * operación o el siguiente con cotización; en intradía, el instante de la
   * operación (o, si solo se sabe el día, el momento de ese día cuyo precio
   * más se parece al de la operación).
   */
  date: string;
  tradeDate: string;
  quantity: Decimal;
  /** Precio al que se operó. */
  price: Decimal;
  /** Precio de la serie en el punto donde se dibuja (la altura del punto es `price`). */
  close: Decimal;
}

const day = (iso: string) => iso.slice(0, 10);
const hasTime = (iso: string) => iso.length > 10;
const pad = (n: number) => String(n).padStart(2, "0");
/** Día local (el del navegador) de un instante: el CSV del bróker fecha las operaciones en hora local. */
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Punto de la serie donde se dibuja una operación. */
function snapPoint(points: readonly ClosePoint[], t: Transaction): ClosePoint {
  const last = points[points.length - 1];
  if (!hasTime(points[0].date)) {
    const tradeDay = day(t.date);
    return points.find((p) => p.date >= tradeDay) ?? last;
  }
  // Serie intradía con la hora de la operación: el punto más cercano en el tiempo.
  if (hasTime(t.date)) {
    const at = Date.parse(t.date);
    return points.reduce((best, p) => (Math.abs(Date.parse(p.date) - at) < Math.abs(Date.parse(best.date) - at) ? p : best));
  }
  // Solo se sabe el día: dentro de ese día, el momento cuyo precio más se
  // parece al de la operación. Así una compra barata no cae en el pico del día.
  const price = new Decimal(t.price);
  const sameDay = points.filter((p) => localDay(p.date) === t.date.slice(0, 10));
  if (sameDay.length === 0) return points.find((p) => localDay(p.date) >= day(t.date)) ?? last;
  return sameDay.reduce((best, p) => (p.close.minus(price).abs().lt(best.close.minus(price).abs()) ? p : best));
}

/**
 * Serie de precios de un activo con sus compras y ventas encima. Si se pasa
 * el precio actual, se añade (o sustituye) el punto de hoy. Con `from`, la
 * serie empieza ese día y se omiten las operaciones anteriores.
 */
export function priceSeriesWithTrades(
  closes: readonly ClosePoint[],
  transactions: readonly Transaction[],
  current?: { date: string; price: Decimal },
  from?: string,
): { points: ClosePoint[]; markers: TradeMarker[] } {
  const points = [...closes]
    .filter((p) => !from || p.date >= from)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (current) {
    if (points.at(-1)?.date === current.date) points[points.length - 1] = { date: current.date, close: current.price };
    else if (!points.length || points.at(-1)!.date < current.date) points.push({ date: current.date, close: current.price });
  }

  const markers: TradeMarker[] = [];
  if (points.length === 0) return { points, markers };
  for (const t of transactions) {
    if (t.type !== "buy" && t.type !== "sell") continue;
    const tradeDate = day(t.date);
    if (from && tradeDate < from) continue;
    const snapped = snapPoint(points, t);
    markers.push({
      transactionId: t.id,
      type: t.type,
      date: snapped.date,
      tradeDate,
      quantity: new Decimal(t.quantity),
      price: new Decimal(t.price),
      close: snapped.close,
    });
  }
  return { points, markers };
}

/**
 * Precio medio de compra de la posición abierta en cada fecha (coste ÷
 * cantidad, con comisiones), o null si ese día no había posición. Así la línea
 * del precio medio sube o baja con cada compra en vez de ser la de hoy.
 * `appliedAt` (id → punto de la serie) hace que cada operación cuente desde
 * donde se dibuja su marcador, y no desde el inicio de su día.
 */
export function averageCostSeries(
  transactions: readonly Transaction[],
  dates: readonly string[],
  appliedAt?: ReadonlyMap<string, string>,
): (Decimal | null)[] {
  const intraday = dates.length > 0 && hasTime(dates[0]);
  const at = (t: Transaction) => appliedAt?.get(t.id) ?? (intraday && hasTime(t.date) ? t.date : day(t.date));
  const sorted = sortTransactions(transactions)
    .map((t, i) => ({ t, i, key: at(t) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.i - b.i))
    .map((e) => e.t);
  const state = createPortfolioState();
  let next = 0;
  return dates.map((date) => {
    while (next < sorted.length && at(sorted[next]) <= date) applyTransaction(state, sorted[next++]);
    let quantity = new Decimal(0);
    let cost = new Decimal(0);
    for (const position of state.positions.values()) {
      quantity = quantity.plus(position.quantity);
      cost = cost.plus(position.cost);
    }
    return quantity.gt(0) ? cost.div(quantity) : null;
  });
}
