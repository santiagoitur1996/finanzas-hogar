import { describe, expect, it } from "vitest";
import { simulateMsi } from "./msi";

describe("simulateMsi", () => {
  it("12 MSI de $12,000 al 10 % anual vs 5 % de descuento de contado", () => {
    // Saldo invertido mes a mes: 12,000; 11,000; …; 1,000 → Σ = 78,000. 78,000 × 10 % / 12 = $650.
    const r = simulateMsi({ price: 1_200_000, months: 12, cashDiscountBp: 500, annualYieldBp: 1000 });
    expect(r.monthly).toBe(100_000);
    expect(r.yieldBenefit).toBe(65_000);
    expect(r.discount).toBe(60_000);
    expect(r.cashPrice).toBe(1_140_000);
    expect(r.msiAdvantage).toBe(5_000);
  });

  it("sin rendimiento, cualquier descuento hace preferible el contado", () => {
    const r = simulateMsi({ price: 600_000, months: 6, cashDiscountBp: 100, annualYieldBp: 0 });
    expect(r.yieldBenefit).toBe(0);
    expect(r.msiAdvantage).toBe(-6_000);
  });

  it("centavos residuales en la primera mensualidad", () => {
    expect(simulateMsi({ price: 100_000, months: 3, cashDiscountBp: 0, annualYieldBp: 0 }).monthly).toBe(33_334);
  });
});
