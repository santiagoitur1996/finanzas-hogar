"use server";

import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { authErrorMessage, dbErrorMessage, type FormState } from "@/lib/form";
import { displayNameSchema, householdSchema, loginSchema, safeNext, signupSchema } from "@/lib/validation/auth";

function fields(formData: FormData, ...names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((n) => [n, String(formData.get(n) ?? "")]));
}

export async function signIn(_: FormState, formData: FormData): Promise<FormState> {
  const raw = fields(formData, "email", "password");
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: { email: raw.email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { message: authErrorMessage(error), data: { email: raw.email } };
  redirect(safeNext(formData.get("next")));
}

export async function signUp(_: FormState, formData: FormData): Promise<FormState> {
  const raw = fields(formData, "email", "password");
  const parsed = signupSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: { email: raw.email } };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: `${env.siteUrl}/auth/confirmar?next=${encodeURIComponent(safeNext(formData.get("next"), "/bienvenida"))}` },
  });
  if (error) return { message: authErrorMessage(error), data: { email: raw.email } };
  if (!data.session) {
    return { ok: true, message: "Te enviamos un correo para confirmar tu cuenta. Ábrelo y después inicia sesión." };
  }
  redirect(safeNext(formData.get("next"), "/bienvenida"));
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createHousehold(_: FormState, formData: FormData): Promise<FormState> {
  const raw = fields(formData, "householdName", "displayName");
  const parsed = householdSchema.safeParse(raw);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, data: raw };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_household", {
    p_name: parsed.data.householdName,
    p_display_name: parsed.data.displayName,
  });
  if (error) return { message: dbErrorMessage(error), data: raw };
  redirect("/primeros-pasos");
}

export async function acceptInvite(_: FormState, formData: FormData): Promise<FormState> {
  const raw = fields(formData, "displayName", "token");
  const name = displayNameSchema.safeParse(raw.displayName);
  if (!name.success) return { fieldErrors: { displayName: name.error.issues.map((i) => i.message) }, data: raw };

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_household_invite", { p_token: raw.token, p_display_name: name.data });
  if (error) return { message: dbErrorMessage(error), data: raw };
  redirect("/primeros-pasos");
}
