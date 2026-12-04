import type { BackupData } from "@/domain/backup";
import type { Goal } from "@/domain/goals";
import type { Asset, PriceAlert, PriceCacheEntry, PriceHistoryEntry, PriceSource, Settings, Transaction, WatchItem } from "@/domain/models";

/**
 * Contratos de acceso a datos. La UI solo conoce estas interfaces; hoy las
 * implementa Dexie y mañana podría hacerlo otro backend sin tocar la UI.
 */
export interface AssetRepository {
  list(): Promise<Asset[]>;
  get(id: string): Promise<Asset | undefined>;
  findBySource(priceSource: PriceSource, priceSourceId: string): Promise<Asset | undefined>;
  add(asset: Omit<Asset, "id">): Promise<Asset>;
  update(id: string, changes: Partial<Omit<Asset, "id">>): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface TransactionRepository {
  /** Ordenadas por fecha ascendente. */
  list(): Promise<Transaction[]>;
  listByAsset(assetId: string): Promise<Transaction[]>;
  get(id: string): Promise<Transaction | undefined>;
  add(transaction: Omit<Transaction, "id">): Promise<Transaction>;
  bulkAdd(transactions: Omit<Transaction, "id">[]): Promise<Transaction[]>;
  update(id: string, changes: Partial<Omit<Transaction, "id">>): Promise<void>;
  remove(id: string): Promise<void>;
  /** Devuelve los hashes de importación que ya existen de entre los dados. */
  existingImportHashes(hashes: string[]): Promise<Set<string>>;
}

export interface PriceCacheRepository {
  list(): Promise<PriceCacheEntry[]>;
  get(assetId: string): Promise<PriceCacheEntry | undefined>;
  put(entry: PriceCacheEntry): Promise<void>;
  bulkPut(entries: PriceCacheEntry[]): Promise<void>;
}

/** Caché de históricos de precios (datos públicos; no entra en el backup). */
export interface PriceHistoryRepository {
  get(key: string): Promise<PriceHistoryEntry | undefined>;
  put(entry: PriceHistoryEntry): Promise<void>;
}

export interface SettingsRepository {
  get(): Promise<Settings>;
  update(changes: Partial<Settings>): Promise<Settings>;
}

export interface AlertRepository {
  list(): Promise<PriceAlert[]>;
  listByAsset(assetId: string): Promise<PriceAlert[]>;
  add(alert: Omit<PriceAlert, "id" | "createdAt">): Promise<PriceAlert>;
  markTriggered(id: string, price: string, at: string): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface WatchlistRepository {
  list(): Promise<WatchItem[]>;
  add(assetId: string): Promise<WatchItem>;
  setBaseline(assetId: string, price: string): Promise<void>;
  remove(assetId: string): Promise<void>;
}

export interface GoalRepository {
  /** Ordenados por fecha objetivo. */
  list(): Promise<Goal[]>;
  add(goal: Omit<Goal, "id" | "createdAt">): Promise<Goal>;
  update(id: string, changes: Partial<Omit<Goal, "id" | "createdAt">>): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface BackupRepository {
  exportAll(): Promise<BackupData>;
  /** Sustituye todos los datos por los del backup, de forma atómica. */
  importAll(data: BackupData): Promise<void>;
}

export interface Repositories {
  assets: AssetRepository;
  transactions: TransactionRepository;
  priceCache: PriceCacheRepository;
  priceHistory: PriceHistoryRepository;
  settings: SettingsRepository;
  alerts: AlertRepository;
  watchlist: WatchlistRepository;
  goals: GoalRepository;
  backup: BackupRepository;
}
