import { describe, expect, it } from "vitest";
import { calendarWeeks, deficitActions, liquidityBreakdown, recurringEvents, safeToSpend, type CashEvent, type ScheduledRule } from "./sts";

const today = "2026-12-08";
const events: CashEvent[] = [
  { date: "2026-12-10", amount: -1_200_000, label: "Renta", kind: "recurring" },
  { date: "2026-12-15", amount: 2_500_000, label: "Nómina", kind: "income" },
  { date: "2026-12-15", amount: -500_000, label: "Luna de miel", kind: "contribution", goalId: "g1" },
  { date: "2026-12-25", amount: -800_000, label: "Pago Amex", kind: "card" },
  { date: "2026-12-30", amount: 2_500_000, label: "Nómina", kind: "income" },
  { date: "2026-12-20", amount: -9_999_999, label: "Hotel (cubierto por apartado)", kind: "trip", informational: true },
];

describe("safeToSpend", () => {
  const r = safeToSpend({ startBalance: 3_000_000, events, buffer: 300_000, horizonDays: 45, today });

  it("StS = mínimo del saldo proyectado − colchón (salidas antes que ingresos el mismo día)", () => {
    // 30,000 − 12,000 = 18,000 → día 15: −5,000 = 13,000 (mínimo) → +25,000
    expect([r.minBalance, r.minDate, r.sts]).toEqual([1_300_000, "2026-12-15", 1_000_000]);
  });

  it("diario y semanal hasta el siguiente ingreso confirmado", () => {
    expect([r.nextIncomeDate, r.daysToIncome, r.daily, r.weekly]).toEqual(["2026-12-15", 7, 142_857, 999_999]);
  });

  it("comprometido = salidas antes del próximo ingreso; los informativos no cuentan", () => {
    expect(r.committed).toBe(1_200_000);
    expect(r.timeline.at(-1)!.balance).toBe(3_000_000 - 1_200_000 + 2_500_000 - 500_000 - 800_000 + 2_500_000);
  });

  it("déficit: sugiere pausar aportaciones y liberar apartados de la meta menos prioritaria primero", () => {
    const d = safeToSpend({ startBalance: 1_000_000, events, buffer: 300_000, horizonDays: 45, today });
    expect(d.sts).toBe(-1_000_000);
    const actions = deficitActions({
      deficit: -d.sts,
      events,
      minDate: d.minDate,
      goals: [
        { id: "g1", name: "Luna de miel", priority: 1, allocatedInScope: 5_000_000 },
        { id: "g2", name: "Pantalla", priority: 4, allocatedInScope: 200_000 },
      ],
    });
    expect(actions.map((a) => a.impact)).toEqual([500_000, 200_000, 1_000_000, 0]);
    expect(actions[1].text).toContain("Pantalla");
  });
});

describe("recurringEvents", () => {
  const base = { startDate: "2026-01-01", frequency: "semimonthly" as const, dayOfMonth: 15, secondDay: 31, accountId: "a" };
  const rules: ScheduledRule[] = [
    { ...base, id: "n", type: "income", amount: 2_500_000, certainty: "confirmed", label: "Nómina" },
    { ...base, id: "b", type: "income", amount: 1_000_000, certainty: "expected", label: "Bono" },
    { ...base, id: "r", type: "expense", amount: 100_000, certainty: "confirmed", label: "Gym", frequency: "monthly", dayOfMonth: 15, secondDay: null },
  ];
  it("solo ingresos confirmados; omite lo de hoy ya registrado", () => {
    const ev = recurringEvents(rules, new Set(["r"]), "2026-12-15", "2026-12-31");
    expect(ev.map((e) => [e.date, e.amount])).toEqual([
      ["2026-12-15", 2_500_000],
      ["2026-12-31", 2_500_000],
    ]);
  });
});

describe("liquidez y calendario", () => {
  it("liquidez = comprometido + fondo + apartados + libre", () => {
    expect(liquidityBreakdown(10_000_000, 3_000_000, 4_000_000, 1_200_000).free).toBe(1_800_000);
  });
  it("marca semanas con concentración de pagos", () => {
    const w = calendarWeeks(events, today, "2027-01-03");
    expect(w.map((x) => x.start)).toEqual(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
    // Semana del 14: renta no, pero sí el hotel de $99,999.99 (los pagos a proveedores cuentan para concentración).
    expect(w.map((x) => x.heavy)).toEqual([false, true, false, false]);
  });
});
