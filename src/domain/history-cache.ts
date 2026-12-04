import type { PriceHistoryEntry } from "./models";

/**
 * Reglas de la caché de históricos en el dispositivo (para ver las gráficas
 * sin conexión y abrirlas al instante).
 *
 * - Un cierre diario pasado no cambia: la caché sirve si cubre desde `from`
 *   y es reciente (el último día sí se mueve mientras el mercado está abierto).
 * - Sin red, se usa lo guardado aunque sea antiguo o no cubra todo el rango.
 * - Al guardar, se conservan los días anteriores a lo pedido para que un
 *   rango más corto no borre uno más largo.
 */

type Points = PriceHistoryEntry["points"];

/** ¿Lo guardado cubre el rango pedido y es lo bastante reciente para no pedirlo? */
export function isCacheUsable(entry: PriceHistoryEntry | undefined, from: string | null, maxAgeMs: number, now = new Date()): boolean {
  if (!entry || entry.points.length === 0) return false;
  if (from !== null && entry.from > from) return false;
  return now.getTime() - Date.parse(entry.fetchedAt) < maxAgeMs;
}

/** Puntos guardados desde `from` (todos si es null). */
export function pointsFrom(entry: PriceHistoryEntry, from: string | null): Points {
  return from === null ? entry.points : entry.points.filter((p) => p.date.slice(0, 10) >= from);
}

/**
 * Entrada nueva tras pedir a la fuente desde `from`: lo recibido manda y se
 * añade lo guardado anterior a `from`.
 */
export function mergeHistory(
  previous: PriceHistoryEntry | undefined,
  key: string,
  from: string,
  points: Points,
  fetchedAt: string,
): PriceHistoryEntry {
  if (!previous || previous.from >= from) return { key, from, points, fetchedAt };
  const firstNew = points[0]?.date ?? from;
  const older = previous.points.filter((p) => p.date < firstNew && p.date.slice(0, 10) < from);
  return { key, from: previous.from, points: [...older, ...points], fetchedAt };
}
