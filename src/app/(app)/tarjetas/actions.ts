"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireHousehold } from "@/lib/auth";
import { getCardDetails, getPlans } from "@/lib/db/cards";
import { getAccounts } from "@/lib/db/finance";
import { todayIso } from "@/lib/finance/dates";
import { centsToDecimalString } from "@/lib/finance/money";
import { firstClosingFromPaid } from "@/lib/finance/msi";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { readForm } from "@/lib/form-data";
import { createClient } from "@/lib/supabase/server";
import { cardDetailsSchema, existingMsiSchema, payoffSchema, statementSchema } from "@/lib/validation/finance";

const money = (c: number | null) => (c == null ? null : centsToDecimalString(c));

function done(message: string): FormState {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

const CARD_FIELDS = ["accountId", "last4", "creditLimit", "statementDay", "paymentDueDays", "annualFee", "annualFeeMonth", "interestRate", "benefits"] as const;

export async function saveCardDetails(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, CARD_FIELDS);
  const parsed = cardDetailsSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("credit_card_details")
    .upsert({
      account_id: v.accountId,
      household_id: ctx.household.id,
      last4: v.last4,
      credit_limit: centsToDecimalString(v.creditLimit),
      statement_day: v.statementDay,
      payment_due_days: v.paymentDueDays,
      annual_fee: money(v.annualFee),
      annual_fee_month: v.annualFee ? v.annualFeeMonth : null,
      interest_rate_bp: v.interestRate,
      benefits: v.benefits,
    })
    .select("account_id");
  if (error?.code === "42501") return { message: "Solo el dueño de la tarjeta puede configurarla.", data: raw };
  if (error) return { message: dbErrorMessage(error), data: raw };
  if (!data?.length) return { message: "Solo el dueño de la tarjeta puede configurarla.", data: raw };
  return done("Datos de la tarjeta guardados.");
}

const STATEMENT_FIELDS = ["accountId", "closingDate", "dueDate", "statementBalance", "noInterestPayment", "minimumPayment"] as const;

/** Captura del estado de cuenta: prevalece sobre la estimación del motor para ese corte. */
export async function saveStatement(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, STATEMENT_FIELDS);
  const parsed = statementSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("card_statements").upsert(
    {
      household_id: ctx.household.id,
      account_id: v.accountId,
      closing_date: v.closingDate,
      due_date: v.dueDate,
      statement_balance: centsToDecimalString(v.statementBalance),
      no_interest_payment: centsToDecimalString(v.noInterestPayment),
      minimum_payment: money(v.minimumPayment),
    },
    { onConflict: "account_id,closing_date" },
  );
  if (error) return { message: dbErrorMessage(error), data: raw };
  return done("Estado de cuenta guardado. Sus cifras sustituyen la estimación de ese corte.");
}

export async function deleteStatement(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("card_statements").delete().eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

const MSI_FIELDS = ["cardId", "concept", "merchant", "originalAmount", "months", "paidCount", "purchaseDate"] as const;

/**
 * MSI que ya existía antes del saldo inicial de la tarjeta: no se registra gasto (ya está en la deuda inicial);
 * solo el calendario, deducido de cuántas mensualidades ya se pagaron.
 */
export async function createExistingMsi(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, MSI_FIELDS);
  const parsed = existingMsiSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const [accounts, details] = await Promise.all([getAccounts(), getCardDetails()]);
  const card = accounts.find((a) => a.id === v.cardId);
  const d = details.find((x) => x.accountId === v.cardId);
  if (!card || !d) return { message: "Primero configura el día de corte de la tarjeta.", data: raw };

  const today = todayIso();
  const firstClosing = firstClosingFromPaid(v.paidCount, d, today);
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("installment_plans").insert({
    household_id: ctx.household.id,
    card_account_id: v.cardId,
    merchant: v.merchant,
    concept: v.concept,
    original_amount: centsToDecimalString(v.originalAmount),
    purchase_date: v.purchaseDate ?? firstClosing,
    months: v.months,
    first_closing_date: firstClosing,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return done("MSI registrado. Su saldo pendiente ya forma parte de la deuda inicial de la tarjeta.");
}

/** Liquidación anticipada: las mensualidades no facturadas se cobran en el siguiente corte. */
export async function payoffPlan(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["planId", "date"] as const);
  const parsed = payoffSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const plan = (await getPlans()).find((p) => p.id === parsed.data.planId);
  if (!plan) return { message: "Plan no encontrado." };
  if (parsed.data.date < plan.purchaseDate) return { fieldErrors: { date: ["La fecha es anterior a la compra."] }, data: raw };

  const supabase = await createClient();
  const { error } = await supabase.from("installment_plans").update({ closed_at: parsed.data.date }).eq("id", plan.id);
  if (error) return { message: dbErrorMessage(error), data: raw };
  return done("Liquidación registrada: lo pendiente se cobrará completo en el siguiente corte. Recuerda registrar el pago a la tarjeta.");
}

export async function reopenPlan(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("installment_plans").update({ closed_at: null }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

/** Solo MSI previos (sin gasto ligado). Los registrados como compra se eliminan borrando el gasto. */
export async function deleteExistingPlan(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("installment_plans").delete().eq("id", String(formData.get("id"))).is("purchase_transaction_id", null);
  revalidatePath("/", "layout");
}
