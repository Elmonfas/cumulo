import { describe, expect, it } from "vitest";
import { isCacheUsable, mergeHistory, pointsFrom } from "./history-cache";
import type { PriceHistoryEntry } from "./models";

const entry = (from: string, dates: string[], fetchedAt = "2026-12-04T10:00:00Z"): PriceHistoryEntry => ({
  key: "yahoo:VWCE.DE",
  from,
  points: dates.map((date, i) => ({ date, close: String(100 + i) })),
  fetchedAt,
});
const now = new Date("2026-12-04T10:20:00Z");
const HALF_HOUR = 30 * 60_000;

describe("isCacheUsable", () => {
  it("sirve si cubre desde el inicio pedido y es reciente", () => {
    expect(isCacheUsable(entry("2026-11-01", ["2026-11-02"]), "2026-11-10", HALF_HOUR, now)).toBe(true);
  });

  it("no sirve si empieza más tarde de lo pedido, si es antigua o si está vacía", () => {
    expect(isCacheUsable(entry("2026-11-20", ["2026-11-20"]), "2026-11-10", HALF_HOUR, now)).toBe(false);
    expect(isCacheUsable(entry("2026-11-01", ["2026-11-02"], "2026-12-04T09:00:00Z"), "2026-11-10", HALF_HOUR, now)).toBe(false);
    expect(isCacheUsable(entry("2026-11-01", []), "2026-11-10", HALF_HOUR, now)).toBe(false);
    expect(isCacheUsable(undefined, "2026-11-10", HALF_HOUR, now)).toBe(false);
  });
});

describe("pointsFrom", () => {
  it("recorta desde el día pedido, también con puntos intradía", () => {
    const e = entry("2026-11-01", ["2026-11-02", "2026-11-03T09:00:00.000Z", "2026-11-04"]);
    expect(pointsFrom(e, "2026-11-03").map((p) => p.date)).toEqual(["2026-11-03T09:00:00.000Z", "2026-11-04"]);
    expect(pointsFrom(e, null)).toHaveLength(3);
  });
});

describe("mergeHistory", () => {
  it("un rango más corto no borra los días anteriores guardados", () => {
    const previous = entry("2025-01-01", ["2025-01-02", "2026-11-02", "2026-11-03"]);
    const merged = mergeHistory(previous, previous.key, "2026-11-01", [{ date: "2026-11-02", close: "200" }, { date: "2026-11-03", close: "201" }], "2026-12-04T11:00:00Z");
    expect(merged.from).toBe("2025-01-01");
    expect(merged.points.map((p) => [p.date, p.close])).toEqual([
      ["2025-01-02", "100"],
      ["2026-11-02", "200"],
      ["2026-11-03", "201"],
    ]);
    expect(merged.fetchedAt).toBe("2026-12-04T11:00:00Z");
  });

  it("si lo pedido empieza antes o no había nada, se queda solo lo recibido", () => {
    const fresh = [{ date: "2024-01-02", close: "90" }];
    expect(mergeHistory(entry("2025-01-01", ["2025-01-02"]), "k", "2024-01-01", fresh, "t")).toEqual({ key: "k", from: "2024-01-01", points: fresh, fetchedAt: "t" });
    expect(mergeHistory(undefined, "k", "2024-01-01", fresh, "t").points).toEqual(fresh);
  });
});
