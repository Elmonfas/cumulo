import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { buildSparkline } from "./sparkline";

const series = (...values: string[]) => values.map((v) => ({ close: new Decimal(v) }));

describe("buildSparkline", () => {
  it("escala del mínimo al máximo sin suavizar y calcula la variación con Decimal", () => {
    const s = buildSparkline(series("100", "120", "90", "110"), 30, 12, 1)!;
    // x: 0, 10, 20, 30 · y: 120 arriba (1), 90 abajo (11), 100 en 7,67 y 110 en 4,33.
    expect(s.path).toBe("M0.00 7.67 L10.00 1.00 L20.00 11.00 L30.00 4.33");
    expect(s.change.toString()).toBe("0.1");
  });

  it("una serie plana va por el centro y no divide entre cero", () => {
    const s = buildSparkline(series("50", "50", "50"), 20, 10)!;
    expect(s.path).toBe("M0.00 5.00 L10.00 5.00 L20.00 5.00");
    expect(s.change.isZero()).toBe(true);
  });

  it("sin al menos dos puntos no hay gráfica", () => {
    expect(buildSparkline(series("1"), 20, 10)).toBeNull();
    expect(buildSparkline([], 20, 10)).toBeNull();
  });
});
