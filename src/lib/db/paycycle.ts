import "server-only";
import { cache } from "react";
import { requireHousehold } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isLiability } from "@/lib/finance/accounts";
import { quincenaAdvice } from "@/lib/finance/advice";
import { addDays, addMonths, compareDates, todayIso, type IsoDate } from "@/lib/finance/dates";
import { incomingUntil, overdueExpected, pendingBetween, type ExpectedIncome } from "@/lib/finance/expected";
import { parseCents, sum, type Cents } from "@/lib/finance/money";
import { currentPayPeriod, discretionarySpent, periodCarryover, quincenaPlan, type PayDays, type PlanLine } from "@/lib/finance/paycycle";
import { monthlyProjection, projectionMonths, type FlowLine } from "@/lib/finance/projection";
import { occurrences } from "@/lib/finance/recurrence";
import { getCardViews } from "./cards";
import { goalHref } from "./dashboard";
import { getAccounts, getAllTransactions, getCategories, getRecurring } from "./finance";
import { getAllocations, getContributionPlans, getGoalViews } from "./goals";

export type PayPlan = {
  id: string;
  memberId: string;
  payDays: PayDays;
  discretionaryLimit: Cents;
  categoryIds: string[];
  /** Desde cuándo existe el plan: antes de esa fecha las salidas no estaban presupuestadas. */
  since: IsoDate;
};

export type StoredExpected = ExpectedIncome & { memberId: string; accountId: string; categoryId: string | null; transactionId: string | null };

/** Nombres de categoría por omisión para "salidas" (se buscan en el catálogo; nunca se inventan ids). */
export const DEFAULT_DISCRETIONARY = ["Restaurantes", "Entretenimiento", "Compras", "Uber y taxis"];

export const getPayPlans = cache(async (): Promise<PayPlan[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pay_plans")
    .select("id, member_id, pay_day_1, pay_day_2, discretionary_limit, discretionary_category_ids, created_at");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    memberId: r.member_id,
    payDays: { first: r.pay_day_1, second: r.pay_day_2 },
    discretionaryLimit: parseCents(r.discretionary_limit),
    categoryIds: r.discretionary_category_ids ?? [],
    since: todayIso(new Date(r.created_at)),
  }));
});

export const getExpectedIncomes = cache(async (): Promise<StoredExpected[]> => {
  const [txns, rows] = await Promise.all([
    getAllTransactions(),
    (async () => {
      const supabase = await createClient();
      const { data, error } = await supabase
        .from("expected_incomes")
        .select("id, member_id, account_id, category_id, goal_id, description, amount, expected_date, cancelled, transaction_id")
        .order("expected_date");
      if (error) throw error;
      return data ?? [];
    })(),
  ]);
  const byId = new Map(txns.map((t) => [t.id, t]));
  return rows.map((r) => {
    const t = r.transaction_id ? byId.get(r.transaction_id) : undefined;
    return {
      id: r.id,
      memberId: r.member_id,
      accountId: r.account_id,
      categoryId: r.category_id,
      goalId: r.goal_id,
      transactionId: r.transaction_id,
      description: r.description,
      amount: parseCents(r.amount),
      expectedDate: r.expected_date,
      cancelled: r.cancelled,
      received: t ? { amount: t.amount, date: t.date } : null,
    };
  });
});

const DEFAULT_DAYS: PayDays = { first: 15, second: 31 };

/**
 * Plan de la quincena en curso del miembro actual (ver BUSINESS_RULES §11). Solo compone datos; los cálculos
 * viven en src/lib/finance/paycycle.ts y advice.ts.
 */
export const getQuincena = cache(async () => {
  const ctx = await requireHousehold();
  const [plans, expected, accounts, txns, categories, rules, cards, contributions, goalViews, allocations] = await Promise.all([
    getPayPlans(),
    getExpectedIncomes(),
    getAccounts(),
    getAllTransactions(),
    getCategories(),
    getRecurring(),
    getCardViews(),
    getContributionPlans(),
    getGoalViews(),
    getAllocations(),
  ]);
  const today = todayIso();
  const me = ctx.member.id;
  const payPlan = plans.find((p) => p.memberId === me) ?? null;
  const period = currentPayPeriod(today, payPlan?.payDays ?? DEFAULT_DAYS);
  const { start, end } = period;
  const inPeriod = (d: IsoDate) => compareDates(d, start) >= 0 && compareDates(d, end) <= 0;

  const mine = accounts.filter((a) => a.ownerMemberId === me && !a.archived);
  const cashIds = new Set(mine.filter((a) => !isLiability(a.type)).map((a) => a.id));
  const liquidIds = new Set(mine.filter((a) => a.isLiquid && !isLiability(a.type)).map((a) => a.id));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  // Ocurrencias anteriores al alta de la cuenta ya están incluidas en su saldo inicial.
  const opening = new Map(accounts.map((a) => [a.id, a.openingDate]));
  const afterOpening = (accountId: string, date: IsoDate) => compareDates(date, opening.get(accountId) ?? date) >= 0;

  // Ingreso: reglas confirmadas (nómina) + comisiones esperadas que ya entraron + otros ingresos registrados en el
  // periodo (p. ej. la primera quincena, antes de que empiece la regla). Sin doble conteo: se omiten los ingresos
  // ligados a una regla o a un esperado, y los que coinciden en cuenta, fecha y monto con una ocurrencia de regla.
  const myExpected = expected.filter((e) => e.memberId === me);
  const ruleIncome = rules
    .filter((r) => r.active && r.type === "income" && r.certainty === "confirmed" && liquidIds.has(r.accountId))
    .flatMap((r) => occurrences(r, start, end).filter((o) => afterOpening(r.accountId, o.date)).map((o) => ({ label: r.description, date: o.date, amount: o.amount, key: `${r.accountId}|${o.date}|${o.amount}` })));
  const ruleKeys = new Set(ruleIncome.map((l) => l.key));
  const expectedTxns = new Set(myExpected.map((e) => e.transactionId).filter((id): id is string => id !== null));
  const otherIncome: PlanLine[] = txns
    .filter((t) => t.type === "income" && liquidIds.has(t.accountId) && inPeriod(t.date))
    .filter((t) => !t.recurringRuleId && !expectedTxns.has(t.id) && !ruleKeys.has(`${t.accountId}|${t.date}|${t.amount}`))
    .map((t) => ({ label: t.description || t.merchant || "Ingreso registrado", date: t.date, amount: t.amount }));
  const incomes: PlanLine[] = [
    ...ruleIncome.map(({ label, date, amount }) => ({ label, date, amount })),
    ...myExpected
      .filter((e) => !e.cancelled && e.received && inPeriod(e.received.date))
      .map((e) => ({ label: e.description, date: e.received!.date, amount: e.received!.amount })),
    ...otherIncome,
  ];

  // Fijos: reglas de gasto de mis cuentas de efectivo (los cargos a tarjeta llegan en el pago de la tarjeta).
  const fixed: PlanLine[] = rules
    .filter((r) => r.active && r.type === "expense" && cashIds.has(r.accountId))
    .flatMap((r) => occurrences(r, start, end).filter((o) => afterOpening(r.accountId, o.date)).map((o) => ({ label: r.description, date: o.date, amount: o.amount })));

  // Salidas del periodo y salidas por tarjeta (para no contarlas dos veces en el pago de la tarjeta).
  const selected = payPlan?.categoryIds ?? [];
  const spendTxns = txns.map((t) => ({ date: t.date, amount: t.amount, type: t.type, categoryId: t.categoryId, memberId: t.memberId, accountId: t.accountId }));
  const spentOn = (accountId: string | null, from: IsoDate, to: IsoDate) =>
    discretionarySpent({ txns: accountId ? spendTxns.filter((t) => t.accountId === accountId) : spendTxns, categories, selected, memberId: me, from, to });
  const spent = spentOn(null, start, end);

  /** Pago de tarjeta menos las salidas cargadas a ella en ese ciclo desde que existe el plan (ya presupuestadas). */
  const netOfSalidas = (accountId: string, amount: Cents, cycleFrom: IsoDate, cycleTo: IsoDate) => {
    if (amount <= 0) return { net: 0, already: 0 };
    const since = payPlan && compareDates(payPlan.since, cycleFrom) > 0 ? payPlan.since : cycleFrom;
    const already = payPlan && compareDates(since, cycleTo) <= 0 ? Math.min(amount, spentOn(accountId, since, cycleTo)) : 0;
    return { net: amount - already, already };
  };
  const myCards = cards.filter((c) => c.account.ownerMemberId === me && !c.account.archived && c.status && c.info);

  // Tarjetas: pagos que vencen en el periodo (pago para no generar intereses, incluye MSI).
  // Las salidas cargadas a la tarjeta desde que existe el plan ya se presupuestaron en su quincena: se descuentan.
  const cardLines: PlanLine[] = [];
  let cardSalidasDeducted: Cents = 0;
  for (const c of myCards) {
    const s = c.status!;
    const add = (date: IsoDate, amount: Cents, cycleFrom: IsoDate, cycleTo: IsoDate, label: string) => {
      const { net, already } = netOfSalidas(c.account.id, amount, cycleFrom, cycleTo);
      cardSalidasDeducted += already;
      if (net > 0) cardLines.push({ label, date, amount: net });
    };
    const cur = s.current;
    // Ciclo del pago actual: del corte anterior (exclusivo) al corte del estado de cuenta.
    const curFrom = addMonths(cur.closingDate, -1);
    if (cur.overdue && cur.remaining > 0) add(today, cur.remaining, curFrom, cur.closingDate, `Pago ${c.account.name} (vencido)`);
    else if (inPeriod(cur.dueDate)) add(cur.dueDate, cur.noInterest, curFrom, cur.closingDate, `Pago ${c.account.name}`);
    if (inPeriod(s.nextDueDate)) add(s.nextDueDate, s.nextProjected, s.lastClosing, s.nextClosing, `Pago ${c.account.name} (próximo corte)`);
  }

  // Ahorro fijo: mis planes de aportación con fecha en el periodo.
  const activeGoals = new Map(goalViews.filter((g) => !g.goal.archived).map((g) => [g.goal.id, g]));
  const asRule = (p: (typeof contributions)[number]) => ({ ...p, type: "expense" as const, certainty: "confirmed" as const });
  const savings: PlanLine[] = contributions
    .filter((p) => p.active && p.memberId === me && activeGoals.has(p.goalId))
    .flatMap((p) => occurrences(asRule(p), start, end).map((o) => ({ label: `Apartar para ${activeGoals.get(p.goalId)!.goal.name}`, date: o.date, amount: o.amount })));

  // Saldo libre al inicio del periodo: cubre faltantes (no es ingreso).
  const carryover = periodCarryover({ accounts: mine, txns, allocations, start, today });
  const plan = payPlan
    ? quincenaPlan({ period, incomes, fixed, cards: cardLines, savings, discretionaryLimit: payPlan.discretionaryLimit, spent, carryover })
    : null;

  // Meta principal y lo que se aparta para ella en el periodo (entre los dos).
  const main = [...activeGoals.values()].sort((a, b) => a.goal.priority - b.goal.priority || a.goal.deadline.localeCompare(b.goal.deadline))[0] ?? null;
  const mainGoal = main
    ? {
        id: main.goal.id,
        name: main.goal.name,
        href: goalHref(main.goal),
        risk: main.progress.risk,
        requiredMonthly: main.progress.requiredMonthly,
        earmarkedPending: sum(
          expected.filter((e) => e.goalId === main.goal.id && !e.cancelled && !e.received && e.expectedDate <= main.goal.deadline).map((e) => e.amount),
        ),
        savingsThisPeriod: sum(
          contributions
            .filter((p) => p.active && p.goalId === main.goal.id)
            .flatMap((p) => occurrences(asRule(p), start, end).map((o) => o.amount)),
        ),
      }
    : null;

  // Proyección por mes (§12): de hoy al fin del último mes proyectado. Lo seguro y lo esperado por separado.
  const months = projectionMonths(today, myExpected);
  const horizon = addDays(addMonths(`${today.slice(0, 7)}-01`, months), -1);
  const ruleLines = (pred: (r: (typeof rules)[number]) => boolean): FlowLine[] =>
    rules.filter((r) => r.active && pred(r)).flatMap((r) => occurrences(r, today, horizon).map((o) => ({ date: o.date, amount: o.amount })));
  const projCards: FlowLine[] = [];
  for (const c of myCards) {
    const s = c.status!;
    const cur = s.current;
    if (cur.remaining > 0 && (cur.overdue || compareDates(cur.dueDate, today) >= 0)) {
      projCards.push({ date: cur.overdue ? today : cur.dueDate, amount: netOfSalidas(c.account.id, cur.remaining, addMonths(cur.closingDate, -1), cur.closingDate).net });
    }
    projCards.push({ date: s.nextDueDate, amount: netOfSalidas(c.account.id, s.nextProjected, s.lastClosing, s.nextClosing).net });
    for (const it of c.installments) {
      if (compareDates(it.closingDate, s.nextClosing) > 0 && compareDates(it.dueDate, horizon) <= 0) projCards.push({ date: it.dueDate, amount: it.amount });
    }
  }
  const projection = monthlyProjection({
    today,
    months,
    income: [
      ...ruleLines((r) => r.type === "income" && r.certainty === "confirmed" && liquidIds.has(r.accountId)),
      // Comisiones que ya entraron (monto real) cuentan como seguras.
      ...myExpected.filter((e) => !e.cancelled && e.received).map((e) => ({ date: e.received!.date, amount: e.received!.amount })),
    ],
    expected: myExpected,
    fixed: ruleLines((r) => r.type === "expense" && cashIds.has(r.accountId)),
    cards: projCards.filter((l) => l.amount > 0),
    savings: contributions
      .filter((p) => p.active && p.memberId === me && activeGoals.has(p.goalId))
      .flatMap((p) => occurrences(asRule(p), today, horizon).map((o) => ({ date: o.date, amount: o.amount }))),
    payDays: payPlan?.payDays ?? null,
    discretionaryLimit: payPlan?.discretionaryLimit ?? 0,
    currentRemaining: plan ? plan.remaining : 0,
  });

  // Por llegar en esta quincena (comisiones, aguinaldo): no cuentan hasta "Ya entró".
  const withGoal = <T extends { items: StoredExpected[] }>(x: T) => ({
    ...x,
    items: x.items.map((e) => ({ ...e, goalName: e.goalId ? (activeGoals.get(e.goalId)?.goal.name ?? null) : null })),
  });
  const nextPeriod = currentPayPeriod(period.nextPay, payPlan?.payDays ?? DEFAULT_DAYS);
  const incoming = {
    current: withGoal(incomingUntil(myExpected, end)),
    next: { ...withGoal(incomingUntil(myExpected.filter((e) => compareDates(e.expectedDate, end) > 0), nextPeriod.end)), start: nextPeriod.start, end: nextPeriod.end },
  };

  const overdue = overdueExpected(myExpected, today);
  const nextIncomeDate =
    rules
      .filter((r) => r.active && r.type === "income" && r.certainty === "confirmed" && liquidIds.has(r.accountId))
      .flatMap((r) => occurrences(r, addDays(end, 1), addDays(end, 45)).map((o) => o.date))
      .sort(compareDates)[0] ?? null;
  const advice = quincenaAdvice({ plan, mainGoal, overdueExpected: overdue, nextIncomeDate });

  return {
    ctx,
    today,
    period,
    payPlan,
    plan,
    lines: { incomes, fixed, cards: cardLines, savings },
    cardSalidasDeducted,
    advice,
    mainGoal,
    projection,
    incoming,
    /** Comisiones aún esperadas dentro del periodo: no cuentan hasta que entren. */
    expectedPending: pendingBetween(myExpected, today, end),
    overdue,
    categories,
    accounts: mine,
    accountName,
  };
});
