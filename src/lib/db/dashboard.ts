import "server-only";
import { cache } from "react";
import { requireHousehold } from "@/lib/auth";
import { getCardViews } from "@/lib/db/cards";
import { getCashflow } from "@/lib/db/cashflow";
import { accountsInScope, getAccounts, getAllTransactions, getCategories, getRecurring, type Scope } from "@/lib/db/finance";
import { getFxRates, getGoalViews, getSettings, getTripItems, getTripPayments, type GoalView } from "@/lib/db/goals";
import { balanceSheet, netWorthHistory } from "@/lib/finance/accounts";
import { financialAlerts, type TripAlertInput } from "@/lib/finance/alerts";
import { addDays, addMonths, monthKey, todayIso } from "@/lib/finance/dates";
import { emergencyMonths, healthScore } from "@/lib/finance/health";
import { sum, type Cents } from "@/lib/finance/money";
import { commitmentsByMonth, committedIncomeBp } from "@/lib/finance/msi";
import { monthlyEquivalent } from "@/lib/finance/recurrence";
import { summarize } from "@/lib/finance/transactions";
import { effectiveDeadline, fundingCheckpoints, tripCost } from "@/lib/finance/trip";

export const goalHref = (g: GoalView["goal"]) => (g.type === "honeymoon" ? "/luna-de-miel" : `/metas/${g.id}`);

/** Todo lo que responde las 5 preguntas, la salud financiera y las alertas, para un alcance (Yo/Hogar). */
export const getDashboard = cache(async (scope: Scope) => {
  const ctx = await requireHousehold();
  const [allAccounts, txns, categories, rules, cards, cash, goalViews, items, payments, fx, settings] = await Promise.all([
    getAccounts(),
    getAllTransactions(),
    getCategories(),
    getRecurring(),
    getCardViews(),
    getCashflow(scope),
    getGoalViews(),
    getTripItems(),
    getTripPayments(),
    getFxRates(),
    getSettings(),
  ]);
  const today = todayIso();
  const accounts = accountsInScope(allAccounts, scope, ctx).filter((a) => !a.archived);
  const ids = new Set(accounts.map((a) => a.id));
  const scopedTxns = txns.filter((t) => ids.has(t.accountId));
  const sheet = balanceSheet(accounts, scopedTxns);

  // ¿Cuánto debo?
  const scopedCards = cards.filter((c) => ids.has(c.account.id) && !c.account.archived);
  const upcomingCardPayments = scopedCards
    .filter((c) => c.status && c.status.current.remaining > 0)
    .map((c) => ({ id: c.account.id, name: c.account.name, amount: c.status!.current.remaining, due: c.status!.current.dueDate }))
    .sort((a, b) => a.due.localeCompare(b.due));
  const msiThisMonth = commitmentsByMonth(scopedCards.flatMap((c) => c.installments), monthKey(today), 1)[0]?.amount ?? 0;
  const cardDebt = sum(scopedCards.map((c) => Math.max(0, c.debt)));
  const configuredCards = scopedCards.filter((c) => c.details && c.details.creditLimit > 0);
  const totalLimit = sum(configuredCards.map((c) => c.details!.creditLimit));
  const utilizationBp = totalLimit > 0 ? Math.round((sum(configuredCards.map((c) => Math.max(0, c.debt))) * 10_000) / totalLimit) : null;

  // ¿Cuánto estoy ahorrando? Mes actual vs anterior y tendencia de 6 meses.
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = addDays(addMonths(monthStart, 1), -1);
  const thisMonth = summarize(scopedTxns, categories, { from: monthStart, to: today });
  const prevStart = addMonths(monthStart, -1);
  const lastMonth = summarize(scopedTxns, categories, { from: prevStart, to: addDays(monthStart, -1) });
  const firstDate = scopedTxns.reduce<string | null>((min, t) => (min === null || t.date < min ? t.date : min), null);
  const trend = Array.from({ length: 6 }, (_, i) => addMonths(monthStart, i - 5))
    .filter((start) => firstDate !== null && start.slice(0, 7) >= firstDate.slice(0, 7))
    .map((start) => {
      const s = summarize(scopedTxns, categories, { from: start, to: addDays(addMonths(start, 1), -1) });
      return { month: start.slice(0, 7), income: s.income, expense: s.expense, net: s.net };
    });

  // Ventana de la tasa de ahorro: 3 meses completos; sin ingresos en ellos, el mes en curso.
  let savingsWindow = { from: addMonths(monthStart, -3), to: addDays(monthStart, -1), months: 3, label: "últimos 3 meses completos" };
  let window = summarize(scopedTxns, categories, savingsWindow);
  if (window.income <= 0) {
    savingsWindow = { from: monthStart, to: today, months: 1, label: "este mes (aún sin 3 meses completos)" };
    window = thisMonth;
  }

  // Compromisos fijos (reglas activas de cuentas en el alcance).
  const activeRules = rules.filter((r) => r.active && ids.has(r.accountId));
  const fixedIncome = sum(activeRules.filter((r) => r.type === "income" && r.certainty === "confirmed").map(monthlyEquivalent));
  const fixedExpense = sum(activeRules.filter((r) => r.type === "expense").map(monthlyEquivalent));
  const committedBp = committedIncomeBp(msiThisMonth, fixedExpense, fixedIncome);
  // Gasto esencial mensual: promedio de la ventana o los gastos fijos, lo que sea mayor (conservador).
  const essentialMonthly: Cents = Math.max(Math.round(window.expenseByNature.essential / savingsWindow.months), fixedExpense);

  // Metas.
  const activeGoals = goalViews.filter((g) => !g.goal.archived);
  const mainGoal = [...activeGoals].sort((a, b) => a.goal.priority - b.goal.priority || a.goal.deadline.localeCompare(b.goal.deadline))[0] ?? null;
  const honeymoon = activeGoals.find((g) => g.goal.type === "honeymoon") ?? null;
  let trip: (TripAlertInput & { effectiveDeadline: string }) | null = null;
  if (honeymoon) {
    const refRates = Object.fromEntries(fx.map((r) => [r.currency, r.rate]));
    const cost = tripCost(items.filter((i) => i.goalId === honeymoon.goal.id), payments, refRates, settings.fxContingencyBp);
    const checkpoints = fundingCheckpoints(cost, honeymoon.progress.allocated, settings.fxContingencyBp, honeymoon.goal.deadline, today);
    trip = {
      name: honeymoon.goal.name,
      href: "/luna-de-miel",
      cost: cost.total,
      cap: honeymoon.goal.targetAmount,
      checkpoints,
      effectiveDeadline: effectiveDeadline(checkpoints, honeymoon.goal.deadline),
    };
  }

  const health = healthScore({
    savingsRateBp: window.savingsRateBp,
    emergencyMonthsX100: emergencyMonths(cash.liquidity.emergency, essentialMonthly),
    utilizationBp,
    committedIncomeBp: committedBp,
    goalCoverageBp: mainGoal ? (mainGoal.progress.risk === "done" ? "done" : mainGoal.progress.coverageBp) : null,
  });

  const alerts = financialAlerts({
    today,
    sts: cash.sts,
    hasIncome: cash.hasIncome,
    goals: activeGoals.map((g) => ({ name: g.goal.name, href: goalHref(g.goal), risk: g.progress.risk, coverageBp: g.progress.coverageBp, requiredMonthly: g.progress.requiredMonthly })),
    trip,
    committedIncomeBp: committedBp,
    cardAlerts: scopedCards.flatMap((c) => c.alerts),
  });

  const firstOpening = accounts.map((a) => a.openingDate).sort()[0];
  const history = firstOpening ? netWorthHistory(accounts, scopedTxns, today, 12).filter((p) => p.month >= firstOpening.slice(0, 7)) : [];

  return {
    ctx,
    today,
    monthEnd,
    allAccounts,
    accounts,
    categories,
    scopedTxns,
    cards,
    rules,
    goalViews,
    cash,
    sheet,
    debt: { total: sheet.liabilities, cards: cardDebt, upcomingCardPayments, msiThisMonth },
    savings: { thisMonth, lastMonth, trend },
    mainGoal,
    trip,
    health,
    healthInputs: {
      savingsWindow,
      savingsIncome: window.income,
      savingsNet: window.net,
      essentialMonthly,
      emergencyFund: cash.liquidity.emergency,
      cardDebt: sum(configuredCards.map((c) => Math.max(0, c.debt))),
      totalLimit,
      fixedIncome,
      fixedExpense,
      msiThisMonth,
    },
    alerts,
    history,
  };
});
