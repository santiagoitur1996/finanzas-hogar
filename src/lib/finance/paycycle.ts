/**
 * Plan de quincena. Ver docs/BUSINESS_RULES.md §11.
 *
 * Cada pago de nómina abre un periodo que termina el día anterior al siguiente pago. El ingreso del periodo se
 * reparte en bolsas, en este orden: gastos fijos → pagos de tarjeta (incluye MSI) → ahorro fijo → salidas (tope)
 * → margen. Todo lo que vence dentro del periodo se paga con ese ingreso.
 */
import { addDays, addMonths, compareDates, daysBetween, daysInMonth, parseIsoDate, toIsoDate, type IsoDate } from "./dates";
import { accountBalance, isLiability, type AccountInput, type TxnInput } from "./accounts";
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
  /** Saldo libre al inicio del periodo (líquido propio − apartados): cubre faltantes, no se cuenta como ingreso. */
  carryover: Cents;
  /** available + carryover: con lo que realmente cuentas para salidas en el periodo. */
  funds: Cents;
  /** Lo que quedaría de saldo libre al terminar el periodo gastando el tope completo (funds − tope). */
  balanceAfter: Cents;
  /** Presupuesto real de salidas: el tope, acotado a lo disponible (incluido el saldo libre). */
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
  /** Saldo libre al inicio del periodo (ver periodCarryover). */
  carryover?: Cents;
}): QuincenaPlan {
  const { period, discretionaryLimit, spent } = args;
  const carryover = Math.max(0, args.carryover ?? 0);
  const income = sum(args.incomes.map((l) => l.amount));
  const fixed = sum(args.fixed.map((l) => l.amount));
  const cards = sum(args.cards.map((l) => l.amount));
  const savings = sum(args.savings.map((l) => l.amount));
  const available = income - fixed - cards - savings;
  const funds = available + carryover;
  const discretionaryBudget = Math.max(0, Math.min(discretionaryLimit, funds));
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
    carryover,
    funds,
    balanceAfter: funds - discretionaryLimit,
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

/**
 * Saldo libre con el que arranca el periodo: cuentas líquidas propias (no pasivos) a la víspera del inicio, menos lo
 * apartado en ellas (metas y fondo de emergencia). Una cuenta dada de alta dentro del periodo aporta su saldo inicial:
 * ese dinero ya estaba disponible y el plan no lo cuenta como ingreso (las ocurrencias anteriores al alta se excluyen).
 */
export function periodCarryover(args: {
  accounts: readonly AccountInput[];
  txns: readonly TxnInput[];
  allocations: readonly { accountId: string; amount: Cents; date: IsoDate }[];
  start: IsoDate;
  today: IsoDate;
}): Cents {
  const eve = addDays(args.start, -1);
  const liquid = args.accounts.filter((a) => a.isLiquid && !isLiability(a.type) && !a.archived);
  const ids = new Set(liquid.map((a) => a.id));
  const balance = sum(liquid.map((a) => (compareDates(a.openingDate, eve) > 0 ? a.openingBalance : accountBalance(a, args.txns, eve))));
  const allocated = sum(args.allocations.filter((x) => ids.has(x.accountId) && compareDates(x.date, args.today) <= 0).map((x) => x.amount));
  return Math.max(0, balance - allocated);
}
