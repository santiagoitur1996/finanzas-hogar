import "server-only";
import { cache } from "react";
import { requireHousehold } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayIso, type IsoDate } from "@/lib/finance/dates";
import { goalProgress, type Goal, type GoalEntry, type GoalProgress, type GoalType } from "@/lib/finance/goals";
import { parseCents, sum, type Cents, type Currency } from "@/lib/finance/money";
import { monthlyEquivalent, type Frequency } from "@/lib/finance/recurrence";
import type { TripCategory, TripItem, TripPayment, TripStatus } from "@/lib/finance/trip";

export type StoredGoal = Goal & { isShared: boolean; createdBy: string; archived: boolean };
export type Allocation = { id: string; goalId: string; memberId: string; accountId: string; amount: Cents; date: IsoDate; note: string | null; tripPaymentId: string | null };
export type ContributionPlan = {
  id: string;
  goalId: string;
  memberId: string;
  accountId: string;
  amount: Cents;
  frequency: Frequency;
  startDate: IsoDate;
  dayOfMonth: number | null;
  secondDay: number | null;
  active: boolean;
};
export type ExternalContribution = { id: string; goalId: string; contributorName: string; amount: Cents; date: IsoDate; status: "promised" | "received"; note: string | null };
export type StoredTripItem = TripItem & { goalId: string; cancellationPolicy: string | null; notes: string | null };
export type StoredTripPayment = TripPayment & { id: string; transactionId: string };
export type FxRate = { currency: Currency; rate: string; date: IsoDate; source: string | null };

export type HouseholdSettings = { bufferCents: Cents; horizonDays: number; fxContingencyBp: number };

export async function getSettings(): Promise<HouseholdSettings> {
  const s = (await requireHousehold()).household.settings;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return { bufferCents: num(s.buffer_cents, 300_000), horizonDays: num(s.sts_horizon_days, 45), fxContingencyBp: num(s.fx_contingency_bp, 800) };
}

export const getGoals = cache(async (): Promise<StoredGoal[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("goals")
    .select("id, name, type, target_amount, start_date, deadline, priority, is_shared, created_by, archived_at")
    .order("priority")
    .order("deadline");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type as GoalType,
    targetAmount: parseCents(r.target_amount),
    startDate: r.start_date,
    deadline: r.deadline,
    priority: r.priority,
    isShared: r.is_shared,
    createdBy: r.created_by,
    archived: r.archived_at !== null,
  }));
});

export const getAllocations = cache(async (): Promise<Allocation[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("goal_allocations").select("id, goal_id, member_id, account_id, amount, date, note, trip_payment_id").order("date", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    goalId: r.goal_id,
    memberId: r.member_id,
    accountId: r.account_id,
    amount: parseCents(r.amount),
    date: r.date,
    note: r.note,
    tripPaymentId: r.trip_payment_id,
  }));
});

export const getContributionPlans = cache(async (): Promise<ContributionPlan[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("goal_contribution_plans").select("id, goal_id, member_id, account_id, amount, frequency, start_date, day_of_month, second_day, active").order("created_at");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    goalId: r.goal_id,
    memberId: r.member_id,
    accountId: r.account_id,
    amount: parseCents(r.amount),
    frequency: r.frequency as Frequency,
    startDate: r.start_date,
    dayOfMonth: r.day_of_month,
    secondDay: r.second_day,
    active: r.active,
  }));
});

export const getExternalContributions = cache(async (): Promise<ExternalContribution[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("goal_external_contributions").select("id, goal_id, contributor_name, amount, date, status, note").order("date");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    goalId: r.goal_id,
    contributorName: r.contributor_name,
    amount: parseCents(r.amount),
    date: r.date,
    status: r.status as ExternalContribution["status"],
    note: r.note,
  }));
});

/** numeric(18,8) llega como número o texto: lo normalizamos a texto decimal sin notación científica. */
function rateText(v: number | string): string {
  return typeof v === "string" ? v : v.toFixed(8);
}

export const getTripItems = cache(async (): Promise<StoredTripItem[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trip_items")
    .select("id, goal_id, destination, category, supplier, currency, amount, fx_rate, status, payment_due_date, cancellation_policy, notes")
    .order("payment_due_date", { nullsFirst: false })
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    goalId: r.goal_id,
    destination: r.destination,
    category: r.category as TripCategory,
    supplier: r.supplier,
    currency: r.currency as Currency,
    amount: parseCents(r.amount),
    fxRate: rateText(r.fx_rate),
    status: r.status as TripStatus,
    paymentDueDate: r.payment_due_date,
    cancellationPolicy: r.cancellation_policy,
    notes: r.notes,
  }));
});

export const getTripPayments = cache(async (): Promise<StoredTripPayment[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("trip_payments").select("id, trip_item_id, transaction_id, date, amount, amount_mxn").order("date");
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id, itemId: r.trip_item_id, transactionId: r.transaction_id, date: r.date, amount: parseCents(r.amount), amountMxn: parseCents(r.amount_mxn) }));
});

/** Tipo de cambio de referencia vigente por moneda (el más reciente capturado). */
export const getFxRates = cache(async (): Promise<FxRate[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("fx_rates").select("currency, rate, date, source").order("date", { ascending: false });
  if (error) throw error;
  const latest = new Map<string, FxRate>();
  for (const r of data ?? []) if (!latest.has(r.currency)) latest.set(r.currency, { currency: r.currency as Currency, rate: rateText(r.rate), date: r.date, source: r.source });
  return [...latest.values()];
});

export type GoalView = {
  goal: StoredGoal;
  progress: GoalProgress;
  entries: GoalEntry[];
  allocations: Allocation[];
  plans: ContributionPlan[];
  external: ExternalContribution[];
  plannedMonthly: Cents;
};

/** Progreso de cada meta visible: apartados (incluye liberaciones por pagos), pagos a proveedores y terceros. */
export const getGoalViews = cache(async (): Promise<GoalView[]> => {
  const [goals, allocations, plans, external, items, payments] = await Promise.all([
    getGoals(),
    getAllocations(),
    getContributionPlans(),
    getExternalContributions(),
    getTripItems(),
    getTripPayments(),
  ]);
  const today = todayIso();
  const itemGoal = new Map(items.map((i) => [i.id, i.goalId]));
  return goals.map((goal) => {
    const own = allocations.filter((a) => a.goalId === goal.id);
    const ext = external.filter((e) => e.goalId === goal.id);
    const goalPlans = plans.filter((p) => p.goalId === goal.id);
    const entries: GoalEntry[] = [
      ...own.map((a) => ({ date: a.date, amount: a.amount, kind: "allocation" as const })),
      ...payments.filter((p) => itemGoal.get(p.itemId) === goal.id).map((p) => ({ date: p.date, amount: p.amountMxn, kind: "payment" as const })),
      ...ext.filter((e) => e.status === "received").map((e) => ({ date: e.date, amount: e.amount, kind: "external" as const })),
    ];
    const plannedMonthly = sum(goalPlans.filter((p) => p.active).map(monthlyEquivalent));
    const progress = goalProgress({
      goal,
      entries,
      externalPromised: sum(ext.filter((e) => e.status === "promised").map((e) => e.amount)),
      plannedMonthly,
      today,
    });
    return { goal, progress, entries, allocations: own, plans: goalPlans, external: ext, plannedMonthly };
  });
});
