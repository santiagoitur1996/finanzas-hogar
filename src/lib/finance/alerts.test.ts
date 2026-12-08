import { describe, expect, it } from "vitest";
import { financialAlerts, sortAlerts, type Alert } from "./alerts";
import type { StsResult } from "./sts";
import type { Checkpoint, ItemCost } from "./trip";

const sts = (value: number): StsResult => ({
  startBalance: 0,
  horizonEnd: "2027-01-22",
  minBalance: value,
  minDate: "2026-12-20",
  sts: value,
  nextIncomeDate: null,
  daysToIncome: 1,
  daily: 0,
  weekly: 0,
  committed: 0,
  timeline: [],
});

const base = { today: "2026-12-08", sts: sts(100_000), hasIncome: true, goals: [], trip: null, committedIncomeBp: 3000, cardAlerts: [] };

const item = (supplier: string): ItemCost =>
  ({ item: { id: "i", destination: "Sudáfrica", category: "hotel", supplier, currency: "USD", amount: 1, fxRate: "18", status: "booked", paymentDueDate: null }, paidCur: 0, paidMxn: 0, paidOutsideMxn: 0, pendingCur: 0, pendingMxn: 0, rateUsed: "18", rateSource: "item" }) as ItemCost;

const checkpoint = (date: string, shortfall: number): Checkpoint => ({ date, items: [item("Hotel Sabi")], cumulative: shortfall, funded: shortfall === 0, shortfall, requiredMonthly: 0 });

describe("financialAlerts", () => {
  it("sin problemas no hay alertas", () => {
    expect(financialAlerts(base)).toEqual([]);
  });

  it("déficit de StS es urgente y va primero", () => {
    const a = financialAlerts({ ...base, sts: sts(-250_000), cardAlerts: [{ level: "info", title: "Anualidad", detail: "" }] });
    expect(a[0]).toMatchObject({ level: "critical", title: "Déficit de $2,500.00", href: "/calendario" });
    expect(a[0].detail).toContain("20 dic");
    expect(a[1].title).toBe("Anualidad");
  });

  it("luna de miel: costo arriba del tope y pago no cubierto según cercanía", () => {
    const trip = { name: "Luna de miel", href: "/luna-de-miel", cost: 46_000_000, cap: 45_000_000, checkpoints: [checkpoint("2026-12-20", 0), checkpoint("2027-01-05", 1_500_000)] };
    const a = financialAlerts({ ...base, trip });
    const gap = a.find((x) => x.title.includes("faltan"))!;
    expect(gap).toMatchObject({ level: "critical", title: "Luna de miel: faltan $15,000.00 para el pago del 5 ene" }); // 28 días
    expect(gap.detail).toContain("Hotel Sabi");
    expect(a.find((x) => x.title.includes("tope"))).toMatchObject({ level: "warning", detail: expect.stringContaining("$10,000.00 de más") });

    const later = financialAlerts({ ...base, trip: { ...trip, cost: 1, checkpoints: [checkpoint("2027-01-20", 100)] } }); // 43 días
    expect(later).toHaveLength(1);
    expect(later[0].level).toBe("warning");
    const far = financialAlerts({ ...base, trip: { ...trip, cost: 1, checkpoints: [checkpoint("2027-03-01", 100)] } }); // > 60 días
    expect(far).toEqual([]);
  });

  it("metas en riesgo, ingreso comprometido y sin ingreso", () => {
    const a = financialAlerts({
      ...base,
      hasIncome: false,
      committedIncomeBp: 8200,
      goals: [
        { name: "Auto", href: "/metas/a", risk: "high", coverageBp: 4500, requiredMonthly: 1_000_000 },
        { name: "Viaje", href: "/metas/b", risk: "medium", coverageBp: 9500, requiredMonthly: 1 },
        { name: "Fondo", href: "/metas/c", risk: "low", coverageBp: 20000, requiredMonthly: 1 },
      ],
    });
    expect(a.map((x) => [x.level, x.title])).toEqual([
      ["critical", "82 % de tu ingreso ya está comprometido"],
      ["warning", "Auto: riesgo alto"],
      ["info", "Viaje: ritmo justo"],
      ["info", "Registra tu ingreso"],
    ]);
    expect(a[1].detail).toBe("Tu capacidad cubre 45 % de los $10,000.00/mes que necesitas.");
    expect(financialAlerts({ ...base, committedIncomeBp: 6000 })[0].level).toBe("warning");
    expect(financialAlerts({ ...base, committedIncomeBp: 5900 })).toEqual([]);
  });
});

describe("sortAlerts", () => {
  it("por severidad y estable dentro del nivel", () => {
    const a: Alert[] = [
      { level: "info", title: "i1", detail: "" },
      { level: "critical", title: "c1", detail: "" },
      { level: "info", title: "i2", detail: "" },
      { level: "warning", title: "w1", detail: "" },
      { level: "critical", title: "c2", detail: "" },
    ];
    expect(sortAlerts(a).map((x) => x.title)).toEqual(["c1", "c2", "w1", "i1", "i2"]);
  });
});
