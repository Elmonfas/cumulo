/**
 * Modelos de dominio persistidos. Importes, cantidades y precios son strings
 * decimales (p. ej. "1234.56") y se operan siempre con decimal.js.
 */
export type DecimalString = string;

/** Fecha u hora ISO 8601 (p. ej. "2026-10-15" o "2026-10-15T09:30:00.000Z"). */
export type IsoDateString = string;

export type AssetType = "stock" | "etf" | "crypto" | "other";
export type PriceSource = "coingecko" | "yahoo" | "manual";

export interface Asset {
  id: string;
  name: string;
  ticker?: string;
  isin?: string;
  type: AssetType;
  priceSource: PriceSource;
  priceSourceId: string;
}

export type TransactionType = "buy" | "sell" | "dividend" | "interest" | "fee" | "deposit" | "withdrawal";
/** "quick": alta rápida de una posición (cantidad y precio medio), sin el historial real. */
export type TransactionOrigin = "manual" | "quick" | "csv-tr";

export interface Transaction {
  id: string;
  assetId?: string;
  type: TransactionType;
  date: IsoDateString;
  quantity: DecimalString;
  price: DecimalString;
  fee: DecimalString;
  tax: DecimalString;
  origin: TransactionOrigin;
  importHash?: string;
  /**
   * Dividendos e intereses: país (ISO 3166, dos letras) que retuvo `tax`.
   * "ES" = retención española (pago a cuenta). Si falta, se deduce del ISIN
   * del activo (ver domain/tax.ts).
   */
  withholdingCountry?: string;
}

/**
 * Histórico de precios guardado en el dispositivo para ver las gráficas sin
 * conexión. Son datos públicos (cierres de mercado), no de la cartera.
 */
export interface PriceHistoryEntry {
  /** "yahoo:VWCE.DE" para cierres diarios; "yahoo:VWCE.DE|1W" para intradía. */
  key: string;
  /** Primer día pedido (los cierres diarios cubren desde aquí). */
  from: string;
  points: { date: string; close: DecimalString }[];
  /** Cuándo se pidió a la fuente. */
  fetchedAt: IsoDateString;
}

export interface PriceCacheEntry {
  assetId: string;
  /** Precio en EUR. */
  price: DecimalString;
  currency: "EUR";
  /** Hora de la cotización según la fuente (o del ajuste manual). */
  updatedAt: IsoDateString;
  /** Cuándo se pidió a la fuente; decide si hay que refrescar. */
  fetchedAt?: IsoDateString;
}

/** Aviso cuando un activo cruza un precio (en EUR). Se dispara una sola vez. */
export interface PriceAlert {
  id: string;
  assetId: string;
  direction: "above" | "below";
  price: DecimalString;
  createdAt: IsoDateString;
  /** Cuándo se cumplió; mientras falte, la alerta está activa. */
  triggeredAt?: IsoDateString;
  /** Precio que la disparó. */
  triggeredPrice?: DecimalString;
}

/** Activo que sigues sin tenerlo en cartera. */
export interface WatchItem {
  assetId: string;
  addedAt: IsoDateString;
  /** Precio cuando empezaste a seguirlo; se rellena con el primer precio conocido. */
  addedPrice?: DecimalString;
}

export type PeriodKey = "1D" | "1W" | "1M" | "3M" | "YTD" | "1Y" | "ALL";

export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "1D", label: "1D" },
  { key: "1W", label: "1S" },
  { key: "1M", label: "1M" },
  { key: "3M", label: "3M" },
  { key: "YTD", label: "YTD" },
  { key: "1Y", label: "1A" },
  { key: "ALL", label: "Todo" },
];

/** Periodos del selector general (Inicio, ajustes): 3M solo se ofrece en la ficha de cada activo. */
export const MAIN_PERIODS = PERIODS.filter((p) => p.key !== "3M");

/**
 * Ajustes de perfil. El tema no vive aquí: se guarda en localStorage porque
 * hay que leerlo de forma síncrona antes del primer pintado (ver lib/theme.ts).
 */
export interface Settings {
  profileName: string;
  avatar?: string;
  defaultPeriod: PeriodKey;
}

export const DEFAULT_SETTINGS: Settings = {
  profileName: "",
  defaultPeriod: "1M",
};
