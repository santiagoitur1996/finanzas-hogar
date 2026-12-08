import "server-only";
import { cache } from "react";
import { requireHousehold } from "@/lib/auth";
import { accountBalance, isLiability } from "@/lib/finance/accounts";
import { upcomingCardOutflows } from "@/lib/finance/cards";
import { addDays, todayIso } from "@/lib/finance/dates";
import { sum, type Cents } from "@/lib/finance/money";
import { deficitActions, liquidityBreakdown, recurringEvents, safeToSpend, type CashEvent, type ScheduledRule } from "@/lib/finance/sts";
import { tripCost } from "@/lib/finance/trip";
import { getCardViews } from "./cards";
import { accountsInScope, getAccounts, getAllTransactions, getRecurring, type Scope } from "./finance";
import { getAllocations, getContributionPlans, getFxRates, getGoals, getSettings, getTripItems, getTripPayments } from "./goals";

/**
 * Flujo de efectivo proyectado del alcance (Yo = mis cuentas; Hogar = todas las visibles), Safe to Spend y
 * desglose de liquidez. Solo compone datos; todos los cálculos viven en src/lib/finance.
 */
export const getCashflow = cache(async (scope: Scope, calendarDays = 90) => {
  const ctx = await requireHousehold();
  const [accounts, txns, rules, cards, goals, allocations, plans, items, payments, fx, settings] = await Promise.all([
    getAccounts(),
    getAllTransactions(),
    getRecurring(),
    getCardViews(),
    getGoals(),
    getAllocations(),
    getContributionPlans(),
    getTripItems(),
    getTripPayments(),
    getFxRates(),
    getSettings(),
  ]);
  const today = todayIso();
  const end = addDays(today, Math.max(calendarDays, settings.horizonDays));
  const inScope = accountsInScope(accounts, scope, ctx).filter((a) => !a.archived);
  const ids = new Set(inScope.map((a) => a.id));
  const liquidAccounts = inScope.filter((a) => a.isLiquid && !isLiability(a.type));
  const liquidIds = new Set(liquidAccounts.map((a) => a.id));
  const liquid = sum(liquidAccounts.map((a) => accountBalance(a, txns)));

  // Apartados sobre cuentas líquidas del alcance (los de inversiones no restan liquidez).
  const goalType = new Map(goals.map((g) => [g.id, g.type]));
  const liquidAllocations = allocations.filter((a) => liquidIds.has(a.accountId) && a.date <= today);
  const emergency = sum(liquidAllocations.filter((a) => goalType.get(a.goalId) === "emergency").map((a) => a.amount));
  const allocated = sum(liquidAllocations.filter((a) => goalType.get(a.goalId) !== "emergency").map((a) => a.amount));

  const postedToday = new Set(txns.filter((t) => t.date === today && t.recurringRuleId).map((t) => t.recurringRuleId!));
  const scheduled: ScheduledRule[] = rules
    .filter((r) => r.active && ids.has(r.accountId) && (r.type === "expense" || liquidIds.has(r.accountId)))
    .map((r) => ({ ...r, label: r.description }));
  const activeGoals = new Map(goals.filter((g) => !g.archived).map((g) => [g.id, g]));
  const contributionRules: ScheduledRule[] = plans
    .filter((p) => p.active && liquidIds.has(p.accountId) && activeGoals.has(p.goalId))
    .map((p) => ({
      id: p.id,
      type: "expense",
      amount: p.amount,
      frequency: p.frequency,
      startDate: p.startDate,
      dayOfMonth: p.dayOfMonth,
      secondDay: p.secondDay,
      certainty: "confirmed",
      accountId: p.accountId,
      goalId: p.goalId,
      label: `Apartar para ${activeGoals.get(p.goalId)!.name}`,
    }));

  const events: CashEvent[] = [
    ...recurringEvents(scheduled, postedToday, today, end),
    ...recurringEvents(contributionRules, new Set(), addDays(today, 1), end, "contribution"),
  ];
  for (const c of cards) {
    if (!ids.has(c.account.id) || !c.info || !c.status) continue;
    for (const f of upcomingCardOutflows(c.info, c.status, c.installments, end, today)) {
      events.push({ date: f.date, amount: -f.amount, label: `Pago ${c.account.name}`, kind: "card" });
    }
  }
  // Pagos a proveedores: se cubren con el apartado de la meta, por eso no restan del StS (se muestran en el calendario).
  const refRates = Object.fromEntries(fx.map((r) => [r.currency, r.rate]));
  for (const goal of activeGoals.values()) {
    const goalItems = items.filter((i) => i.goalId === goal.id);
    if (goalItems.length === 0) continue;
    const cost = tripCost(goalItems, payments, refRates, settings.fxContingencyBp);
    for (const ic of cost.items) {
      if (ic.pendingMxn > 0 && ic.item.paymentDueDate && ic.item.paymentDueDate >= today && ic.item.paymentDueDate <= end) {
        events.push({ date: ic.item.paymentDueDate, amount: -ic.pendingMxn, label: `${goal.name}: ${ic.item.supplier ?? ic.item.destination}`, kind: "trip", goalId: goal.id, informational: true });
      }
    }
  }

  const startBalance = liquid - emergency - allocated;
  const sts = safeToSpend({ startBalance, events, buffer: settings.bufferCents, horizonDays: settings.horizonDays, today });
  const liquidity = liquidityBreakdown(liquid, emergency, allocated, sts.committed);
  const allocatedByGoal = (goalId: string): Cents => sum(liquidAllocations.filter((a) => a.goalId === goalId).map((a) => a.amount));
  const actions =
    sts.sts < 0
      ? deficitActions({
          deficit: -sts.sts,
          events,
          minDate: sts.minDate,
          goals: [...activeGoals.values()].map((g) => ({ id: g.id, name: g.name, priority: g.priority, allocatedInScope: allocatedByGoal(g.id) })),
        })
      : [];

  return { today, end, settings, sts, liquidity, events, actions, hasIncome: events.some((e) => e.kind === "income") };
});
