import Dexie, { type EntityTable } from "dexie";
import type { Goal } from "@/domain/goals";
import type { Asset, PriceAlert, PriceCacheEntry, PriceHistoryEntry, Settings, Transaction, WatchItem } from "@/domain/models";

/** Fila única de ajustes; la clave fija permite un get/put sencillo. */
export interface SettingsRow extends Settings {
  id: "app";
}

export type CumuloDB = Dexie & {
  assets: EntityTable<Asset, "id">;
  transactions: EntityTable<Transaction, "id">;
  priceCache: EntityTable<PriceCacheEntry, "assetId">;
  settings: EntityTable<SettingsRow, "id">;
  alerts: EntityTable<PriceAlert, "id">;
  watchlist: EntityTable<WatchItem, "assetId">;
  goals: EntityTable<Goal, "id">;
  priceHistory: EntityTable<PriceHistoryEntry, "key">;
};

export function createDatabase(name = "cumulo"): CumuloDB {
  const db = new Dexie(name) as CumuloDB;
  db.version(1).stores({
    assets: "id, type, ticker, isin",
    transactions: "id, assetId, type, date, importHash",
    priceCache: "assetId",
    settings: "id",
  });
  // v2: alertas de precio.
  db.version(2).stores({ alerts: "id, assetId" });
  // v3: lista de seguimiento.
  db.version(3).stores({ watchlist: "assetId, addedAt" });
  // v4: objetivos de ahorro.
  db.version(4).stores({ goals: "id, targetDate" });
  // v5: históricos de precios para ver las gráficas sin conexión.
  db.version(5).stores({ priceHistory: "key" });
  return db;
}
