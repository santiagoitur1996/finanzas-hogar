/**
 * Meses sin intereses. Ver docs/BUSINESS_RULES.md §4.
 *
 * Modelo: la compra se registra como gasto por el total (sube la deuda de la tarjeta una vez). El plan solo
 * describe CUÁNDO se cobra cada mensualidad: la k-ésima aparece en el estado de cuenta `primer_corte + (k−1)`
 * y se paga en su fecha límite. Así se distingue gasto adquirido, deuda pendiente y salida de efectivo mensual.
 */
import { addDays, addMonths, compareDates, daysInMonth, monthKey, parseIsoDate, toIsoDate, type IsoDate } from "./dates";
import { allocateEvenly, sum, type Cents } from "./money";

export type CardCycle = {
  /** Día de corte (1–31, acotado a fin de mes). */
  statementDay: number;
  /** Días entre el corte y la fecha límite de pago. */
  paymentDueDays: number;
};

/** Fecha de corte del mes (y, m), acotada a fin de mes. */
export function closingInMonth(y: number, m: number, statementDay: number): IsoDate {
  return toIsoDate(y, m, Math.min(statementDay, daysInMonth(y, m)));
}

/** Primer corte en o después de `date` (una compra hecha el día de corte entra en ese corte). */
export function closingOnOrAfter(date: IsoDate, statementDay: number): IsoDate {
  const { y, m } = parseIsoDate(date);
  const thisMonth = closingInMonth(y, m, statementDay);
  if (compareDates(date, thisMonth) <= 0) return thisMonth;
  const next = parseIsoDate(addMonths(toIsoDate(y, m, 1), 1));
  return closingInMonth(next.y, next.m, statementDay);
}

/** Último corte en o antes de `date` (el corte de hoy ya cerró). */
export function closingOnOrBefore(date: IsoDate, statementDay: number): IsoDate {
  const { y, m } = parseIsoDate(date);
  const thisMonth = closingInMonth(y, m, statementDay);
  if (compareDates(thisMonth, date) <= 0) return thisMonth;
  const prev = parseIsoDate(addMonths(toIsoDate(y, m, 1), -1));
  return closingInMonth(prev.y, prev.m, statementDay);
}

/** Corte desplazado `n` meses respecto de otro corte (respeta el día de corte, no el día acotado). */
export function shiftClosing(closing: IsoDate, n: number, statementDay: number): IsoDate {
  const { y, m } = parseIsoDate(addMonths(closing.slice(0, 8) + "01", n));
  return closingInMonth(y, m, statementDay);
}

export function dueDateFor(closing: IsoDate, cycle: CardCycle): IsoDate {
  return addDays(closing, cycle.paymentDueDays);
}

export type MsiPlan = {
  id: string;
  cardId: string;
  concept: string;
  originalAmount: Cents;
  purchaseDate: IsoDate;
  months: number;
  /** Corte del primer estado de cuenta con mensualidad. Por defecto, el primer corte ≥ fecha de compra. */
  firstClosingDate?: IsoDate | null;
  /** Liquidación anticipada: las mensualidades restantes se pagan en el siguiente pago de la tarjeta. */
  closedAt?: IsoDate | null;
};

export type Installment = {
  planId: string;
  cardId: string;
  number: number;
  /** Mensualidades originales que cubre (1; más en el cobro de una liquidación anticipada). */
  covers: number;
  amount: Cents;
  closingDate: IsoDate;
  dueDate: IsoDate;
};

export function firstClosing(plan: MsiPlan, cycle: CardCycle): IsoDate {
  return plan.firstClosingDate ?? closingOnOrAfter(plan.purchaseDate, cycle.statementDay);
}

/** Calendario completo de mensualidades (considera liquidación anticipada). */
export function schedule(plan: MsiPlan, cycle: CardCycle): Installment[] {
  const amounts = allocateEvenly(plan.originalAmount, plan.months);
  const first = firstClosing(plan, cycle);
  const items = amounts.map((amount, i) => {
    const closingDate = shiftClosing(first, i, cycle.statementDay);
    return { planId: plan.id, cardId: plan.cardId, number: i + 1, covers: 1, amount, closingDate, dueDate: dueDateFor(closingDate, cycle) };
  });
  if (!plan.closedAt) return items;

  // Liquidación: lo no facturado al cierre se cobra completo en el siguiente corte.
  const payoffClosing = closingOnOrAfter(plan.closedAt, cycle.statementDay);
  const kept = items.filter((it) => compareDates(it.closingDate, payoffClosing) < 0);
  const rest = items.filter((it) => compareDates(it.closingDate, payoffClosing) >= 0);
  if (rest.length === 0) return kept;
  return [
    ...kept,
    {
      planId: plan.id,
      cardId: plan.cardId,
      number: rest[0].number,
      covers: rest.length,
      amount: sum(rest.map((r) => r.amount)),
      closingDate: payoffClosing,
      dueDate: dueDateFor(payoffClosing, cycle),
    },
  ];
}

export type PlanStatus = {
  plan: MsiPlan;
  installments: Installment[];
  monthly: Cents;
  paidCount: number;
  pendingCount: number;
  /** Deuda MSI aún no pagada (mensualidades con fecha límite > hoy). */
  pendingAmount: Cents;
  /** Próxima mensualidad por pagar. */
  nextInstallment: Installment | null;
  payoffDueDate: IsoDate;
  finished: boolean;
};

export function planStatus(plan: MsiPlan, cycle: CardCycle, today: IsoDate): PlanStatus {
  const installments = schedule(plan, cycle);
  const paid = installments.filter((i) => compareDates(i.dueDate, today) <= 0);
  const pending = installments.filter((i) => compareDates(i.dueDate, today) > 0);
  return {
    plan,
    installments,
    monthly: installments[0]?.amount ?? 0,
    paidCount: paid.reduce((n, i) => n + i.covers, 0),
    pendingCount: pending.reduce((n, i) => n + i.covers, 0),
    pendingAmount: sum(pending.map((i) => i.amount)),
    nextInstallment: pending[0] ?? null,
    payoffDueDate: installments.at(-1)!.dueDate,
    finished: pending.length === 0,
  };
}

/**
 * Corte inicial para un MSI que ya existía, a partir de cuántas mensualidades ya se pagaron.
 * La siguiente mensualidad por pagar es la del primer corte cuya fecha límite es posterior a hoy.
 */
export function firstClosingFromPaid(paidCount: number, cycle: CardCycle, today: IsoDate): IsoDate {
  let nextUnpaid = closingOnOrBefore(today, cycle.statementDay);
  while (compareDates(dueDateFor(nextUnpaid, cycle), today) <= 0) nextUnpaid = shiftClosing(nextUnpaid, 1, cycle.statementDay);
  // Si el corte anterior aún no vence, también está por pagar.
  const prev = shiftClosing(nextUnpaid, -1, cycle.statementDay);
  if (compareDates(dueDateFor(prev, cycle), today) > 0) nextUnpaid = prev;
  return shiftClosing(nextUnpaid, -paidCount, cycle.statementDay);
}

/** Mensualidades no facturadas a una fecha de corte (forman parte de la deuda pero no del pago del mes). */
export function unbilledAt(installments: readonly Installment[], closing: IsoDate): Cents {
  return sum(installments.filter((i) => compareDates(i.closingDate, closing) > 0).map((i) => i.amount));
}

/** Mensualidades por mes de pago (clave YYYY-MM de la fecha límite) en [from, to]. */
export function commitmentsByMonth(installments: readonly Installment[], fromMonth: string, months: number): { month: string; amount: Cents }[] {
  const keys: string[] = [];
  for (let i = 0; i < months; i++) keys.push(monthKey(addMonths(`${fromMonth}-01`, i)));
  const totals = new Map(keys.map((k) => [k, 0]));
  for (const it of installments) {
    const k = monthKey(it.dueDate);
    if (totals.has(k)) totals.set(k, totals.get(k)! + it.amount);
  }
  return keys.map((month) => ({ month, amount: totals.get(month)! }));
}

/**
 * Curva de liberación: cuánto deja de estar comprometido cada mes respecto del mes actual
 * (la capacidad de ahorro que se libera al terminar de pagar).
 */
export function liberationCurve(byMonth: readonly { month: string; amount: Cents }[]): { month: string; amount: Cents; freed: Cents }[] {
  const base = byMonth[0]?.amount ?? 0;
  return byMonth.map((p) => ({ ...p, freed: Math.max(0, base - p.amount) }));
}

/**
 * % del ingreso mensual comprometido de antemano (fijos + MSI), en puntos base.
 * null si no hay ingreso confirmado.
 */
export function committedIncomeBp(msiMonthly: Cents, fixedMonthly: Cents, confirmedIncomeMonthly: Cents): number | null {
  if (confirmedIncomeMonthly <= 0) return null;
  return Math.round(((msiMonthly + fixedMonthly) * 10_000) / confirmedIncomeMonthly);
}

export type MsiSimulation = {
  monthly: Cents;
  total: Cents;
  /** Precio pagando de contado con el descuento ofrecido. */
  cashPrice: Cents;
  discount: Cents;
  /** Rendimiento estimado de conservar el dinero invertido mientras pagas las mensualidades (interés simple mensual). */
  yieldBenefit: Cents;
  /** > 0: conviene MSI; < 0: conviene contado. No considera impuestos ni inflación. */
  msiAdvantage: Cents;
};

/**
 * Compara pagar a MSI contra contado. Supuesto: si pagas a meses, el dinero sigue invertido a `annualYieldBp`
 * y cada mes sale la mensualidad; si pagas de contado, aprovechas el descuento.
 */
export function simulateMsi(args: { price: Cents; months: number; cashDiscountBp: number; annualYieldBp: number }): MsiSimulation {
  const { price, months, cashDiscountBp, annualYieldBp } = args;
  const amounts = allocateEvenly(price, months);
  const discount = Math.round((price * cashDiscountBp) / 10_000);
  let remaining = price;
  let yieldBenefit = 0;
  for (const a of amounts) {
    yieldBenefit += Math.round((remaining * annualYieldBp) / 120_000);
    remaining -= a;
  }
  return { monthly: amounts[0], total: price, cashPrice: price - discount, discount, yieldBenefit, msiAdvantage: yieldBenefit - discount };
}
