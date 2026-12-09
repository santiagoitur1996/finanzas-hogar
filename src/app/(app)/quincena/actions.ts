"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireHousehold } from "@/lib/auth";
import { addMonths } from "@/lib/finance/dates";
import { centsToDecimalString } from "@/lib/finance/money";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { readForm } from "@/lib/form-data";
import { createClient } from "@/lib/supabase/server";
import { confirmExpectedSchema, expectedIncomeEditSchema, expectedIncomeSchema, payPlanSchema } from "@/lib/validation/finance";

const errors = (e: z.ZodError) => z.flattenError(e).fieldErrors as Record<string, string[] | undefined>;

function ok(message: string): FormState {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

// ---------------------------------------------------------------------------
// Plan de quincena (uno por miembro)
// ---------------------------------------------------------------------------
export async function savePayPlan(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["payDay1", "payDay2", "discretionaryLimit"] as const);
  const parsed = payPlanSchema.safeParse({ ...raw, categoryIds: formData.getAll("categoryIds").map(String) });
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("pay_plans").upsert(
    {
      household_id: ctx.household.id,
      member_id: ctx.member.id,
      pay_day_1: v.payDay1,
      pay_day_2: v.payDay2,
      discretionary_limit: centsToDecimalString(v.discretionaryLimit),
      discretionary_category_ids: v.categoryIds,
    },
    { onConflict: "member_id" },
  );
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok("Plan de quincena guardado.");
}

// ---------------------------------------------------------------------------
// Ingresos esperados (comisiones, bonos)
// ---------------------------------------------------------------------------
export async function createExpectedIncome(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["description", "amount", "expectedDate", "accountId", "categoryId", "goalId", "months"] as const);
  const parsed = expectedIncomeSchema.safeParse({ ...raw, months: raw.months || "1" });
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const rows = Array.from({ length: v.months }, (_, i) => ({
    household_id: ctx.household.id,
    member_id: ctx.member.id,
    account_id: v.accountId,
    category_id: v.categoryId,
    goal_id: v.goalId,
    description: v.description,
    amount: centsToDecimalString(v.amount),
    expected_date: addMonths(v.expectedDate, i),
  }));
  const { error } = await supabase.from("expected_incomes").insert(rows);
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok(v.months > 1 ? `${v.months} ingresos esperados guardados (uno por mes).` : "Ingreso esperado guardado.");
}

export async function updateExpectedIncome(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["id", "description", "amount", "expectedDate", "goalId"] as const);
  const parsed = expectedIncomeEditSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("expected_incomes")
    .update({ description: v.description, amount: centsToDecimalString(v.amount), expected_date: v.expectedDate, goal_id: v.goalId })
    .eq("id", v.id)
    .is("transaction_id", null);
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok("Cambios guardados.");
}

/** "Ya entró": crea el ingreso real con el monto y la fecha reales (función SQL atómica). */
export async function confirmExpectedIncome(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["id", "amount", "date", "accountId"] as const);
  const parsed = confirmExpectedSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: errors(parsed.error), data: raw };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_expected_income", {
    p_id: v.id,
    p_amount: centsToDecimalString(v.amount),
    p_date: v.date,
    p_account: v.accountId,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  return ok("Registrado como recibido. Ya cuenta en tu saldo y, si tenía meta, quedó apartado para ella.");
}

export async function undoExpectedIncome(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("undo_expected_income", { p_id: String(formData.get("id")) });
  revalidatePath("/", "layout");
}

/** "No llegó" / reactivar. */
export async function setExpectedCancelled(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("expected_incomes")
    .update({ cancelled: formData.get("cancelled") === "1" })
    .eq("id", String(formData.get("id")))
    .is("transaction_id", null);
  revalidatePath("/", "layout");
}

export async function deleteExpectedIncome(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("expected_incomes").delete().eq("id", String(formData.get("id"))).is("transaction_id", null);
  revalidatePath("/", "layout");
}
