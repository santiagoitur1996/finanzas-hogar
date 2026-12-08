/**
 * Tarjetas de crédito. Ver docs/BUSINESS_RULES.md §3.
 * El dato del estado de cuenta capturado por el usuario SIEMPRE prevalece sobre la estimación.
 */
import { compareDates, daysBetween, parseIsoDate, type IsoDate } from "./dates";
import { applyBasisPoints, sum, type Cents } from "./money";
import {
  closingInMonth,
  closingOnOrBefore,
  dueDateFor,
  shiftClosing,
  unbilledAt,
  type CardCycle,
  type Installment,
} from "./msi";

export type CardInfo = CardCycle & {
  id: string;
  name: string;
  creditLimit: Cents;
  annualFee: Cents | null;
  annualFeeMonth: number | null;
  /** Fecha del saldo inicial de la cuenta: antes de ella no hay historial. */
  openingDate: IsoDate;
};

export type Statement = {
  closingDate: IsoDate;
  dueDate: IsoDate;
  statementBalance: Cents;
  noInterestPayment: Cents;
  minimumPayment: Cents | null;
};

export type CardFlow = { date: IsoDate; amount: Cents };

export type PaymentInfo = {
  closingDate: IsoDate;
  dueDate: IsoDate;
  /** Pago para no generar intereses del ciclo. */
  noInterest: Cents;
  minimum: Cents;
  paidSince: Cents;
  remaining: Cents;
  /**
   * statement: dato del banco · estimate: estimación del motor ·
   * before_tracking: el corte venció antes del saldo inicial de la tarjeta; se da por pagado (si no, captura su estado de cuenta).
   */
  source: "statement" | "estimate" | "before_tracking";
  /** La estimación parte de un saldo inicial posterior al corte: puede sobrestimar. Captura el estado de cuenta. */
  lowConfidence: boolean;
  daysLeft: number;
  overdue: boolean;
};

export type CardStatus = {
  debt: Cents;
  available: Cents;
  /** Utilización en puntos base (3000 = 30 %). */
  utilizationBp: number;
  lastClosing: IsoDate;
  nextClosing: IsoDate;
  /** Pago del último estado de cuenta (puede estar ya cubierto). */
  current: PaymentInfo;
  /** Lo acumulado en el ciclo abierto, a pagar después del próximo corte (neto de pagos adelantados). */
  nextProjected: Cents;
  nextDueDate: IsoDate;
  /** statement: el usuario capturó por adelantado el estado de cuenta del próximo corte y prevalece. */
  nextSource: "statement" | "estimate";
  nextAnnualFee: { date: IsoDate; amount: Cents } | null;
};

/** Pago mínimo estimado (regla Banxico simplificada): mayor de 1.5 % del saldo revolvente o 1.25 % de la línea, más MSI del mes. */
export function estimateMinimum(noInterest: Cents, msiBilled: Cents, creditLimit: Cents): Cents {
  if (noInterest <= 0) return 0;
  const revolving = Math.max(0, noInterest - msiBilled);
  const base = revolving > 0 ? Math.max(applyBasisPoints(revolving, 150), applyBasisPoints(creditLimit, 125)) : 0;
  return Math.min(noInterest, base + msiBilled);
}

export function cardStatus(args: {
  card: CardInfo;
  /** Deuda de la tarjeta a una fecha (motor de cuentas). */
  debtAt: (date: IsoDate) => Cents;
  /** Movimientos de la tarjeta (flujo entrante: pagos y reembolsos positivos). */
  flows: readonly CardFlow[];
  installments: readonly Installment[];
  statements: readonly Statement[];
  today: IsoDate;
}): CardStatus {
  const { card, debtAt, flows, installments, statements, today } = args;
  const debt = debtAt(today);
  const lastClosing = closingOnOrBefore(today, card.statementDay);
  const nextClosing = shiftClosing(lastClosing, 1, card.statementDay);

  const statement = statements.find((s) => s.closingDate === lastClosing);
  const dueDate = statement?.dueDate ?? dueDateFor(lastClosing, card);
  const paidSince = sum(flows.filter((f) => f.amount > 0 && compareDates(f.date, lastClosing) > 0 && compareDates(f.date, today) <= 0).map((f) => f.amount));
  const msiBilled = sum(installments.filter((i) => i.closingDate === lastClosing).map((i) => i.amount));

  // Un corte cuyo límite de pago venció antes del saldo inicial no tiene historial en la app: se da por pagado y el
  // saldo inicial se atribuye al ciclo abierto. Si quedó pendiente, el usuario captura ese estado de cuenta (prevalece).
  const beforeTracking = !statement && compareDates(dueDate, card.openingDate) < 0;

  let noInterest: Cents;
  let minimum: Cents;
  let lowConfidence = false;
  if (statement) {
    noInterest = statement.noInterestPayment;
    minimum = statement.minimumPayment ?? estimateMinimum(noInterest, msiBilled, card.creditLimit);
  } else if (beforeTracking) {
    noInterest = 0;
    minimum = 0;
  } else {
    const asOf = compareDates(lastClosing, card.openingDate) < 0 ? card.openingDate : lastClosing;
    lowConfidence = asOf !== lastClosing;
    noInterest = Math.max(0, debtAt(asOf) - unbilledAt(installments, lastClosing));
    minimum = estimateMinimum(noInterest, msiBilled, card.creditLimit);
  }
  const remaining = Math.max(0, noInterest - paidSince);
  const daysLeft = daysBetween(today, dueDate);

  // Ciclo abierto. Si el usuario capturó por adelantado el estado de cuenta del próximo corte, prevalece
  // (menos lo pagado de más sobre el corte cerrado). Si no: deuda actual sin lo que falta del ciclo anterior
  // ni las mensualidades aún no facturadas.
  const nextStatement = statements.find((s) => s.closingDate === nextClosing);
  const prepaid = Math.max(0, paidSince - noInterest);
  const nextProjected = nextStatement
    ? Math.max(0, nextStatement.noInterestPayment - prepaid)
    : Math.max(0, debt - remaining - unbilledAt(installments, nextClosing));

  let nextAnnualFee: CardStatus["nextAnnualFee"] = null;
  if (card.annualFee && card.annualFeeMonth) {
    const { y } = parseIsoDate(today);
    let date = closingInMonth(y, card.annualFeeMonth, card.statementDay);
    if (compareDates(date, today) < 0) date = closingInMonth(y + 1, card.annualFeeMonth, card.statementDay);
    nextAnnualFee = { date, amount: card.annualFee };
  }

  return {
    debt,
    available: card.creditLimit - debt,
    utilizationBp: card.creditLimit > 0 ? Math.round((Math.max(0, debt) * 10_000) / card.creditLimit) : 0,
    lastClosing,
    nextClosing,
    current: {
      closingDate: lastClosing,
      dueDate,
      noInterest,
      minimum: Math.max(0, minimum - paidSince),
      paidSince,
      remaining,
      source: statement ? "statement" : beforeTracking ? "before_tracking" : "estimate",
      lowConfidence,
      daysLeft,
      overdue: remaining > 0 && daysLeft < 0,
    },
    nextProjected,
    nextDueDate: nextStatement?.dueDate ?? dueDateFor(nextClosing, card),
    nextSource: nextStatement ? "statement" : "estimate",
    nextAnnualFee,
  };
}

/**
 * Salidas de efectivo futuras por la tarjeta: saldo pendiente del último estado de cuenta, lo acumulado en el
 * ciclo abierto y las mensualidades MSI de ciclos posteriores. Base del calendario y Safe to Spend.
 */
export function upcomingCardOutflows(card: CardInfo, status: CardStatus, installments: readonly Installment[], until: IsoDate, today: IsoDate): CardFlow[] {
  const out: CardFlow[] = [];
  if (status.current.remaining > 0) {
    out.push({ date: status.current.overdue ? today : status.current.dueDate, amount: status.current.remaining });
  }
  if (status.nextProjected > 0) out.push({ date: status.nextDueDate, amount: status.nextProjected });
  for (const it of installments) {
    if (it.cardId !== card.id) continue;
    if (compareDates(it.closingDate, status.nextClosing) <= 0) continue; // ya incluido arriba
    if (compareDates(it.dueDate, until) > 0) continue;
    out.push({ date: it.dueDate, amount: it.amount });
  }
  return out.sort((a, b) => compareDates(a.date, b.date));
}

export type Alert = {
  level: "critical" | "warning" | "info" | "good";
  title: string;
  detail: string;
  href?: string;
};

export function cardAlerts(card: CardInfo, status: CardStatus, today: IsoDate): Alert[] {
  const alerts: Alert[] = [];
  const href = `/tarjetas/${card.id}`;
  const p = status.current;
  if (p.overdue) {
    alerts.push({ level: "critical", title: `${card.name}: pago vencido`, detail: `Faltan ${fmt(p.remaining)} del pago para no generar intereses (vencía el ${p.dueDate}).`, href });
  } else if (p.remaining > 0 && p.daysLeft <= 5) {
    alerts.push({
      level: "warning",
      title: `${card.name}: pago ${p.daysLeft === 0 ? "hoy" : `en ${p.daysLeft} día${p.daysLeft === 1 ? "" : "s"}`}`,
      detail: `Paga ${fmt(p.remaining)} antes del ${p.dueDate} para no generar intereses.`,
      href,
    });
  }
  if (status.utilizationBp >= 5000) {
    alerts.push({ level: status.utilizationBp >= 7000 ? "critical" : "warning", title: `${card.name}: utilización ${(status.utilizationBp / 100).toFixed(0)} %`, detail: "Arriba de 50 % afecta tu historial crediticio y tu margen ante imprevistos.", href });
  }
  if (status.nextAnnualFee && daysBetween(today, status.nextAnnualFee.date) <= 30) {
    alerts.push({ level: "info", title: `${card.name}: anualidad próxima`, detail: `${fmt(status.nextAnnualFee.amount)} alrededor del ${status.nextAnnualFee.date}. Es buen momento para negociarla o evaluar si la tarjeta la vale.`, href });
  }
  return alerts;
}

function fmt(cents: Cents) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);
}
