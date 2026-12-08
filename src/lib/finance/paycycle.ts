/**
 * Plan de quincena. Ver docs/BUSINESS_RULES.md §11.
 *
 * Cada pago de nómina abre un periodo que termina el día anterior al siguiente pago. El ingreso del periodo se
 * reparte en bolsas, en este orden: gastos fijos → pagos de tarjeta (incluye MSI) → ahorro fijo → salidas (tope)
 * → margen. Todo lo que vence dentro del periodo se paga con ese ingreso.
 */
import { addDays, addMonths, compareDates, daysBetween, daysInMonth, parseIsoDate, toIsoDate, type IsoDate } from "./dates";
import { sum, type Cents } from "./money";

export type PayDays = { first: number; second: number };

export type PayPeriod = {
  start: IsoDate;
  /** Último día del periodo (víspera del siguiente pago). */
  end: IsoDate;
  nextPay: IsoDate;
  totalDays: number;
  /** Días restantes contando hoy. */
  daysLeft: number;
  /** Días transcurridos contando hoy. */
  elapsedDays: number;
};

function payDate(y: number, m: number, day: number): IsoDate {
  return toIsoDate(y, m, Math.min(day, daysInMonth(y, m)));
}

/** Fechas de pago de un mes (el 31 se acota al último día). */
export function payDatesInMonth(y: number, m: number, days: PayDays): [IsoDate, IsoDate] {
  return [payDate(y, m, days.first), payDate(y, m, days.second)];
}

/** Periodo de pago que contiene `today`: desde el último pago (≤ hoy) hasta la víspera del siguiente. */
export function currentPayPeriod(today: IsoDate, days: PayDays): PayPeriod {
  const { y, m } = parseIsoDate(today);
  const prev = parseIsoDate(addMonths(toIsoDate(y, m, 1), -1));
  const next = parseIsoDate(addMonths(toIsoDate(y, m, 1), 1));
  const candidates = [
    ...payDatesInMonth(prev.y, prev.m, days),
    ...payDatesInMonth(y, m, days),
    ...payDatesInMonth(next.y, next.m, days),
  ].sort(compareDates);
  const start = candidates.filter((d) => compareDates(d, today) <= 0).at(-1)!;
  const nextPay = candidates.find((d) => compareDates(d, today) > 0)!;
  return {
    start,
    end: addDays(nextPay, -1),
    nextPay,
    totalDays: daysBetween(start, nextPay),
    daysLeft: daysBetween(today, nextPay),
    elapsedDays: daysBetween(start, today) + 1,
  };
}

export type PlanLine = { label: string; date: IsoDate; amount: Cents };

export type PlanStatus = "no_income" | "ok" | "watch" | "over";

export type QuincenaPlan = {
  period: PayPeriod;
  income: Cents;
  fixed: Cents;
  cards: Cents;
  savings: Cents;
  /** Ingreso − fijos − tarjetas − ahorro: lo que queda para salidas y margen (negativo = faltante). */
  available: Cents;
  discretionaryLimit: Cents;
  /** Presupuesto real de salidas: el tope, acotado a lo disponible. */
  discretionaryBudget: Cents;
  /** available − tope. Negativo: la quincena no alcanza para el tope de salidas. */
  margin: Cents;
  spent: Cents;
  /** Presupuesto − gastado (negativo = excedido). */
  remaining: Cents;
  /** Lo que queda de salidas por día restante (0 si ya no queda). */
  dailyRemaining: Cents;
  /** Gastado / presupuesto en puntos base. null si el presupuesto es 0. */
  usedBp: number | null;
  /** Lo que "tocaría" haber gastado a hoy si se gastara parejo. */
  expectedByToday: Cents;
  status: PlanStatus;
};

export function quincenaPlan(args: {
  period: PayPeriod;
  incomes: readonly PlanLine[];
  fixed: readonly PlanLine[];
  cards: readonly PlanLine[];
  savings: readonly PlanLine[];
  discretionaryLimit: Cents;
  spent: Cents;
}): QuincenaPlan {
  const { period, discretionaryLimit, spent } = args;
  const income = sum(args.incomes.map((l) => l.amount));
  const fixed = sum(args.fixed.map((l) => l.amount));
  const cards = sum(args.cards.map((l) => l.amount));
  const savings = sum(args.savings.map((l) => l.amount));
  const available = income - fixed - cards - savings;
  const discretionaryBudget = Math.max(0, Math.min(discretionaryLimit, available));
  const remaining = discretionaryBudget - spent;
  const usedBp = discretionaryBudget > 0 ? Math.round((spent * 10_000) / discretionaryBudget) : null;
  const expectedByToday = Math.round((discretionaryBudget * period.elapsedDays) / period.totalDays);

  let status: PlanStatus;
  if (income <= 0) status = "no_income";
  else if (remaining < 0) status = "over";
  // Atención: ≥ 80 % usado, o 15 % por encima del ritmo parejo.
  else if ((usedBp ?? 0) >= 8_000 || (spent > 0 && spent * 100 > expectedByToday * 115)) status = "watch";
  else status = "ok";

  return {
    period,
    income,
    fixed,
    cards,
    savings,
    available,
    discretionaryLimit,
    discretionaryBudget,
    margin: available - discretionaryLimit,
    spent,
    remaining,
    dailyRemaining: remaining > 0 && period.daysLeft > 0 ? Math.floor(remaining / period.daysLeft) : 0,
    usedBp,
    expectedByToday,
    status,
  };
}

export type SpendTxn = { date: IsoDate; amount: Cents; type: string; categoryId: string | null; memberId: string };

/**
 * Gasto en salidas: gastos del miembro en [from, to] cuya categoría (o su principal) está seleccionada.
 * Los reembolsos (gasto con monto positivo) restan. Nunca negativo.
 */
export function discretionarySpent(args: {
  txns: readonly SpendTxn[];
  categories: readonly { id: string; parentId: string | null }[];
  selected: readonly string[];
  memberId: string;
  from: IsoDate;
  to: IsoDate;
}): Cents {
  const selected = new Set(args.selected);
  if (selected.size === 0) return 0;
  const parent = new Map(args.categories.map((c) => [c.id, c.parentId]));
  const counts = (id: string | null) => id !== null && (selected.has(id) || selected.has(parent.get(id) ?? ""));
  const flow = sum(
    args.txns
      .filter((t) => t.type === "expense" && t.memberId === args.memberId && counts(t.categoryId))
      .filter((t) => compareDates(t.date, args.from) >= 0 && compareDates(t.date, args.to) <= 0)
      .map((t) => t.amount),
  );
  return Math.max(0, -flow);
}
