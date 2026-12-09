import { describe, expect, it } from "vitest";
import type { ExpectedIncome } from "./expected";
import { monthlyProjection, projectionMonths } from "./projection";

const e = (id: string, expectedDate: string, amount: number, extra: Partial<ExpectedIncome> = {}): ExpectedIncome => ({
  id,
  description: id,
  amount,
  expectedDate,
  cancelled: false,
  received: null,
  ...extra,
});

describe("proyección por mes", () => {
  const expected = [
    e("vencida", "2026-12-05", 300_000),
    e("dic", "2026-12-20", 1_500_000),
    e("recibida", "2026-12-10", 999_999, { received: { amount: 999_999, date: "2026-12-07" } }),
    e("cancelada", "2026-12-22", 888_888, { cancelled: true }),
    e("ene", "2027-01-20", 1_000_000, { goalId: "luna" }),
  ];
  const rows = monthlyProjection({
    today: "2026-12-08",
    months: 3,
    income: [
      { date: "2026-11-30", amount: 2_000_000 }, // antes de hoy: no cuenta
      { date: "2026-12-15", amount: 2_000_000 },
      { date: "2026-12-31", amount: 2_000_000 },
      { date: "2027-01-15", amount: 2_000_000 },
      { date: "2027-01-31", amount: 2_000_000 },
      { date: "2027-02-15", amount: 2_000_000 },
      { date: "2027-02-28", amount: 2_000_000 },
    ],
    expected,
    fixed: [
      { date: "2026-12-15", amount: 300_000 },
      { date: "2027-01-15", amount: 300_000 },
    ],
    cards: [
      { date: "2026-12-15", amount: 3_092_108 },
      { date: "2027-01-15", amount: 2_200_000 },
      { date: "2027-02-15", amount: 150_000 },
    ],
    savings: [{ date: "2026-12-31", amount: 500_000 }],
    payDays: { first: 15, second: 31 },
    discretionaryLimit: 700_000,
    currentRemaining: 580_000,
  });

  it("mes en curso: de hoy a fin de mes; salidas = lo que queda de la quincena + una por cada pago futuro", () => {
    expect(rows[0]).toMatchObject({ month: "2026-12", from: "2026-12-08", to: "2026-12-31", partial: true });
    expect(rows[0].income).toBe(4_000_000);
    expect(rows[0].salidas).toBe(580_000 + 2 * 700_000);
    // Esperadas pendientes del mes + la vencida (aún puede llegar); sin recibidas ni canceladas.
    expect(rows[0].expected).toBe(1_800_000);
    expect(rows[0].secure).toBe(4_000_000 - 300_000 - 3_092_108 - 500_000 - 1_980_000);
    expect(rows[0].withExpected).toBe(rows[0].secure + 1_800_000);
  });

  it("meses siguientes: mes completo, dos quincenas de salidas", () => {
    expect(rows[1]).toMatchObject({ month: "2027-01", from: "2027-01-01", to: "2027-01-31", partial: false, income: 4_000_000, expected: 1_000_000, cards: 2_200_000, salidas: 1_400_000 });
    expect(rows[1].secure).toBe(4_000_000 - 300_000 - 2_200_000 - 1_400_000);
    // La comisión de enero va a la meta: se aparta, no queda libre.
    expect(rows[1].expectedToGoal).toBe(1_000_000);
    expect(rows[1].withExpected).toBe(rows[1].secure);
    expect(rows[0].expectedToGoal).toBe(0);
    expect(rows[2]).toMatchObject({ month: "2027-02", to: "2027-02-28", expected: 0, salidas: 1_400_000, cards: 150_000 });
    expect(rows[2].withExpected).toBe(rows[2].secure);
  });

  it("sin plan de quincena no se proyectan salidas", () => {
    const r = monthlyProjection({ today: "2026-12-08", months: 1, income: [], expected: [], fixed: [], cards: [], savings: [], payDays: null, discretionaryLimit: 700_000, currentRemaining: 500_000 });
    expect(r[0].salidas).toBe(0);
  });

  it("si hoy es día de pago, esa quincena ya está en lo que queda de la actual", () => {
    const r = monthlyProjection({ today: "2026-12-15", months: 1, income: [], expected: [], fixed: [], cards: [], savings: [], payDays: { first: 15, second: 31 }, discretionaryLimit: 700_000, currentRemaining: 700_000 });
    expect(r[0].salidas).toBe(700_000 + 700_000); // la actual + la del 31
  });

  it("meses a proyectar: mínimo 3, hasta la última comisión esperada, máximo 12", () => {
    expect(projectionMonths("2026-12-08", [])).toBe(3);
    expect(projectionMonths("2026-12-08", expected)).toBe(3);
    expect(projectionMonths("2026-12-08", [e("x", "2027-06-15", 1)])).toBe(7);
    expect(projectionMonths("2026-12-08", [e("x", "2028-06-15", 1)])).toBe(12);
    expect(projectionMonths("2026-12-08", [e("x", "2027-06-15", 1, { cancelled: true })])).toBe(3);
  });
});
