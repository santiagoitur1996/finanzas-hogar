"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireHousehold } from "@/lib/auth";
import { getAccounts, getRecurring } from "@/lib/db/finance";
import { centsToDecimalString } from "@/lib/finance/money";
import { occurrences } from "@/lib/finance/recurrence";
import { todayIso } from "@/lib/finance/dates";
import { signedAmount } from "@/lib/finance/transactions";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { readCheckbox, readForm } from "@/lib/form-data";
import { createClient } from "@/lib/supabase/server";
import { LAST_ACCOUNT_COOKIE } from "@/lib/constants";
import { msiPurchaseSchema, recurringSchema, transactionSchema, transferSchema } from "@/lib/validation/finance";

const TXN_FIELDS = ["kind", "amount", "accountId", "categoryId", "date", "merchant", "description"] as const;

/** Un movimiento anterior al saldo inicial ya está incluido en él: no debe registrarse. */
async function beforeOpening(accountIds: string[], date: string): Promise<string | null> {
  const accounts = await getAccounts();
  for (const id of accountIds) {
    const a = accounts.find((x) => x.id === id);
    if (a && date < a.openingDate) {
      return `La fecha es anterior al saldo inicial de "${a.name}" (${a.openingDate}); ese movimiento ya está incluido en él.`;
    }
  }
  return null;
}

async function rememberAccount(accountId: string) {
  (await cookies()).set(LAST_ACCOUNT_COOKIE, accountId, { maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, path: "/" });
}

function afterSave(formData: FormData) {
  revalidatePath("/", "layout");
  redirect(formData.get("then") === "otro" ? "/movimientos/nuevo?guardado=1" : "/movimientos?guardado=1");
}

export async function createTransaction(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, TXN_FIELDS);
  const parsed = transactionSchema.safeParse({ ...raw, isRefund: readCheckbox(formData, "isRefund") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;
  const early = await beforeOpening([v.accountId], v.date);
  if (early) return { fieldErrors: { date: [early] }, data: raw };

  if (v.kind === "expense" && readCheckbox(formData, "msi")) return createMsiPurchase(formData, raw, v);

  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("transactions").insert({
    household_id: ctx.household.id,
    account_id: v.accountId,
    member_id: ctx.member.id,
    date: v.date,
    amount: centsToDecimalString(signedAmount(v.kind, v.amount, v.isRefund)),
    type: v.kind,
    category_id: v.categoryId,
    merchant: v.merchant,
    description: v.description,
    recurring_rule_id: (formData.get("recurringRuleId") as string) || null,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  await rememberAccount(v.accountId);
  afterSave(formData);
  return {};
}

/** Compra a MSI: gasto por el total + plan, atómico en la BD. */
async function createMsiPurchase(formData: FormData, raw: Record<string, string>, v: z.infer<typeof transactionSchema>): Promise<FormState> {
  const extra = readForm(formData, ["months", "concept"] as const);
  const data = { ...raw, ...extra, msi: "on" };
  const parsed = msiPurchaseSchema.safeParse(extra);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data };
  if (v.isRefund) return { message: "Un reembolso no puede ser a meses sin intereses.", data };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_msi_purchase", {
    p_card: v.accountId,
    p_amount: centsToDecimalString(v.amount),
    p_date: v.date,
    p_months: parsed.data.months,
    p_concept: parsed.data.concept ?? v.merchant ?? v.description ?? "Compra a meses",
    p_category: v.categoryId,
    p_merchant: v.merchant,
    p_description: v.description,
  });
  if (error) return { message: dbErrorMessage(error), data };
  await rememberAccount(v.accountId);
  afterSave(formData);
  return {};
}

export async function createTransfer(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["amount", "fromAccountId", "toAccountId", "date", "description"] as const);
  const parsed = transferSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;
  const early = await beforeOpening([v.fromAccountId, v.toAccountId], v.date);
  if (early) return { fieldErrors: { date: [early] }, data: raw };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_transfer", {
    p_from: v.fromAccountId,
    p_to: v.toAccountId,
    p_amount: centsToDecimalString(v.amount),
    p_date: v.date,
    p_description: v.description,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  await rememberAccount(v.fromAccountId);
  afterSave(formData);
  return {};
}

export async function updateTransaction(_: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const raw = readForm(formData, TXN_FIELDS);
  const parsed = transactionSchema.safeParse({ ...raw, isRefund: readCheckbox(formData, "isRefund") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;
  const early = await beforeOpening([v.accountId], v.date);
  if (early) return { fieldErrors: { date: [early] }, data: raw };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .update({
      account_id: v.accountId,
      date: v.date,
      amount: centsToDecimalString(signedAmount(v.kind, v.amount, v.isRefund)),
      type: v.kind,
      category_id: v.categoryId,
      merchant: v.merchant,
      description: v.description,
    })
    .eq("id", id)
    .select("id");
  if (error) return { message: dbErrorMessage(error), data: raw };
  if (!data?.length) return { message: "No se pudo actualizar el movimiento.", data: raw };
  revalidatePath("/", "layout");
  redirect("/movimientos?guardado=1");
}

export async function deleteTransaction(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("transactions").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
  redirect("/movimientos");
}

// ---------------------------------------------------------------------------
// Recurrentes
// ---------------------------------------------------------------------------
const RULE_FIELDS = ["type", "description", "amount", "accountId", "categoryId", "frequency", "startDate", "endDate", "dayOfMonth", "secondDay", "certainty"] as const;

export async function createRecurring(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, RULE_FIELDS);
  const parsed = recurringSchema.safeParse({
    ...raw,
    dayOfMonth: raw.dayOfMonth || null,
    secondDay: raw.secondDay || null,
  });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("recurring_rules").insert({
    household_id: ctx.household.id,
    account_id: v.accountId,
    member_id: ctx.member.id,
    type: v.type,
    amount: centsToDecimalString(v.amount),
    category_id: v.categoryId,
    description: v.description,
    frequency: v.frequency,
    start_date: v.startDate,
    end_date: v.endDate,
    day_of_month: v.frequency === "weekly" || v.frequency === "biweekly" ? null : v.dayOfMonth,
    second_day: v.frequency === "semimonthly" ? v.secondDay : null,
    certainty: v.certainty,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  revalidatePath("/movimientos/recurrentes");
  redirect("/movimientos/recurrentes");
}

export async function setRecurringActive(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("recurring_rules")
    .update({ active: formData.get("active") === "1" })
    .eq("id", String(formData.get("id")));
  revalidatePath("/movimientos/recurrentes");
}

/** Registra una ocurrencia de la regla como movimiento real (confirmación explícita del usuario). */
export async function postOccurrence(formData: FormData): Promise<void> {
  const ruleId = String(formData.get("ruleId"));
  const date = String(formData.get("date"));
  const rule = (await getRecurring()).find((r) => r.id === ruleId);
  // Solo ocurrencias ya ocurridas: registrar una nómina futura inflaría la liquidez de hoy.
  if (!rule || date > todayIso() || occurrences(rule, date, date).length !== 1) return;
  if (await beforeOpening([rule.accountId], date)) return;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  await supabase.from("transactions").insert({
    household_id: ctx.household.id,
    account_id: rule.accountId,
    member_id: ctx.member.id,
    date,
    amount: centsToDecimalString(signedAmount(rule.type, rule.amount)),
    type: rule.type,
    category_id: rule.categoryId,
    description: rule.description,
    recurring_rule_id: rule.id,
  });
  revalidatePath("/", "layout");
}

/** Punto de entrada único del formulario de captura: decide crear, transferir o actualizar. */
export async function saveCapture(state: FormState, formData: FormData): Promise<FormState> {
  if (formData.get("id")) return updateTransaction(state, formData);
  if (formData.get("kind") === "transfer") return createTransfer(state, formData);
  return createTransaction(state, formData);
}
