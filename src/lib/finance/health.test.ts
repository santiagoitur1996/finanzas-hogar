import { describe, expect, it } from "vitest";
import { emergencyMonths, healthScore, interpolate } from "./health";

describe("interpolate", () => {
  it("escala ascendente y descendente con topes", () => {
    expect(interpolate(1000, 2000, 0)).toBe(0.5);
    expect(interpolate(3000, 2000, 0)).toBe(1);
    expect(interpolate(-500, 2000, 0)).toBe(0);
    expect(interpolate(4000, 1000, 7000)).toBe(0.5); // utilización: menos es mejor
    expect(interpolate(500, 1000, 7000)).toBe(1);
    expect(interpolate(9000, 1000, 7000)).toBe(0);
  });
});

describe("healthScore", () => {
  it("todos los componentes a la mitad = 50 (verificado a mano)", () => {
    // ahorro 10 % → 12.5/25 · fondo 1.5 meses → 10/20 · utilización 40 % → 7.5/15
    // comprometido 60 % → 10/20 · cobertura 80 % → 10/20 · total 50/100
    const h = healthScore({ savingsRateBp: 1000, emergencyMonthsX100: 150, utilizationBp: 4000, committedIncomeBp: 6000, goalCoverageBp: 8000 });
    expect(h.components.map((c) => c.points)).toEqual([12.5, 10, 7.5, 10, 10]);
    expect(h.score).toBe(50);
    expect(h.coveredWeight).toBe(100);
    expect(h.tier).toBe("fragile");
  });

  it("todo en su mejor nivel = 100; meta cumplida cuenta completa", () => {
    const h = healthScore({ savingsRateBp: 2500, emergencyMonthsX100: 600, utilizationBp: 0, committedIncomeBp: 3000, goalCoverageBp: "done" });
    expect(h.score).toBe(100);
    expect(h.tier).toBe("solid");
  });

  it("sin datos de un componente se reescala sobre los pesos disponibles", () => {
    const h = healthScore({ savingsRateBp: 1000, emergencyMonthsX100: 150, utilizationBp: null, committedIncomeBp: 6000, goalCoverageBp: 8000 });
    expect(h.coveredWeight).toBe(85);
    expect(h.components.find((c) => c.key === "utilization")!.points).toBeNull();
    expect(h.score).toBe(50); // 42.5 / 85
  });

  it("ahorro negativo y utilización alta dan cero puntos, no negativos", () => {
    const h = healthScore({ savingsRateBp: -3000, emergencyMonthsX100: 0, utilizationBp: 9500, committedIncomeBp: 9000, goalCoverageBp: 2000 });
    expect(h.score).toBe(0);
    expect(h.tier).toBe("risk");
  });

  it("sin ningún dato no hay puntaje", () => {
    const h = healthScore({ savingsRateBp: null, emergencyMonthsX100: null, utilizationBp: null, committedIncomeBp: null, goalCoverageBp: null });
    expect(h.score).toBeNull();
    expect(h.tier).toBeNull();
  });

  it("con menos de 50 puntos medibles no hay puntaje, pero sí componentes", () => {
    const h = healthScore({ savingsRateBp: 2500, emergencyMonthsX100: null, utilizationBp: null, committedIncomeBp: null, goalCoverageBp: null });
    expect(h.score).toBeNull();
    expect(h.coveredWeight).toBe(25);
    expect(h.components[0].points).toBe(25);
    expect(healthScore({ savingsRateBp: 2500, emergencyMonthsX100: null, utilizationBp: null, committedIncomeBp: 4000, goalCoverageBp: null }).score).toBeNull(); // 45
    // 25 + 20 + 15 = 60 medibles → sí hay puntaje
    expect(healthScore({ savingsRateBp: 2500, emergencyMonthsX100: 300, utilizationBp: 1000, committedIncomeBp: null, goalCoverageBp: null }).score).toBe(100);
  });

  it("umbrales de nivel (todos los componentes medibles)", () => {
    // utilización 15 + comprometido 20 siempre completos; meta en cero; varían ahorro y fondo.
    const at = (savingsBp: number, emergency: number) => healthScore({ savingsRateBp: savingsBp, emergencyMonthsX100: emergency, utilizationBp: 0, committedIncomeBp: 0, goalCoverageBp: 0 });
    expect(at(2000, 300)).toMatchObject({ score: 80, tier: "solid" });
    expect(at(1920, 300)).toMatchObject({ score: 79, tier: "stable" });
    expect(at(400, 300)).toMatchObject({ score: 60, tier: "stable" });
    expect(at(400, 0)).toMatchObject({ score: 40, tier: "fragile" });
    expect(at(320, 0)).toMatchObject({ score: 39, tier: "risk" });
  });
});

describe("emergencyMonths", () => {
  it("fondo / gasto esencial mensual, redondeo hacia abajo", () => {
    expect(emergencyMonths(4_500_000, 1_500_000)).toBe(300);
    expect(emergencyMonths(1_000_000, 3_000_000)).toBe(33);
    expect(emergencyMonths(1_000_000, 0)).toBeNull();
    expect(emergencyMonths(-5, 100)).toBe(0);
  });
});
