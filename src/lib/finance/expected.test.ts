import { describe, expect, it } from "vitest";
import { expectedByMonth, expectedStatus, overdueExpected, pendingBetween, type ExpectedIncome } from "./expected";

const e = (id: string, expectedDate: string, amount: number, extra: Partial<ExpectedIncome> = {}): ExpectedIncome => ({
  id,
  description: `Comisión ${id}`,
  amount,
  expectedDate,
  cancelled: false,
  received: null,
  ...extra,
});

const items = [
  e("a", "2026-12-20", 1_500_000),
  e("b", "2026-12-05", 800_000, { received: { amount: 920_000, date: "2026-12-06" } }),
  e("c", "2026-12-01", 300_000),
  e("d", "2027-01-15", 2_000_000),
  e("x", "2026-12-10", 999_999, { cancelled: true }),
];

describe("ingresos esperados", () => {
  it("estado derivado", () => {
    expect(items.map(expectedStatus)).toEqual(["expected", "received", "expected", "expected", "cancelled"]);
    // Cancelado gana aunque tenga ingreso (no debería pasar, pero no se cuenta doble).
    expect(expectedStatus(e("y", "2026-12-01", 1, { cancelled: true, received: { amount: 1, date: "2026-12-01" } }))).toBe("cancelled");
  });

  it("agrupa por mes, ordena y separa pendiente de recibido (monto real vs estimado)", () => {
    const months = expectedByMonth(items);
    expect(months.map((m) => m.month)).toEqual(["2026-12", "2027-01"]);
    expect(months[0]).toMatchObject({ pending: 1_800_000, received: 920_000, receivedEstimate: 800_000 });
    expect(months[0].items.map((i) => i.id)).toEqual(["c", "b", "a"]);
    expect(months[1]).toMatchObject({ pending: 2_000_000, received: 0, receivedEstimate: 0 });
  });

  it("vencidos: esperados con fecha pasada, sin recibidos ni cancelados", () => {
    expect(overdueExpected(items, "2026-12-08").map((i) => i.id)).toEqual(["c"]);
    expect(overdueExpected(items, "2026-12-20").map((i) => i.id)).toEqual(["c"]);
    expect(overdueExpected(items, "2026-12-21").map((i) => i.id)).toEqual(["a", "c"]);
  });

  it("pendiente en un rango (inclusivo)", () => {
    expect(pendingBetween(items, "2026-12-01", "2026-12-20")).toBe(1_800_000);
    expect(pendingBetween(items, "2026-12-02", "2026-12-19")).toBe(0);
    expect(pendingBetween(items, "2026-12-01", "2027-12-31")).toBe(3_800_000);
  });
});
