import type Decimal from "decimal.js";

export interface Sparkline {
  /** Trazo SVG en un lienzo de `width` × `height`. */
  path: string;
  /** Variación del precio entre el primer y el último punto (0,05 = +5 %). */
  change: Decimal;
}

/**
 * Minigráfica de una serie de precios: sin suavizar, con la escala ajustada al
 * mínimo y al máximo del tramo y un margen para que el trazo no toque los bordes.
 * Los números solo dan la geometría; la variación sale de Decimal.
 */
export function buildSparkline(closes: readonly { close: Decimal }[], width: number, height: number, inset = 1.5): Sparkline | null {
  if (closes.length < 2) return null;
  const values = closes.map((p) => Number(p.close.toFixed(8)));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const usable = height - inset * 2;
  const x = (i: number) => (i / (values.length - 1)) * width;
  // Serie plana: línea en el centro.
  const y = (v: number) => (high === low ? height / 2 : inset + (1 - (v - low) / span) * usable);
  const path = values.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  return { path, change: closes.at(-1)!.close.div(closes[0].close).minus(1) };
}
