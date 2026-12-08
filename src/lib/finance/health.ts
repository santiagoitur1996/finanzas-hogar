/**
 * Indicador de salud financiera 0–100 con metodología visible (docs/BUSINESS_RULES.md §9).
 * Cada componente se interpola linealmente entre "0 puntos" y "puntos completos".
 * Si un componente no tiene datos, se omite y el puntaje se reescala sobre los pesos disponibles
 * (la pantalla lo dice explícitamente: nunca se inventa un valor).
 */

export type HealthKey = "savings" | "emergency" | "utilization" | "committed" | "goal";

export type HealthInputs = {
  /** Tasa de ahorro del periodo en puntos base (2000 = 20 %); null sin ingresos. */
  savingsRateBp: number | null;
  /** Meses de gasto esencial cubiertos por el fondo de emergencia, ×100 (300 = 3 meses); null sin gasto esencial conocido. */
  emergencyMonthsX100: number | null;
  /** Utilización total de tarjetas en pb; null sin tarjetas configuradas. */
  utilizationBp: number | null;
  /** (Gastos fijos + MSI del mes) / ingreso confirmado, en pb; null sin ingreso confirmado. */
  committedIncomeBp: number | null;
  /** Cobertura de la meta principal en pb (10000 = 100 %); "done" si ya está cubierta; null sin meta. */
  goalCoverageBp: number | "done" | null;
};

export type HealthComponent = {
  key: HealthKey;
  label: string;
  weight: number;
  /** Valor en su unidad (pb o meses×100); null = sin datos. */
  value: number | null;
  /** Puntos obtenidos (0..weight, un decimal); null = sin datos. */
  points: number | null;
  /** Texto del criterio: cuándo da todos los puntos y cuándo cero. */
  rule: string;
};

export type HealthScore = {
  /** 0–100 reescalado a los componentes con datos; null si hay menos de MIN_COVERED_WEIGHT puntos medibles. */
  score: number | null;
  /** Suma de pesos con datos (100 = todos). */
  coveredWeight: number;
  components: HealthComponent[];
  tier: "solid" | "stable" | "fragile" | "risk" | null;
};

/** Con menos de la mitad de la metodología medible no se publica puntaje: sería engañoso. */
export const MIN_COVERED_WEIGHT = 50;

export const HEALTH_TIER_LABELS = { solid: "Sólida", stable: "Estable", fragile: "Frágil", risk: "En riesgo" } as const;

type Spec = { key: HealthKey; label: string; weight: number; best: number; worst: number; rule: string };

export const HEALTH_SPECS: readonly Spec[] = [
  { key: "savings", label: "Tasa de ahorro", weight: 25, best: 2000, worst: 0, rule: "Todos los puntos con ≥ 20 % de tu ingreso; cero con 0 % o menos." },
  { key: "emergency", label: "Fondo de emergencia", weight: 20, best: 300, worst: 0, rule: "Todos los puntos con ≥ 3 meses de gasto esencial; cero sin fondo." },
  { key: "utilization", label: "Utilización de tarjetas", weight: 15, best: 1000, worst: 7000, rule: "Todos los puntos con ≤ 10 % de tu línea; cero con ≥ 70 %." },
  { key: "committed", label: "Ingreso comprometido", weight: 20, best: 4000, worst: 8000, rule: "Gastos fijos + MSI: todos los puntos con ≤ 40 % del ingreso; cero con ≥ 80 %." },
  { key: "goal", label: "Meta principal en ritmo", weight: 20, best: 11000, worst: 5000, rule: "Cobertura de la meta: todos los puntos con ≥ 110 %; cero con ≤ 50 %." },
];

/** Fracción 0..1 entre `worst` (0) y `best` (1); funciona con escalas ascendentes o descendentes. */
export function interpolate(value: number, best: number, worst: number): number {
  const f = (value - worst) / (best - worst);
  return Math.min(1, Math.max(0, f));
}

export function healthScore(inputs: HealthInputs): HealthScore {
  const values: Record<HealthKey, number | null> = {
    savings: inputs.savingsRateBp,
    emergency: inputs.emergencyMonthsX100,
    utilization: inputs.utilizationBp,
    committed: inputs.committedIncomeBp,
    goal: inputs.goalCoverageBp === "done" ? 11000 : inputs.goalCoverageBp,
  };
  const components = HEALTH_SPECS.map((s): HealthComponent => {
    const value = values[s.key];
    const points = value === null ? null : Math.round(s.weight * interpolate(value, s.best, s.worst) * 10) / 10;
    return { key: s.key, label: s.label, weight: s.weight, value, points, rule: s.rule };
  });
  const scored = components.filter((c) => c.points !== null);
  const coveredWeight = scored.reduce((s, c) => s + c.weight, 0);
  if (coveredWeight < MIN_COVERED_WEIGHT) return { score: null, coveredWeight, components, tier: null };
  const raw = scored.reduce((s, c) => s + c.points!, 0);
  const score = Math.round((raw * 100) / coveredWeight);
  const tier = score >= 80 ? "solid" : score >= 60 ? "stable" : score >= 40 ? "fragile" : "risk";
  return { score, coveredWeight, components, tier };
}

/** Meses de gasto esencial cubiertos (×100), redondeo hacia abajo para no sobrestimar. */
export function emergencyMonths(emergencyFund: number, essentialMonthly: number): number | null {
  if (essentialMonthly <= 0) return null;
  return Math.floor((Math.max(0, emergencyFund) * 100) / essentialMonthly);
}
