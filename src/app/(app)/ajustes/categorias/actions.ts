"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireHousehold } from "@/lib/auth";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { readForm } from "@/lib/form-data";
import { createClient } from "@/lib/supabase/server";
import { categorySchema } from "@/lib/validation/finance";

export async function createCategory(_: FormState, formData: FormData): Promise<FormState> {
  const raw = readForm(formData, ["name", "kind", "parentId", "nature"] as const);
  const parsed = categorySchema.safeParse({ ...raw, nature: raw.kind === "income" ? null : raw.nature || "discretionary" });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };
  const v = parsed.data;

  const ctx = await requireHousehold();
  const supabase = await createClient();
  let nature = v.nature;
  if (v.parentId) {
    const { data: parent } = await supabase.from("categories").select("kind, nature").eq("id", v.parentId).single();
    if (!parent || parent.kind !== v.kind) return { message: "La categoría padre no corresponde al tipo.", data: raw };
    nature = nature ?? parent.nature;
  }
  const { error } = await supabase
    .from("categories")
    .insert({ household_id: ctx.household.id, name: v.name, kind: v.kind, parent_id: v.parentId, nature });
  if (error) return { message: error.code === "23505" ? "Ya existe una categoría con ese nombre." : dbErrorMessage(error), data: raw };
  revalidatePath("/", "layout");
  return { ok: true, message: `Categoría "${v.name}" creada.` };
}

export async function setCategoryArchived(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase
    .from("categories")
    .update({ archived_at: formData.get("archive") === "1" ? new Date().toISOString() : null })
    .eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export async function setCategoryNature(formData: FormData): Promise<void> {
  const nature = String(formData.get("nature"));
  if (!["essential", "discretionary", "extraordinary"].includes(nature)) return;
  const supabase = await createClient();
  await supabase.from("categories").update({ nature }).eq("id", String(formData.get("id"))).eq("kind", "expense");
  revalidatePath("/", "layout");
}
