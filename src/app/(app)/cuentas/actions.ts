"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireHousehold } from "@/lib/auth";
import { getAccounts, getAllTransactions } from "@/lib/db/finance";
import { accountBalance, isLiability, reconciliationAdjustment } from "@/lib/finance/accounts";
import { centsToDecimalString } from "@/lib/finance/money";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { readCheckbox, readForm } from "@/lib/form-data";
import { createClient } from "@/lib/supabase/server";
import { accountSchema, accountUpdateSchema, reconcileSchema } from "@/lib/validation/finance";

const ACCOUNT_FIELDS = ["name", "institution", "type", "visibility", "openingBalance", "openingDate", "annualYield"] as const;

export async function createAccount(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ACCOUNT_FIELDS);
  const parsed = accountSchema.safeParse({ ...raw, isLiquid: readCheckbox(formData, "isLiquid") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .insert({
      household_id: ctx.household.id,
      owner_member_id: ctx.member.id,
      name: v.name,
      institution: v.institution,
      type: v.type,
      visibility: v.visibility,
      is_liquid: isLiability(v.type) ? false : v.isLiquid,
      opening_balance: centsToDecimalString(v.openingBalance),
      opening_date: v.openingDate,
      annual_yield_bp: v.annualYield,
    })
    .select("id")
    .single();
  if (error) return { message: dbErrorMessage(error), data: raw };
  revalidatePath("/", "layout");
  redirect(formData.get("then") === "otra" ? "/cuentas/nueva?creada=1" : v.type === "credit_card" ? `/tarjetas/${data.id}` : `/cuentas/${data.id}`);
}

export async function updateAccount(_: FormState, formData: FormData): Promise<FormState> {
  const id = String(formData.get("id") ?? "");
  const raw = readForm(formData, ["name", "institution", "visibility", "annualYield"] as const);
  const parsed = accountUpdateSchema.safeParse({ ...raw, isLiquid: readCheckbox(formData, "isLiquid") });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .update({ name: v.name, institution: v.institution, visibility: v.visibility, is_liquid: v.isLiquid, annual_yield_bp: v.annualYield })
    .eq("id", id)
    .select("id");
  if (error) return { message: dbErrorMessage(error), data: raw };
  if (!data?.length) return { message: "Solo el dueño puede editar esta cuenta.", data: raw };
  revalidatePath("/", "layout");
  return { ok: true, message: "Cuenta actualizada." };
}

export async function setAccountArchived(formData: FormData): Promise<void> {
  const supabase = await createClient();
  const archive = formData.get("archive") === "1";
  await supabase
    .from("accounts")
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

/** Concilia con el saldo del banco: registra un ajuste visible por la diferencia. */
export async function reconcileAccount(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["accountId", "bankBalance", "date"] as const);
  const parsed = reconcileSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const { accountId, bankBalance, date } = parsed.data;

  const ctx = await requireHousehold();
  const [accounts, txns] = await Promise.all([getAccounts(), getAllTransactions()]);
  const account = accounts.find((a) => a.id === accountId);
  if (!account) return { message: "Cuenta no encontrada." };
  if (date < account.openingDate) return { fieldErrors: { date: ["La fecha es anterior a la apertura de la cuenta."] }, data: raw };

  const current = accountBalance(account, txns, date);
  const amount = reconciliationAdjustment(account.type, current, bankBalance);
  if (amount === 0) return { ok: true, message: "La cuenta ya cuadra con el banco. No se registró ajuste." };

  const supabase = await createClient();
  const { error } = await supabase.from("transactions").insert({
    household_id: ctx.household.id,
    account_id: accountId,
    member_id: ctx.member.id,
    date,
    amount: centsToDecimalString(amount),
    type: "adjustment",
    description: "Ajuste de conciliación con el banco",
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saldo conciliado. Se registró un ajuste por la diferencia." };
}
