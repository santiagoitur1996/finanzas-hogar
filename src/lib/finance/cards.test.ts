import { describe, expect, it } from "vitest";
import { accountBalance, type AccountInput, type TxnInput } from "./accounts";
import { cardAlerts, cardStatus, estimateMinimum, upcomingCardOutflows, type CardInfo, type Statement } from "./cards";
import {
  closingOnOrAfter,
  commitmentsByMonth,
  committedIncomeBp,
  firstClosingFromPaid,
  liberationCurve,
  planStatus,
  schedule,
  shiftClosing,
  type MsiPlan,
} from "./msi";

/**
 * Escenario verificable a mano (corte día 5, pago 20 días después, línea $50,000):
 *  10-oct  compra $1,000
 *  20-oct  compra a 6 MSI $12,000 → $2,000 por mes desde el corte del 5-nov
 *  5-nov   corte: PNGI = $1,000 + $2,000 = $3,000
 *  20-nov  pago $3,000
 *  28-nov  compra $500
 *  5-dic   corte: PNGI = $500 + $2,000 = $2,500 (vence 25-dic)
 *  7-dic   compra $300
 */
const account: AccountInput = { id: "tdc", type: "credit_card", isLiquid: false, openingBalance: 0, openingDate: "2026-10-01" };
const card: CardInfo = { id: "tdc", name: "Amex", statementDay: 5, paymentDueDays: 20, creditLimit: 5_000_000, annualFee: null, annualFeeMonth: null, openingDate: "2026-10-01" };
const txns: TxnInput[] = [
  { accountId: "tdc", date: "2026-10-10", amount: -100_000 },
  { accountId: "tdc", date: "2026-10-20", amount: -1_200_000 },
  { accountId: "tdc", date: "2026-11-20", amount: 300_000 },
  { accountId: "tdc", date: "2026-11-28", amount: -50_000 },
  { accountId: "tdc", date: "2026-12-07", amount: -30_000 },
];
const plan: MsiPlan = { id: "p", cardId: "tdc", concept: "Laptop", originalAmount: 1_200_000, purchaseDate: "2026-10-20", months: 6 };
const installments = schedule(plan, card);
const debtAt = (d: string) => accountBalance(account, txns, d);
const status = (today: string, statements: Statement[] = [], c = card) =>
  cardStatus({ card: c, debtAt, flows: txns, installments, statements, today });

describe("ciclos de corte", () => {
  it("compra el día de corte entra en ese corte", () => {
    expect(closingOnOrAfter("2026-12-05", 5)).toBe("2026-12-05");
    expect(closingOnOrAfter("2026-12-06", 5)).toBe("2027-01-05");
  });
  it("corte día 31 se acota a fin de mes y no se 'encoge' al avanzar", () => {
    expect(closingOnOrAfter("2027-02-10", 31)).toBe("2027-02-28");
    expect(shiftClosing("2027-02-28", 1, 31)).toBe("2027-03-31");
  });
});

describe("MSI", () => {
  it("calendario: 6 × $2,000 desde el corte siguiente a la compra", () => {
    expect(installments.map((i) => [i.closingDate, i.dueDate, i.amount])).toEqual([
      ["2026-11-05", "2026-11-25", 200_000],
      ["2026-12-05", "2026-12-25", 200_000],
      ["2027-01-05", "2027-01-25", 200_000],
      ["2027-02-05", "2027-02-25", 200_000],
      ["2027-03-05", "2027-03-25", 200_000],
      ["2027-04-05", "2027-04-25", 200_000],
    ]);
  });

  it("estado al 8-dic: 1 pagada, 5 pendientes, liquidación 25-abr", () => {
    const s = planStatus(plan, card, "2026-12-08");
    expect([s.paidCount, s.pendingCount, s.pendingAmount, s.monthly, s.payoffDueDate]).toEqual([1, 5, 1_000_000, 200_000, "2027-04-25"]);
    expect(s.nextInstallment?.dueDate).toBe("2026-12-25");
  });

  it("centavos sobrantes a la primera mensualidad", () => {
    const odd = schedule({ ...plan, originalAmount: 1_000_000, months: 3 }, card);
    expect(odd.map((i) => i.amount)).toEqual([333_334, 333_333, 333_333]);
  });

  it("liquidación anticipada: lo no facturado se cobra en el siguiente corte", () => {
    const s = planStatus({ ...plan, closedAt: "2027-01-10" }, card, "2026-12-08");
    const last = s.installments.at(-1)!;
    expect([last.closingDate, last.dueDate, last.amount, last.covers]).toEqual(["2027-02-05", "2027-02-25", 600_000, 3]);
    expect(s.pendingCount).toBe(5);
    expect(s.payoffDueDate).toBe("2027-02-25");
  });

  it("MSI vigente: el primer corte se deduce de las mensualidades ya pagadas", () => {
    expect(firstClosingFromPaid(1, card, "2026-12-08")).toBe("2026-11-05");
    expect(firstClosingFromPaid(0, card, "2026-12-08")).toBe("2026-12-05");
    // Pago 5 días tras el corte del 15: al 8-dic ya venció el de nov, sigue el de dic.
    expect(firstClosingFromPaid(2, { statementDay: 15, paymentDueDays: 5 }, "2026-12-08")).toBe("2026-10-15");
  });

  it("comprometido por mes y curva de liberación", () => {
    const by = commitmentsByMonth(installments, "2026-12", 6);
    expect(by.map((b) => b.amount)).toEqual([200_000, 200_000, 200_000, 200_000, 200_000, 0]);
    expect(liberationCurve(by).at(-1)).toEqual({ month: "2027-05", amount: 0, freed: 200_000 });
  });

  it("% de ingreso comprometido", () => {
    expect(committedIncomeBp(200_000, 1_000_000, 4_000_000)).toBe(3000);
    expect(committedIncomeBp(1, 1, 0)).toBeNull();
  });
});

describe("estado de la tarjeta al 8-dic", () => {
  const s = status("2026-12-08");

  it("pago para no generar intereses = compras del ciclo + MSI del mes (no la deuda total)", () => {
    expect(s.lastClosing).toBe("2026-12-05");
    expect(s.current.noInterest).toBe(250_000);
    expect(s.current.dueDate).toBe("2026-12-25");
    expect(s.current.remaining).toBe(250_000);
    expect(s.current.daysLeft).toBe(17);
    expect(s.current.source).toBe("estimate");
  });

  it("deuda total incluye el saldo MSI; utilización y disponible", () => {
    expect(s.debt).toBe(1_080_000);
    expect(s.available).toBe(3_920_000);
    expect(s.utilizationBp).toBe(2160);
  });

  it("ciclo abierto: $300 de compras + $2,000 de MSI de enero", () => {
    expect(s.nextProjected).toBe(230_000);
    expect(s.nextDueDate).toBe("2027-01-25");
  });

  it("pago mínimo estimado: 1.25 % de la línea + MSI, acotado al PNGI", () => {
    expect(s.current.minimum).toBe(250_000);
    expect(estimateMinimum(1_000_000, 0, 5_000_000)).toBe(62_500);
    expect(estimateMinimum(1_000_000, 200_000, 1_000_000)).toBe(212_500); // 1.5 % de $8,000 = $120 vs 1.25 % de $10,000 = $125 → $125 + $2,000
  });

  it("el corte del 5-nov reproduce el estado de cuenta: $3,000", () => {
    const nov = status("2026-11-10");
    expect(nov.current.noInterest).toBe(300_000);
  });

  it("los pagos posteriores al corte reducen lo pendiente", () => {
    const after = cardStatus({
      card, debtAt: (d) => accountBalance(account, [...txns, { accountId: "tdc", date: "2026-12-10", amount: 100_000 }], d),
      flows: [...txns, { accountId: "tdc", date: "2026-12-10", amount: 100_000 }], installments, statements: [], today: "2026-12-12",
    });
    expect(after.current.remaining).toBe(150_000);
  });

  it("el estado de cuenta capturado prevalece sobre la estimación", () => {
    const st = status("2026-12-08", [{ closingDate: "2026-12-05", dueDate: "2026-12-24", statementBalance: 1_050_000, noInterestPayment: 260_000, minimumPayment: 70_000 }]);
    expect([st.current.noInterest, st.current.minimum, st.current.dueDate, st.current.source]).toEqual([260_000, 70_000, "2026-12-24", "statement"]);
  });

  it("si la cuenta se abrió después del corte, la estimación es de baja confianza", () => {
    const late = status("2026-12-08", [], { ...card, openingDate: "2026-12-07" });
    expect(late.current.lowConfidence).toBe(true);
  });
});

describe("tarjeta registrada a mitad de ciclo", () => {
  // Saldo inicial de $8,000 el 8-dic; corte día 13, 10 días para pagar (corte 13-nov venció el 23-nov).
  const acc: AccountInput = { id: "mp", type: "credit_card", isLiquid: false, openingBalance: 800_000, openingDate: "2026-12-08" };
  const mp: CardInfo = { id: "mp", name: "Mercado Pago", statementDay: 13, paymentDueDays: 10, creditLimit: 3_000_000, annualFee: null, annualFeeMonth: null, openingDate: "2026-12-08" };
  const mpStatus = (statements: Statement[] = [], flows: TxnInput[] = [], today = "2026-12-08") =>
    cardStatus({ card: mp, debtAt: (d) => accountBalance(acc, flows, d), flows, installments: [], statements, today });

  it("un corte que venció antes del alta se da por pagado y el saldo inicial es del ciclo abierto", () => {
    const st = mpStatus();
    expect([st.current.closingDate, st.current.source, st.current.remaining, st.current.overdue]).toEqual(["2026-11-13", "before_tracking", 0, false]);
    expect([st.nextClosing, st.nextProjected, st.nextDueDate, st.nextSource]).toEqual(["2026-12-13", 800_000, "2026-12-23", "estimate"]);
    expect(upcomingCardOutflows(mp, st, [], "2027-01-31", "2026-12-08")).toEqual([{ date: "2026-12-23", amount: 800_000 }]);
  });

  it("si el corte anterior quedó pendiente, su estado de cuenta capturado prevalece", () => {
    const st = mpStatus([{ closingDate: "2026-11-13", dueDate: "2026-11-23", statementBalance: 300_000, noInterestPayment: 300_000, minimumPayment: null }]);
    expect([st.current.source, st.current.remaining, st.current.overdue]).toEqual(["statement", 300_000, true]);
    expect(st.nextProjected).toBe(500_000);
  });

  it("el estado de cuenta del próximo corte capturado por adelantado prevalece sobre la estimación", () => {
    const next: Statement = { closingDate: "2026-12-13", dueDate: "2026-12-22", statementBalance: 850_000, noInterestPayment: 850_000, minimumPayment: null };
    const st = mpStatus([next]);
    expect([st.nextProjected, st.nextDueDate, st.nextSource]).toEqual([850_000, "2026-12-22", "statement"]);
    // Un abono de $2,000 antes del corte reduce lo que falta de ese estado de cuenta.
    const paid = mpStatus([next], [{ accountId: "mp", date: "2026-12-10", amount: 200_000 }], "2026-12-11");
    expect(paid.nextProjected).toBe(650_000);
  });

  it("si el límite del corte anterior aún no vence (Amex corte 3, 12 días), sigue pendiente con baja confianza", () => {
    const amex: CardInfo = { ...mp, statementDay: 3, paymentDueDays: 12 };
    const st = cardStatus({ card: amex, debtAt: (d) => accountBalance(acc, [], d), flows: [], installments: [], statements: [], today: "2026-12-08" });
    expect([st.current.closingDate, st.current.source, st.current.remaining, st.current.lowConfidence]).toEqual(["2026-12-03", "estimate", 800_000, true]);
  });
});

describe("salidas futuras y alertas", () => {
  it("pendiente actual, ciclo abierto y MSI posteriores", () => {
    const s = status("2026-12-08");
    expect(upcomingCardOutflows(card, s, installments, "2027-03-31", "2026-12-08")).toEqual([
      { date: "2026-12-25", amount: 250_000 },
      { date: "2027-01-25", amount: 230_000 },
      { date: "2027-02-25", amount: 200_000 },
      { date: "2027-03-25", amount: 200_000 },
    ]);
  });

  it("alerta de pago próximo, vencido, utilización y anualidad", () => {
    expect(cardAlerts(card, status("2026-12-21"), "2026-12-21")[0]).toMatchObject({ level: "warning", title: "Amex: pago en 4 días" });
    expect(cardAlerts(card, status("2026-12-27"), "2026-12-27")[0].level).toBe("critical");
    const tight = { ...card, creditLimit: 1_500_000, annualFee: 500_000, annualFeeMonth: 1 };
    const alerts = cardAlerts(tight, status("2026-12-08", [], tight), "2026-12-08");
    expect(alerts.map((a) => a.level)).toEqual(["critical", "info"]); // 72 % de utilización; anualidad 5-ene
  });
});
