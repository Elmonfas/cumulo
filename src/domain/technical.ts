import Decimal from "decimal.js";

/**
 * Indicadores técnicos sencillos para las gráficas de escritorio. Trabajan con
 * Decimal; la gráfica solo convierte a número para dibujar.
 */

/**
 * Media móvil simple de `window` puntos: null mientras no hay suficientes.
 * Se calcula sobre los puntos que se le dan (velas del periodo visible).
 */
export function movingAverage(values: readonly Decimal[], window: number): (Decimal | null)[] {
  if (window < 1) throw new RangeError("La ventana debe ser de al menos 1 punto.");
  let sum = new Decimal(0);
  return values.map((value, i) => {
    sum = sum.plus(value);
    if (i >= window) sum = sum.minus(values[i - window]);
    return i >= window - 1 ? sum.div(window) : null;
  });
}

export interface Extreme {
  index: number;
  value: Decimal;
}

/** Máximo y mínimo de la serie (el primero si se repiten). */
export function extremes(values: readonly Decimal[]): { max: Extreme; min: Extreme } | null {
  if (values.length === 0) return null;
  let max: Extreme = { index: 0, value: values[0] };
  let min: Extreme = { index: 0, value: values[0] };
  values.forEach((value, index) => {
    if (value.gt(max.value)) max = { index, value };
    if (value.lt(min.value)) min = { index, value };
  });
  return { max, min };
}

export interface Drawdown {
  /** Caída como proporción negativa (−0,12 = −12 %); 0 si nunca bajó de un máximo. */
  ratio: Decimal;
  /** Índices del máximo previo y del valle. */
  peak: number;
  trough: number;
}

/** Mayor caída desde un máximo anterior hasta un mínimo posterior. */
export function maxDrawdown(values: readonly Decimal[]): Drawdown | null {
  if (values.length === 0) return null;
  let peak = 0;
  let best: Drawdown = { ratio: new Decimal(0), peak: 0, trough: 0 };
  values.forEach((value, i) => {
    if (value.gt(values[peak])) peak = i;
    if (values[peak].lte(0)) return;
    const ratio = value.div(values[peak]).minus(1);
    if (ratio.lt(best.ratio)) best = { ratio, peak, trough: i };
  });
  return best;
}

/**
 * Volatilidad anualizada: desviación típica muestral de las variaciones
 * diarias × √(días de mercado al año). Bolsa: 252; cripto: 365. Necesita al
 * menos 20 cierres para no dar un número sin sentido.
 */
export const MIN_CLOSES_FOR_VOLATILITY = 20;

export function annualizedVolatility(closes: readonly Decimal[], periodsPerYear: number): Decimal | null {
  if (closes.length < MIN_CLOSES_FOR_VOLATILITY) return null;
  const returns: Decimal[] = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1].lte(0)) return null;
    returns.push(closes[i].div(closes[i - 1]).minus(1));
  }
  const mean = returns.reduce((a, r) => a.plus(r), new Decimal(0)).div(returns.length);
  const variance = returns.reduce((a, r) => a.plus(r.minus(mean).pow(2)), new Decimal(0)).div(returns.length - 1);
  return variance.sqrt().times(new Decimal(periodsPerYear).sqrt());
}
