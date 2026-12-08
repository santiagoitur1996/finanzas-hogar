import { describe, expect, it } from "vitest";
import { monthlyTotals, signedAmount, summarize, type CategoryInfo, type SummaryTxn } from "./transactions";
import { normalizeMerchant, suggestCategory, topCategories } from "./categorize";

const cats: CategoryInfo[] = [
  { id: "rest", parentId: null, nature: "discretionary" },
  { id: "cafe", parentId: "rest", nature: "discretionary" },
  { id: "super", parentId: null, nature: "essential" },
  { id: "luna", parentId: null, nature: "extraordinary" },
];

describe("summarize", () => {
  const txns: SummaryTxn[] = [
    { date: "2026-12-01", amount: 3_000_000, type: "income", categoryId: null },
    { date: "2026-12-02", amount: -150_000, type: "expense", categoryId: "super" },
    { date: "2026-12-03", amount: -8_000, type: "expense", categoryId: "cafe" },
    { date: "2026-12-04", amount: -50_000, type: "expense", categoryId: "rest" },
    { date: "2026-12-05", amount: 10_000, type: "expense", categoryId: "rest" }, // reembolso
    { date: "2026-12-06", amount: -2_000_000, type: "expense", categoryId: "luna" },
    { date: "2026-12-07", amount: -100_000, type: "transfer_out", categoryId: null },
    { date: "2026-12-08", amount: -500, type: "adjustment", categoryId: null },
    { date: "2027-01-01", amount: -99_999, type: "expense", categoryId: "super" },
  ];

  it("ingreso, gasto, neto y tasa de ahorro del periodo", () => {
    const s = summarize(txns, cats, { from: "2026-12-01", to: "2026-12-31" });
    expect(s.income).toBe(3_000_000);
    expect(s.expense).toBe(2_198_000);
    expect(s.net).toBe(802_000);
    expect(s.savingsRateBp).toBe(2673); // 26.73 %
  });

  it("subcategorías suman en su raíz; reembolsos restan", () => {
    const s = summarize(txns, cats, { to: "2026-12-31" });
    expect(s.expenseByCategory.rest).toBe(48_000); // 8,000 + 50,000 − 10,000 (en centavos)
    expect(s.expenseByNature).toEqual({ essential: 150_000, discretionary: 48_000, extraordinary: 2_000_000, none: 0 });
  });

  it("sin ingresos la tasa de ahorro es null", () => {
    expect(summarize([], cats).savingsRateBp).toBeNull();
  });

  it("totales mensuales excluyen transferencias y ajustes", () => {
    const m = monthlyTotals(txns);
    expect(m.get("2026-12")).toEqual({ income: 3_000_000, expense: 2_198_000 });
    expect(m.get("2027-01")).toEqual({ income: 0, expense: 99_999 });
  });
});

describe("signedAmount", () => {
  it("gasto negativo, ingreso positivo, reembolso invierte", () => {
    expect(signedAmount("expense", 500)).toBe(-500);
    expect(signedAmount("income", 500)).toBe(500);
    expect(signedAmount("expense", 500, true)).toBe(500);
    expect(() => signedAmount("expense", 0)).toThrow();
  });
});

describe("categorización", () => {
  it("normaliza comercios de estados de cuenta", () => {
    expect(normalizeMerchant("UBER *TRIP 1234")).toBe("uber");
    expect(normalizeMerchant("Starbucks Café Polanco")).toBe("starbucks cafe polanco");
    expect(normalizeMerchant("OXXO 4512 CDMX")).toBe("oxxo");
  });

  it("sugiere la categoría más usada para el comercio", () => {
    const history = [
      { merchant: "Uber", categoryId: "transporte", date: "2026-11-01" },
      { merchant: "UBER *TRIP 9", categoryId: "transporte", date: "2026-11-05" },
      { merchant: "Uber Eats", categoryId: "rest", date: "2026-11-06" },
      { merchant: "Walmart", categoryId: "super", date: "2026-11-07" },
    ];
    expect(suggestCategory("uber", history)).toBe("transporte");
    expect(suggestCategory("Uber Eats", history)).toBe("rest");
    expect(suggestCategory("Liverpool", history)).toBeNull();
  });

  it("top de categorías para captura rápida", () => {
    expect(topCategories([{ categoryId: "a" }, { categoryId: "b" }, { categoryId: "b" }, { categoryId: null }], 1)).toEqual(["b"]);
  });
});
