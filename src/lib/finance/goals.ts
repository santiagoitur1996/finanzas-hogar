/**
 * Metas. Ver docs/BUSINESS_RULES.md §7.
 *
 * Progreso = apartado + pagado con cargo a la meta + aportaciones de terceros recibidas.
 * Un pago desde el apartado genera −X de apartado y +X de pagado el mismo día: el progreso no cambia (sin doble conteo).
 */
import { addDays, compareDates, daysBetween, monthKey, type IsoDate } from "./dates";
import { sum, type Cents } from "./money";

export const GOAL_TYPES = ["honeymoon", "wedding", "emergency", "travel", "purchase", "investment", "other"] as const;
export type GoalType = (typeof GOAL_TYPES)[number];
export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  honeymoon: "Luna de miel",
  wedding: "Boda",
  emergency: "Fondo de emergencia",
  travel: "Viaje",
  purchase: "Compra",
  investment: "Inversión",
  other: "Otra",
};

export type Goal = {
  id: string;
  name: string;
  type: GoalType;
  targetAmount: Cents;
  startDate: IsoDate;
  deadline: IsoDate;
  /** 1 = la más importante. */
  priority: number;
};

/** Movimiento que cambia el progreso. `allocation` puede ser negativo (liberar). */
export type GoalEntry = { date: IsoDate; amount: Cents; kind: "allocation" | "payment" | "external" };

export type Risk = "done" | "low" | "medium" | "high";

export type GoalProgress = {
  allocated: Cents;
  paid: Cents;
  externalReceived: Cents;
  externalPromised: Cents;
  progress: Cents;
  /** Lo que falta para la meta. */
  pending: Cents;
  /** Lo que falta descontando aportaciones prometidas por terceros. */
  pendingOwn: Cents;
  progressBp: number;
  daysLeft: number;
  requiredMonthly: Cents;
  requiredWeekly: Cents;
  /** Curva lineal entre inicio y fecha límite. */
  expectedToday: Cents;
  deviation: Cents;
  /** Aportación neta mensual de los últimos 90 días. */
  realPaceMonthly: Cents;
  /** Capacidad usada para la cobertura: plan de aportación si existe; si no, ritmo real. */
  capacityMonthly: Cents;
  capacitySource: "plan" | "pace";
  /** capacidad / requerido mensual en puntos base (10000 = 100 %). null si ya no falta nada. */
  coverageBp: number | null;
  risk: Risk;
  /** Fecha estimada de cumplimiento al ritmo de la capacidad; null si no hay ritmo. */
  estimatedDate: IsoDate | null;
};

/** Días promedio por mes (365.25 / 12), en centésimas para aritmética entera. */
const MONTH_DAYS_X100 = 3044;

export function goalProgress(args: {
  goal: Goal;
  entries: readonly GoalEntry[];
  externalPromised: Cents;
  plannedMonthly: Cents;
  today: IsoDate;
}): GoalProgress {
  const { goal, entries, externalPromised, plannedMonthly, today } = args;
  const upToToday = entries.filter((e) => compareDates(e.date, today) <= 0);
  const of = (kind: GoalEntry["kind"]) => sum(upToToday.filter((e) => e.kind === kind).map((e) => e.amount));
  const allocated = of("allocation");
  const paid = of("payment");
  const externalReceived = of("external");
  const progress = allocated + paid + externalReceived;
  const pending = Math.max(0, goal.targetAmount - progress);
  const pendingOwn = Math.max(0, pending - externalPromised);

  const daysLeft = daysBetween(today, goal.deadline);
  const requiredMonthly = pendingOwn === 0 ? 0 : daysLeft <= 0 ? pendingOwn : Math.ceil((pendingOwn * MONTH_DAYS_X100) / (daysLeft * 100));
  const requiredWeekly = pendingOwn === 0 ? 0 : daysLeft <= 0 ? pendingOwn : Math.ceil((pendingOwn * 7) / daysLeft);

  const span = daysBetween(goal.startDate, goal.deadline);
  const elapsed = Math.min(span, Math.max(0, daysBetween(goal.startDate, today)));
  const expectedToday = Math.round((goal.targetAmount * elapsed) / span);

  const since = addDays(today, -90);
  const net90 = sum(upToToday.filter((e) => compareDates(e.date, since) > 0).map((e) => e.amount));
  const realPaceMonthly = Math.round((net90 * MONTH_DAYS_X100) / (90 * 100));

  const capacitySource = plannedMonthly > 0 ? "plan" : "pace";
  const capacityMonthly = plannedMonthly > 0 ? plannedMonthly : Math.max(0, realPaceMonthly);
  const coverageBp = requiredMonthly > 0 ? Math.round((capacityMonthly * 10_000) / requiredMonthly) : null;

  let risk: Risk;
  if (pendingOwn === 0) risk = "done";
  else if (daysLeft <= 0 || coverageBp === null) risk = "high";
  else risk = coverageBp >= 11_000 ? "low" : coverageBp >= 9_000 ? "medium" : "high";

  const estimatedDate =
    pendingOwn === 0 ? today : capacityMonthly > 0 ? addDays(today, Math.ceil((pendingOwn * MONTH_DAYS_X100) / (capacityMonthly * 100))) : null;

  return {
    allocated,
    paid,
    externalReceived,
    externalPromised,
    progress,
    pending,
    pendingOwn,
    progressBp: Math.round((progress * 10_000) / goal.targetAmount),
    daysLeft,
    requiredMonthly,
    requiredWeekly,
    expectedToday,
    deviation: progress - expectedToday,
    realPaceMonthly,
    capacityMonthly,
    capacitySource,
    coverageBp,
    risk,
    estimatedDate,
  };
}

/** Progreso acumulado al cierre de cada mes desde el inicio de la meta hasta hoy, y la ruta lineal hasta la fecha límite. */
export function goalTimeline(goal: Goal, entries: readonly GoalEntry[], today: IsoDate): { month: string; actual: Cents | null; ideal: Cents }[] {
  const months: string[] = [];
  const last = monthKey(goal.deadline);
  for (let m = monthKey(goal.startDate); m <= last; ) {
    months.push(m);
    const [y, mo] = m.split("-").map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
  }
  const span = daysBetween(goal.startDate, goal.deadline);
  const nowMonth = monthKey(today);
  const sorted = [...entries].sort((a, b) => compareDates(a.date, b.date));
  return months.map((month) => {
    const monthEnd = month === last ? goal.deadline : lastDayOf(month);
    const cut = compareDates(monthEnd, goal.deadline) > 0 ? goal.deadline : monthEnd;
    const elapsed = Math.min(span, Math.max(0, daysBetween(goal.startDate, cut)));
    const asOf = month === nowMonth ? today : monthEnd;
    const actual = month <= nowMonth ? sum(sorted.filter((e) => compareDates(e.date, asOf) <= 0).map((e) => e.amount)) : null;
    return { month, actual, ideal: Math.round((goal.targetAmount * elapsed) / span) };
  });
}

function lastDayOf(month: string): IsoDate {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, "0")}`;
}

/** Saldo apartado por cuenta (para descontarlo de la liquidez libre). */
export function allocatedByAccount(allocations: readonly { accountId: string; amount: Cents; date: IsoDate }[], today: IsoDate): Map<string, Cents> {
  const out = new Map<string, Cents>();
  for (const a of allocations) {
    if (compareDates(a.date, today) > 0) continue;
    out.set(a.accountId, (out.get(a.accountId) ?? 0) + a.amount);
  }
  return out;
}
