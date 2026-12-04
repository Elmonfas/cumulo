import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { annualizedVolatility, extremes, maxDrawdown, movingAverage } from "./technical";

const d = (...values: (number | string)[]) => values.map((v) => new Decimal(v));

describe("movingAverage", () => {
  it("media de los últimos n puntos y null al principio", () => {
    expect(movingAverage(d(1, 2, 3, 4, 5), 3).map((v) => v?.toString() ?? null)).toEqual([null, null, "2", "3", "4"]);
  });

  it("con ventana 1 es la propia serie", () => {
    expect(movingAverage(d(10, 20), 1).map((v) => v?.toString())).toEqual(["10", "20"]);
  });
});

describe("extremes", () => {
  it("máximo y mínimo con su posición (el primero si se repiten)", () => {
    const r = extremes(d(5, 9, 2, 9, 2));
    expect([r?.max.index, r?.max.value.toString(), r?.min.index, r?.min.value.toString()]).toEqual([1, "9", 2, "2"]);
    expect(extremes([])).toBeNull();
  });
});

describe("maxDrawdown", () => {
  it("la mayor caída desde un máximo previo, no la del máximo absoluto", () => {
    // 100 → 80 es −20 %; luego 120 → 102 es −15 %.
    const r = maxDrawdown(d(100, 80, 90, 120, 102, 110));
    expect([r?.ratio.toString(), r?.peak, r?.trough]).toEqual(["-0.2", 0, 1]);
  });

  it("si solo sube, la caída es 0", () => {
    expect(maxDrawdown(d(1, 2, 3))?.ratio.toString()).toBe("0");
  });
});

describe("annualizedVolatility", () => {
  it("desviación típica muestral de las variaciones × √252", () => {
    // Variaciones alternas de +1 % y −1 % (20 cierres → 19 variaciones).
    const closes: Decimal[] = [new Decimal(100)];
    for (let i = 1; i < 20; i++) closes.push(closes[i - 1].times(i % 2 ? "1.01" : "0.99"));
    const vol = annualizedVolatility(closes, 252)!;
    // Media de 10×(+0,01) y 9×(−0,01) = 0,01/19; desviación ≈ 0,010259. × √252 ≈ 0,16286.
    expect(vol.toDecimalPlaces(4).toString()).toBe("0.1629");
  });

  it("sin cierres suficientes no da número", () => {
    expect(annualizedVolatility(d(1, 2, 3), 252)).toBeNull();
  });
});
