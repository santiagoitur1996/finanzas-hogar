"use server";

import { revalidatePath } from "next/cache";
import { requireHousehold } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage, type FormState } from "@/lib/form";
import { env } from "@/lib/env";
import { displayNameSchema, emailSchema } from "@/lib/validation/auth";

export async function createInvite(_: FormState, formData: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? ""));
  if (!email.success) return { fieldErrors: { email: email.error.issues.map((i) => i.message) } };

  const ctx = await requireHousehold();
  if (email.data === ctx.email.toLowerCase()) return { fieldErrors: { email: ["Ese es tu propio correo."] } };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_household_invite", { p_email: email.data });
  if (error) return { message: dbErrorMessage(error) };
  revalidatePath("/ajustes");
  return {
    ok: true,
    message: "Invitación creada. Comparte este enlace con tu pareja; vence en 7 días y solo funciona con su correo.",
    data: { link: `${env.siteUrl}/invitacion/${data as string}`, email: email.data },
  };
}

export async function revokeInvite(formData: FormData): Promise<void> {
  const supabase = await createClient();
  await supabase.from("household_invites").delete().eq("id", String(formData.get("id")));
  revalidatePath("/ajustes");
}

export async function updateDisplayName(_: FormState, formData: FormData): Promise<FormState> {
  const name = displayNameSchema.safeParse(String(formData.get("displayName") ?? ""));
  if (!name.success) return { fieldErrors: { displayName: name.error.issues.map((i) => i.message) } };
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.from("household_members").update({ display_name: name.data }).eq("id", ctx.member.id);
  if (error) return { message: dbErrorMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Nombre actualizado." };
}
