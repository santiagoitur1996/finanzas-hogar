import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Member = { id: string; displayName: string; role: "owner" | "member"; userId: string };
export type HouseholdContext = {
  userId: string;
  email: string;
  member: Member;
  household: { id: string; name: string; baseCurrency: string; settings: Record<string, unknown> };
  members: Member[];
};

/** Usuario autenticado (verificado contra Supabase) o redirección a /login. */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return { supabase, user: data.user };
});

/**
 * Contexto del hogar del usuario. Si aún no pertenece a uno, lo manda a /bienvenida.
 * Se deduplica por request con React.cache.
 */
export const requireHousehold = cache(async (): Promise<HouseholdContext> => {
  const { supabase, user } = await requireUser();
  const { data: members, error } = await supabase
    .from("household_members")
    .select("id, display_name, role, user_id, household:households(id, name, base_currency, settings)")
    .order("created_at");
  if (error) throw error;
  const mine = members?.find((m) => m.user_id === user.id);
  if (!mine || !mine.household) redirect("/bienvenida");

  const household = Array.isArray(mine.household) ? mine.household[0] : mine.household;
  const toMember = (m: NonNullable<typeof members>[number]): Member => ({
    id: m.id,
    displayName: m.display_name,
    role: m.role as Member["role"],
    userId: m.user_id,
  });
  return {
    userId: user.id,
    email: user.email ?? "",
    member: toMember(mine),
    household: {
      id: household.id,
      name: household.name,
      baseCurrency: household.base_currency,
      settings: household.settings as Record<string, unknown>,
    },
    members: (members ?? []).map(toMember),
  };
});
