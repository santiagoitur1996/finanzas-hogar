/**
 * Ingresos esperados (comisiones, bonos). Ver docs/BUSINESS_RULES.md §12.
 * No cuentan para Safe to Spend ni para el plan de quincena hasta que se confirman como recibidos.
 */
import { compareDates, monthKey, type IsoDate } from "./dates";
import { sum, type Cents } from "./money";

export type ExpectedIncome = {
  id: string;
  description: string;
  amount: Cents;
  expectedDate: IsoDate;
  cancelled: boolean;
  /** Meta destino: al confirmar, el monto real se aparta para ella. */
  goalId?: string | null;
  /** Ingreso real ligado (monto y fecha reales); null si aún no entra. */
  received: { amount: Cents; date: IsoDate } | null;
};

export type ExpectedStatus = "expected" | "received" | "cancelled";

export function expectedStatus(e: ExpectedIncome): ExpectedStatus {
  if (e.cancelled) return "cancelled";
  return e.received ? "received" : "expected";
}

export type ExpectedMonth<T extends ExpectedIncome = ExpectedIncome> = {
  /** "AAAA-MM" de la fecha esperada. */
  month: string;
  /** Lo que aún esperas ese mes. */
  pending: Cents;
  /** Lo que ya entró (montos reales) de lo esperado ese mes. */
  received: Cents;
  /** Lo que habías estimado para lo que ya entró: permite ver si llegó más o menos. */
  receivedEstimate: Cents;
  items: T[];
};

/** Agrupa por mes de la fecha esperada (sin cancelados), en orden. */
export function expectedByMonth<T extends ExpectedIncome>(items: readonly T[]): ExpectedMonth<T>[] {
  const months = new Map<string, T[]>();
  for (const e of items) {
    if (e.cancelled) continue;
    const k = monthKey(e.expectedDate);
    months.set(k, [...(months.get(k) ?? []), e]);
  }
  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, list]) => {
      const sorted = [...list].sort((a, b) => compareDates(a.expectedDate, b.expectedDate));
      const done = sorted.filter((e) => e.received);
      return {
        month,
        pending: sum(sorted.filter((e) => !e.received).map((e) => e.amount)),
        received: sum(done.map((e) => e.received!.amount)),
        receivedEstimate: sum(done.map((e) => e.amount)),
        items: sorted,
      };
    });
}

/** Esperados cuya fecha ya pasó y no se han marcado: hay que confirmarlos o moverlos. */
export function overdueExpected(items: readonly ExpectedIncome[], today: IsoDate): ExpectedIncome[] {
  return items.filter((e) => expectedStatus(e) === "expected" && compareDates(e.expectedDate, today) < 0);
}

/** Total aún esperado con fecha en [from, to]. */
export function pendingBetween(items: readonly ExpectedIncome[], from: IsoDate, to: IsoDate): Cents {
  return sum(
    items
      .filter((e) => expectedStatus(e) === "expected" && compareDates(e.expectedDate, from) >= 0 && compareDates(e.expectedDate, to) <= 0)
      .map((e) => e.amount),
  );
}

export type Incoming<T extends ExpectedIncome = ExpectedIncome> = {
  /** Esperados pendientes con fecha hasta `to` (incluye los vencidos), en orden. */
  items: T[];
  /** Los que son dinero libre (sin meta destino). */
  free: Cents;
  /** Los que se apartan para una meta al entrar. */
  toGoal: Cents;
};

/** "Por llegar" de un periodo: lo esperado aún no recibido con fecha ≤ `to`, separado en libre y para metas. */
export function incomingUntil<T extends ExpectedIncome>(items: readonly T[], to: IsoDate): Incoming<T> {
  const list = items
    .filter((e) => expectedStatus(e) === "expected" && compareDates(e.expectedDate, to) <= 0)
    .sort((a, b) => compareDates(a.expectedDate, b.expectedDate));
  return {
    items: list,
    free: sum(list.filter((e) => !e.goalId).map((e) => e.amount)),
    toGoal: sum(list.filter((e) => e.goalId).map((e) => e.amount)),
  };
}
