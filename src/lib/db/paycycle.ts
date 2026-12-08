import "server-only";
import { cache } from "react";
import { requireHousehold } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isLiability } from "@/lib/finance/accounts";
import { quincenaAdvice } from "@/lib/finance/advice";
import { addMonths, compareDates, todayIso, type IsoDate } from "@/lib/finance/dates";
import { overdueExpected, pendingBetween, type ExpectedIncome } from "@/lib/finance/expected";
import { parseCents, sum, type Cents } from "@/lib/finance/money";
import { currentPayPeriod, discretionarySpent, quincenaPlan, type PayDays, type PlanLine } from "@/lib/finance/paycycle";
import { occurrences } from "@/lib/finance/recurrence";
import { getCardViews } from "./cards";
import { goalHref } from "./dashboard";
import { getAccounts, getAllTransactions, getCategories, getRecurring } from "./finance";
import { getContributionPlans, getGoalViews } from "./goals";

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
        .select("id, member_id, account_id, category_id, description, amount, expected_date, cancelled, transaction_id")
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
  const [plans, expected, accounts, txns, categories, rules, cards, contributions, goalViews] = await Promise.all([
    getPayPlans(),
    getExpectedIncomes(),
    getAccounts(),
    getAllTransactions(),
    getCategories(),
    getRecurring(),
    getCardViews(),
    getContributionPlans(),
    getGoalViews(),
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

  // Ingreso: reglas confirmadas (nómina) + comisiones esperadas que ya entraron en el periodo.
  const myExpected = expected.filter((e) => e.memberId === me);
  const incomes: PlanLine[] = [
    ...rules
      .filter((r) => r.active && r.type === "income" && r.certainty === "confirmed" && liquidIds.has(r.accountId))
      .flatMap((r) => occurrences(r, start, end).map((o) => ({ label: r.description, date: o.date, amount: o.amount }))),
    ...myExpected
      .filter((e) => !e.cancelled && e.received && inPeriod(e.received.date))
      .map((e) => ({ label: e.description, date: e.received!.date, amount: e.received!.amount })),
  ];

  // Fijos: reglas de gasto de mis cuentas de efectivo (los cargos a tarjeta llegan en el pago de la tarjeta).
  const fixed: PlanLine[] = rules
    .filter((r) => r.active && r.type === "expense" && cashIds.has(r.accountId))
    .flatMap((r) => occurrences(r, start, end).map((o) => ({ label: r.description, date: o.date, amount: o.amount })));

  // Salidas del periodo y salidas por tarjeta (para no contarlas dos veces en el pago de la tarjeta).
  const selected = payPlan?.categoryIds ?? [];
  const spendTxns = txns.map((t) => ({ date: t.date, amount: t.amount, type: t.type, categoryId: t.categoryId, memberId: t.memberId, accountId: t.accountId }));
  const spentOn = (accountId: string | null, from: IsoDate, to: IsoDate) =>
    discretionarySpent({ txns: accountId ? spendTxns.filter((t) => t.accountId === accountId) : spendTxns, categories, selected, memberId: me, from, to });
  const spent = spentOn(null, start, end);

  // Tarjetas: pagos que vencen en el periodo (pago para no generar intereses, incluye MSI).
  // Las salidas cargadas a la tarjeta desde que existe el plan ya se presupuestaron en su quincena: se descuentan.
  const cardLines: PlanLine[] = [];
  let cardSalidasDeducted: Cents = 0;
  for (const c of cards) {
    if (c.account.ownerMemberId !== me || c.account.archived || !c.status || !c.info) continue;
    const s = c.status;
    const add = (date: IsoDate, amount: Cents, cycleFrom: IsoDate, cycleTo: IsoDate, label: string) => {
      if (amount <= 0) return;
      const since = payPlan && compareDates(payPlan.since, cycleFrom) > 0 ? payPlan.since : cycleFrom;
      const already = payPlan && compareDates(since, cycleTo) <= 0 ? Math.min(amount, spentOn(c.account.id, since, cycleTo)) : 0;
      cardSalidasDeducted += already;
      if (amount - already > 0) cardLines.push({ label, date, amount: amount - already });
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

  const plan = payPlan
    ? quincenaPlan({ period, incomes, fixed, cards: cardLines, savings, discretionaryLimit: payPlan.discretionaryLimit, spent })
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
        savingsThisPeriod: sum(
          contributions
            .filter((p) => p.active && p.goalId === main.goal.id)
            .flatMap((p) => occurrences(asRule(p), start, end).map((o) => o.amount)),
        ),
      }
    : null;

  const overdue = overdueExpected(myExpected, today);
  const advice = quincenaAdvice({ plan, mainGoal, overdueExpected: overdue });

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
    /** Comisiones aún esperadas dentro del periodo: no cuentan hasta que entren. */
    expectedPending: pendingBetween(myExpected, today, end),
    overdue,
    categories,
    accounts: mine,
    accountName,
  };
});
