"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireHousehold } from "@/lib/auth";
import { getAccounts, getAllTransactions, getCategories } from "@/lib/db/finance";
import { getAllocations, getGoals, getTripItems } from "@/lib/db/goals";
import { accountBalance } from "@/lib/finance/accounts";
import { todayIso } from "@/lib/finance/dates";
import { centsToDecimalString, formatMoney, parseCents, sum } from "@/lib/finance/money";
import type { TripCategory } from "@/lib/finance/trip";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { readCheckbox, readForm } from "@/lib/form-data";
import { createClient } from "@/lib/supabase/server";
import {
  allocationSchema,
  contributionPlanSchema,
  externalContributionSchema,
  fxRateSchema,
  goalSchema,
  tripItemSchema,
  tripPaymentSchema,
} from "@/lib/validation/finance";

const errors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[] | undefined>;

function ok(message: string): FormState {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------
const GOAL_FIELDS = ["name", "type", "targetAmount", "startDate", "deadline", "priority"] as const;

export async function createGoal(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, GOAL_FIELDS);
  const parsed = goalSchema.safeParse({ ...raw, isShared: formData.get("visibility") !== "private" });
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("goals")
    .insert({
      household_id: ctx.household.id,
      created_by: ctx.member.id,
      is_shared: v.isShared,
      name: v.name,
      type: v.type,
      target_amount: centsToDecimalString(v.targetAmount),
      start_date: v.startDate,
      deadline: v.deadline,
      priority: v.priority,
    })
    .select("id")
    .single();
  if (error) return { message: dbErrorMessage(error), data: raw };
  revalidatePath("/", "layout");
  redirect(v.type === "honeymoon" ? "/luna-de-miel" : `/metas/${data.id}`);
}

export async function updateGoal(_: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const raw = readForm(formData, GOAL_FIELDS);
  const parsed = goalSchema.safeParse({ ...raw, isShared: formData.get("visibility") !== "private" });
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("goals")
    .update({ name: v.name, type: v.type, target_amount: centsToDecimalString(v.targetAmount), start_date: v.startDate, deadline: v.deadline, priority: v.priority, is_shared: v.isShared })
    .eq("id", id)
    .select("id");
  if (error) return { message: dbErrorMessage(error), data: raw };
  if (!data?.length) return { message: "No se pudo actualizar la meta.", data: raw };
  return ok("Meta actualizada.");
}

export async function setGoalArchived(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("goals")
    .update({ archived_at: formData.get("archive") === "1" ? new Date().toISOString() : null })
    .eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Apartados: asignan saldo de una cuenta a una meta (no mueven dinero)
// ---------------------------------------------------------------------------
export async function saveAllocation(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["goalId", "accountId", "direction", "amount", "date", "note"] as const);
  const parsed = allocationSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const [accounts, txns, allocations] = await Promise.all([getAccounts(), getAllTransactions(), getAllocations()]);
  const account = accounts.find((a) => a.id === v.accountId);
  if (!account) return { message: "Cuenta no encontrada.", data: raw };
  if (v.date < account.openingDate) return { fieldErrors: { date: ["La fecha es anterior al saldo inicial de la cuenta."] }, data: raw };
  if (v.date > todayIso()) return { fieldErrors: { date: ["Aparta con fecha de hoy o anterior."] }, data: raw };

  if (v.direction === "in") {
    // No se puede apartar dinero que no hay: saldo de la cuenta − lo ya apartado en ella (todas las metas).
    const reserved = sum(allocations.filter((a) => a.accountId === v.accountId).map((a) => a.amount));
    const free = accountBalance(account, txns) - reserved;
    if (v.amount > free) {
      return { fieldErrors: { amount: [`En ${account.name} solo hay ${formatMoney(Math.max(0, free))} sin apartar.`] }, data: raw };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.from("goal_allocations").insert({
    household_id: ctx.household.id,
    goal_id: v.goalId,
    member_id: ctx.member.id,
    account_id: v.accountId,
    amount: centsToDecimalString(v.direction === "in" ? v.amount : -v.amount),
    date: v.date,
    note: v.note,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok(v.direction === "in" ? "Apartado registrado. El dinero sigue en tu cuenta, pero ya no cuenta como disponible." : "Apartado liberado.");
}

export async function deleteAllocation(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("goal_allocations").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Plan de aportación y aportaciones de terceros
// ---------------------------------------------------------------------------
export async function createContributionPlan(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["goalId", "accountId", "amount", "frequency", "startDate", "dayOfMonth", "secondDay"] as const);
  const parsed = contributionPlanSchema.safeParse({ ...raw, dayOfMonth: raw.dayOfMonth || null, secondDay: raw.secondDay || null });
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("goal_contribution_plans").insert({
    household_id: ctx.household.id,
    goal_id: v.goalId,
    member_id: ctx.member.id,
    account_id: v.accountId,
    amount: centsToDecimalString(v.amount),
    frequency: v.frequency,
    start_date: v.startDate,
    day_of_month: v.frequency === "weekly" || v.frequency === "biweekly" ? null : v.dayOfMonth,
    second_day: v.frequency === "semimonthly" ? v.secondDay : null,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok("Plan de aportación guardado. Safe to Spend ya reserva estas aportaciones.");
}

export async function setPlanActive(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("goal_contribution_plans").update({ active: formData.get("active") === "1" }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function createExternalContribution(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["goalId", "contributorName", "amount", "date", "status", "note"] as const);
  const parsed = externalContributionSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("goal_external_contributions").insert({
    household_id: ctx.household.id,
    goal_id: v.goalId,
    contributor_name: v.contributorName,
    amount: centsToDecimalString(v.amount),
    date: v.date,
    status: v.status,
    note: v.note,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok("Aportación registrada.");
}

export async function setExternalReceived(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("goal_external_contributions").update({ status: "received", date: todayIso() }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function deleteExternal(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("goal_external_contributions").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Luna de miel: partidas, pagos y tipos de cambio de referencia
// ---------------------------------------------------------------------------
const ITEM_FIELDS = ["goalId", "destination", "category", "supplier", "currency", "amount", "fxRate", "status", "paymentDueDate", "cancellationPolicy", "notes"] as const;

export async function saveTripItem(_: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const raw = readForm(formData, ITEM_FIELDS);
  const parsed = tripItemSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const ctx = await requireHousehold();
  const row = {
    household_id: ctx.household.id,
    goal_id: v.goalId,
    destination: v.destination,
    category: v.category,
    supplier: v.supplier,
    currency: v.currency,
    amount: centsToDecimalString(v.amount),
    fx_rate: v.fxRate,
    status: v.status,
    payment_due_date: v.paymentDueDate,
    cancellation_policy: v.cancellationPolicy,
    notes: v.notes,
  };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("trip_items").update(row).eq("id", id) : await supabase.from("trip_items").insert(row);
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok(id ? "Partida actualizada." : "Partida agregada.");
}

export async function deleteTripItem(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("trip_items").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

const SUBCATEGORY: Partial<Record<TripCategory, string>> = {
  flight: "Vuelos",
  hotel: "Hoteles",
  safari: "Safaris y actividades",
  activity: "Safaris y actividades",
  insurance: "Seguros y visas",
  visa: "Seguros y visas",
};

/** Paga una partida: gasto real en la cuenta + pago ligado + (opcional) liberación del apartado. Atómico en la BD. */
export async function payTripItem(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["itemId", "accountId", "amount", "amountMxn", "date", "fromGoal"] as const);
  const parsed = tripPaymentSchema.safeParse({ ...raw, fromGoal: readCheckbox(formData, "fromGoal") });
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;

  const [items, goals, accounts, categories] = await Promise.all([getTripItems(), getGoals(), getAccounts(), getCategories()]);
  const item = items.find((i) => i.id === v.itemId);
  const account = accounts.find((a) => a.id === v.accountId);
  if (!item || !account) return { message: "Partida o cuenta no encontrada.", data: raw };
  if (v.date < account.openingDate) return { fieldErrors: { date: [`La fecha es anterior al saldo inicial de "${account.name}".`] }, data: raw };
  if (v.date > todayIso()) return { fieldErrors: { date: ["Registra el pago cuando ya lo hayas hecho."] }, data: raw };
  if (v.fromGoal && account.type === "credit_card") {
    return { fieldErrors: { accountId: ["Si pagas con tarjeta, libera el apartado al pagar la tarjeta (desmarca «con cargo al apartado»)."] }, data: raw };
  }

  let amountMxn = v.amount;
  if (item.currency !== "MXN") {
    try {
      amountMxn = parseCents(v.amountMxn);
      if (amountMxn <= 0) throw new Error();
    } catch {
      return { fieldErrors: { amountMxn: ["Indica cuánto se cargó en pesos."] }, data: raw };
    }
  }

  const goal = goals.find((g) => g.id === item.goalId);
  const root = categories.find((c) => !c.parentId && c.kind === "expense" && c.name === (goal?.type === "honeymoon" ? "Luna de miel" : "Viajes"));
  const sub = root && SUBCATEGORY[item.category] ? categories.find((c) => c.parentId === root.id && c.name === SUBCATEGORY[item.category]) : undefined;

  const supabase = await createClient();
  const { error } = await supabase.rpc("pay_trip_item", {
    p_item: item.id,
    p_account: v.accountId,
    p_amount: centsToDecimalString(v.amount),
    p_amount_mxn: centsToDecimalString(amountMxn),
    p_date: v.date,
    p_from_goal: v.fromGoal,
    p_category: sub?.id ?? root?.id ?? null,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok(v.fromGoal ? "Pago registrado. Salió del apartado: el avance de la meta no cambia." : "Pago registrado como gasto y abonado a la meta.");
}

export async function saveFxRate(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["currency", "rate", "date", "source"] as const);
  const parsed = fxRateSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase
    .from("fx_rates")
    .upsert({ household_id: ctx.household.id, currency: v.currency, rate: v.rate, date: v.date, source: v.source }, { onConflict: "household_id,currency,date" });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok(`Tipo de cambio de referencia ${v.currency} actualizado.`);
}
