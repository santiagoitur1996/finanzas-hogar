import { describe, expect, it } from "vitest";
import { monthlyEquivalent, occurrences, type RecurringRule } from "./recurrence";

const base: Omit<RecurringRule, "frequency"> = {
  id: "r",
  type: "income",
  amount: 1_500_000,
  startDate: "2026-12-01",
  certainty: "confirmed",
};

describe("occurrences", () => {
  it("nómina quincenal 15 y último día del mes (febrero = 28)", () => {
    const r: RecurringRule = { ...base, frequency: "semimonthly", dayOfMonth: 15, secondDay: 31 };
    expect(occurrences(r, "2027-01-01", "2027-02-28").map((o) => o.date)).toEqual([
      "2027-01-15",
      "2027-01-31",
      "2027-02-15",
      "2027-02-28",
    ]);
  });

  it("mensual el día 31 se acota a fin de mes", () => {
    const r: RecurringRule = { ...base, frequency: "monthly", dayOfMonth: 31 };
    expect(occurrences(r, "2027-02-01", "2027-04-30").map((o) => o.date)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
  });

  it("cada 14 días anclado a la fecha de inicio", () => {
    const r: RecurringRule = { ...base, frequency: "biweekly", startDate: "2026-12-04" };
    expect(occurrences(r, "2026-12-10", "2027-01-10").map((o) => o.date)).toEqual(["2026-12-18", "2027-01-01"]);
  });

  it("semanal", () => {
    const r: RecurringRule = { ...base, frequency: "weekly", startDate: "2026-12-07" };
    expect(occurrences(r, "2026-12-01", "2026-12-21").map((o) => o.date)).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
  });

  it("anual (anualidad de tarjeta en marzo)", () => {
    const r: RecurringRule = { ...base, type: "expense", frequency: "yearly", startDate: "2026-03-10" };
    expect(occurrences(r, "2026-12-01", "2028-12-31").map((o) => o.date)).toEqual(["2027-03-10", "2028-03-10"]);
  });

  it("respeta inicio y fin de la regla", () => {
    const r: RecurringRule = { ...base, frequency: "monthly", dayOfMonth: 5, startDate: "2027-01-10", endDate: "2027-04-05" };
    expect(occurrences(r, "2026-12-01", "2027-12-31").map((o) => o.date)).toEqual(["2027-02-05", "2027-03-05", "2027-04-05"]);
  });

  it("rango vacío", () => {
    const r: RecurringRule = { ...base, frequency: "monthly", dayOfMonth: 1, endDate: "2026-12-31" };
    expect(occurrences(r, "2027-01-01", "2027-12-31")).toEqual([]);
  });
});

describe("monthlyEquivalent", () => {
  it.each([
    ["semimonthly", 1_500_000, 3_000_000],
    ["weekly", 120_000, 520_000],
    ["biweekly", 1_000_000, 2_166_667],
    ["yearly", 120_000, 10_000],
    ["monthly", 99_900, 99_900],
  ] as const)("%s %i → %i", (frequency, amount, expected) => {
    expect(monthlyEquivalent({ frequency, amount })).toBe(expected);
  });
});
