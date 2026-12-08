import { describe, expect, it } from "vitest";
import { goalProgress, goalTimeline, type Goal, type GoalEntry } from "./goals";

const goal: Goal = { id: "g", name: "Luna de miel", type: "honeymoon", targetAmount: 40_000_000, startDate: "2026-01-01", deadline: "2027-01-01", priority: 1 };
const entries: GoalEntry[] = [
  { date: "2026-03-01", amount: 10_000_000, kind: "allocation" },
  { date: "2026-05-01", amount: 1_000_000, kind: "external" },
  { date: "2026-06-15", amount: 5_000_000, kind: "allocation" },
  // Anticipo de $20,000 pagado desde el apartado: −apartado +pagado
  { date: "2026-06-20", amount: -2_000_000, kind: "allocation" },
  { date: "2026-06-20", amount: 2_000_000, kind: "payment" },
];

describe("goalProgress", () => {
  const p = goalProgress({ goal, entries, externalPromised: 4_000_000, plannedMonthly: 0, today: "2026-07-02" });

  it("pagar desde el apartado no cambia el progreso (sin doble conteo)", () => {
    expect([p.allocated, p.paid, p.externalReceived, p.progress]).toEqual([13_000_000, 2_000_000, 1_000_000, 16_000_000]);
    expect(p.pending).toBe(24_000_000);
    expect(p.pendingOwn).toBe(20_000_000); // descuenta $40,000 prometidos por terceros
    expect(p.progressBp).toBe(4000);
  });

  it("requerido, curva lineal y ritmo real (verificado a mano)", () => {
    expect(p.daysLeft).toBe(183);
    expect(p.requiredMonthly).toBe(3_326_776); // 200,000 × 30.44 / 183
    expect(p.expectedToday).toBe(19_945_205); // 400,000 × 182/365
    expect(p.deviation).toBe(16_000_000 - 19_945_205);
    expect(p.realPaceMonthly).toBe(2_029_333); // 60,000 en 90 días × 30.44/90
  });

  it("cobertura < 90 % = riesgo alto, con fecha estimada al ritmo real", () => {
    expect(p.capacitySource).toBe("pace");
    expect(p.coverageBp).toBe(Math.round((2_029_333 * 10_000) / 3_326_776));
    expect(p.risk).toBe("high");
    expect(p.estimatedDate).toBe("2027-04-29"); // +301 días
  });

  it("un plan de aportación suficiente baja el riesgo", () => {
    const q = goalProgress({ goal, entries, externalPromised: 4_000_000, plannedMonthly: 3_700_000, today: "2026-07-02" });
    expect(q.capacitySource).toBe("plan");
    expect(q.risk).toBe("low");
  });

  it("meta cumplida y meta vencida", () => {
    expect(goalProgress({ goal, entries: [{ date: "2026-02-01", amount: 40_000_000, kind: "allocation" }], externalPromised: 0, plannedMonthly: 0, today: "2026-03-01" }).risk).toBe("done");
    expect(goalProgress({ goal, entries, externalPromised: 0, plannedMonthly: 9_999_999, today: "2027-02-01" }).risk).toBe("high");
  });

  it("ignora movimientos con fecha futura", () => {
    const r = goalProgress({ goal, entries: [{ date: "2026-12-01", amount: 1_000, kind: "allocation" }], externalPromised: 0, plannedMonthly: 0, today: "2026-07-02" });
    expect(r.progress).toBe(0);
  });
});

describe("goalTimeline", () => {
  it("real hasta hoy, ruta lineal hasta la fecha límite", () => {
    const t = goalTimeline(goal, entries, "2026-07-02");
    expect(t).toHaveLength(13);
    expect(t[0]).toEqual({ month: "2026-01", actual: 0, ideal: Math.round((40_000_000 * 30) / 365) });
    expect(t[6]).toMatchObject({ month: "2026-07", actual: 16_000_000 });
    expect(t[7].actual).toBeNull();
    expect(t[12]).toMatchObject({ month: "2027-01", ideal: 40_000_000 });
  });
});
