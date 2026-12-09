/**
 * Proyección por mes con ingresos esperados. Ver docs/BUSINESS_RULES.md §12.
 *
 * Separa lo seguro (nómina confirmada) de lo esperado (comisiones aún no recibidas): `secure` es lo que quedaría
 * solo con lo seguro; `withExpected` suma las comisiones esperadas. Nada de esto cambia Safe to Spend ni el plan.
 */
import { addDays, addMonths, compareDates, monthKey, parseIsoDate, toIsoDate, type IsoDate } from "./dates";
import { expectedStatus, type ExpectedIncome } from "./expected";
import { sum, type Cents } from "./money";
import { payDatesInMonth, type PayDays } from "./paycycle";

export type FlowLine = { date: IsoDate; amount: Cents };

export type ProjectionMonth = {
  /** "AAAA-MM". */
  month: string;
  from: IsoDate;
  to: IsoDate;
  /** Mes en curso: solo de hoy a fin de mes. */
  partial: boolean;
  income: Cents;
  /** Comisiones esperadas aún no recibidas (las vencidas se cuentan en el mes en curso). */
  expected: Cents;
  /** De esas, las que tienen una meta como destino: se apartan, no quedan libres. */
  expectedToGoal: Cents;
  fixed: Cents;
  cards: Cents;
  savings: Cents;
  /** Tope de salidas por cada quincena que se paga en el rango (en el mes en curso: lo que queda de la actual). */
  salidas: Cents;
  /** Ingreso seguro − compromisos − salidas. */
  secure: Cents;
  /** secure + comisiones esperadas − las que van a metas: lo que quedaría libre si entran. */
  withExpected: Cents;
};

const between = (d: IsoDate, from: IsoDate, to: IsoDate) => compareDates(d, from) >= 0 && compareDates(d, to) <= 0;
const total = (lines: readonly FlowLine[], from: IsoDate, to: IsoDate) => sum(lines.filter((l) => between(l.date, from, to)).map((l) => l.amount));

/** Meses a proyectar: el actual y al menos 2 más, hasta el último mes con ingresos esperados (máx. 12). */
export function projectionMonths(today: IsoDate, expected: readonly ExpectedIncome[]): number {
  const last = expected
    .filter((e) => expectedStatus(e) === "expected")
    .map((e) => e.expectedDate)
    .sort(compareDates)
    .at(-1);
  const start = parseIsoDate(today);
  const offset = last ? (parseIsoDate(last).y - start.y) * 12 + (parseIsoDate(last).m - start.m) : 0;
  return Math.min(12, Math.max(3, offset + 1));
}

export function monthlyProjection(args: {
  today: IsoDate;
  months: number;
  income: readonly FlowLine[];
  expected: readonly ExpectedIncome[];
  fixed: readonly FlowLine[];
  cards: readonly FlowLine[];
  savings: readonly FlowLine[];
  /** null: sin plan de quincena (no se proyectan salidas). */
  payDays: PayDays | null;
  discretionaryLimit: Cents;
  /** Lo que queda de salidas en la quincena en curso. */
  currentRemaining: Cents;
}): ProjectionMonth[] {
  const { today } = args;
  const { y, m } = parseIsoDate(today);
  const pending = args.expected.filter((e) => expectedStatus(e) === "expected");
  const out: ProjectionMonth[] = [];
  for (let i = 0; i < args.months; i++) {
    const first = addMonths(toIsoDate(y, m, 1), i);
    const to = addDays(addMonths(first, 1), -1);
    const from = i === 0 ? today : first;
    const { y: py, m: pm } = parseIsoDate(first);
    const payDates = args.payDays ? payDatesInMonth(py, pm, args.payDays) : [];
    const salidas = args.payDays
      ? (i === 0 ? Math.max(0, args.currentRemaining) : 0) +
        args.discretionaryLimit * payDates.filter((d) => compareDates(d, today) > 0 && between(d, from, to)).length
      : 0;
    const inMonth = pending.filter((e) => between(e.expectedDate, from, to) || (i === 0 && compareDates(e.expectedDate, today) < 0));
    const expected = sum(inMonth.map((e) => e.amount));
    const expectedToGoal = sum(inMonth.filter((e) => e.goalId).map((e) => e.amount));
    const income = total(args.income, from, to);
    const fixed = total(args.fixed, from, to);
    const cards = total(args.cards, from, to);
    const savings = total(args.savings, from, to);
    const secure = income - fixed - cards - savings - salidas;
    out.push({ month: monthKey(first), from, to, partial: i === 0, income, expected, expectedToGoal, fixed, cards, savings, salidas, secure, withExpected: secure + expected - expectedToGoal });
  }
  return out;
}
