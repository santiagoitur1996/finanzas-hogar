import { describe, expect, it } from "vitest";
import {
  allocateEvenly,
  applyBasisPoints,
  centsToDecimalString,
  convert,
  formatMoney,
  parseCents,
  ratio,
  sum,
} from "./money";

describe("parseCents", () => {
  it.each([
    ["1,234.56", 123456],
    ["$1,234.5", 123450],
    ["-20", -2000],
    ["0.1", 10],
    [".5", 50],
    ["450000", 45_000_000],
    [" $ 12,000.00 ", 1_200_000],
    ["1.005", 100], // half-even: 100.5 → 100
    ["1.015", 102], // 101.5 → 102
    ["1.0051", 101], // más de la mitad → arriba
    ["999999999999.99", 99_999_999_999_999],
  ])("%s → %i centavos", (input, expected) => {
    expect(parseCents(input)).toBe(expected);
  });

  it("acepta números de PostgREST sin errores de flotante", () => {
    expect(parseCents(0.1 + 0.2)).toBe(30);
    expect(parseCents(1234.56)).toBe(123456);
    expect(parseCents(-0.07)).toBe(-7);
  });

  it.each(["", "abc", "1.2.3", "$", "1e5", "--1"])("rechaza %j", (input) => {
    expect(() => parseCents(input)).toThrow(RangeError);
  });
});

describe("centsToDecimalString", () => {
  it.each([
    [123456, "1234.56"],
    [5, "0.05"],
    [-7, "-0.07"],
    [0, "0.00"],
  ])("%i → %s", (cents, expected) => {
    expect(centsToDecimalString(cents)).toBe(expected);
  });

  it("es inversa de parseCents", () => {
    for (const c of [1, 99, 100, 12_345_678, -450_000_00]) {
      expect(parseCents(centsToDecimalString(c))).toBe(c);
    }
  });
});

describe("aritmética", () => {
  it("suma exacta donde el flotante falla", () => {
    expect(sum([10, 20])).toBe(30); // 0.10 + 0.20
    expect(sum(Array(1000).fill(1))).toBe(1000);
  });

  it("rechaza centavos no enteros", () => {
    expect(() => sum([0.5])).toThrow(RangeError);
  });
});

describe("allocateEvenly (MSI)", () => {
  it("10,000 a 3 meses: centavos sobrantes a la primera", () => {
    expect(allocateEvenly(1_000_000, 3)).toEqual([333_334, 333_333, 333_333]);
  });

  it("el reparto siempre suma el total", () => {
    for (const [total, n] of [
      [1_999_999, 12],
      [100, 24],
      [7, 3],
      [45_000_000, 18],
    ]) {
      const parts = allocateEvenly(total, n);
      expect(parts).toHaveLength(n);
      expect(sum(parts)).toBe(total);
      expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
    }
  });

  it("maneja negativos (reembolso de un MSI)", () => {
    expect(allocateEvenly(-1_000_000, 3)).toEqual([-333_334, -333_333, -333_333]);
  });

  it("rechaza plazos inválidos", () => {
    expect(() => allocateEvenly(100, 0)).toThrow();
    expect(() => allocateEvenly(100, 1.5)).toThrow();
  });
});

describe("convert (tipo de cambio)", () => {
  it("USD 1,200.00 a 17.85 = MXN 21,420.00", () => {
    expect(convert(120_000, "17.85")).toBe(2_142_000);
  });

  it("usa 8 decimales de la tasa y redondea half-even", () => {
    // ZAR 15,000.00 × 0.98765432 = 14,814.8148 → 14,814.81
    expect(convert(1_500_000, "0.98765432")).toBe(1_481_481);
    // 1 centavo × 0.5 = 0.5 → 0 (par); 3 × 0.5 = 1.5 → 2 (par)
    expect(convert(1, "0.5")).toBe(0);
    expect(convert(3, "0.5")).toBe(2);
  });

  it("rechaza tasas cero o negativas", () => {
    expect(() => convert(100, "0")).toThrow();
    expect(() => convert(100, "-1")).toThrow();
  });
});

describe("porcentajes y proporciones", () => {
  it("contingencia de 8 % sobre 450,000", () => {
    expect(applyBasisPoints(45_000_000, 800)).toBe(3_600_000);
  });

  it("requerido diario: 450,000 / 291 días", () => {
    expect(ratio(45_000_000, 1, 291)).toBe(154_639); // 1,546.39
  });
});

describe("formatMoney", () => {
  it("formato es-MX", () => {
    expect(formatMoney(123_456_78)).toBe("$123,456.78");
    expect(formatMoney(-5_000)).toBe("-$50.00");
    expect(formatMoney(120_000, "USD")).toMatch(/USD\s?1,200\.00/);
  });
});
