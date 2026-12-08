import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const URL = process.env.SUPABASE_TEST_URL ?? "http://127.0.0.1:54321";
// Claves de demostración públicas del stack local de Supabase (no son secretos).
export const ANON =
  process.env.SUPABASE_TEST_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const SERVICE =
  process.env.SUPABASE_TEST_SERVICE_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

export const supabaseAvailable = await fetch(`${URL}/auth/v1/health`, { headers: { apikey: ANON } })
  .then((r) => r.ok)
  .catch(() => false);

export const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

/** Crea usuarios de prueba y los limpia al final. */
export function testUsers() {
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const ids: string[] = [];
  return {
    async signUp(label: string): Promise<{ client: SupabaseClient; email: string }> {
      const email = `${label}.${run}@test.local`;
      const password = "contrasena-segura-123";
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw error;
      ids.push(data.user.id);
      const client = createClient(URL, ANON, { auth: { persistSession: false } });
      const { error: signInError } = await client.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
      return { client, email };
    },
    async cleanup(householdIds: string[] = []) {
      for (const id of householdIds) await admin.from("households").delete().eq("id", id);
      for (const id of ids) await admin.auth.admin.deleteUser(id);
    },
  };
}

/** Hogar con dos miembros (A dueño, B miembro). */
export async function coupleHousehold(users: ReturnType<typeof testUsers>) {
  const { client: a } = await users.signUp("ana");
  const { client: b, email: bEmail } = await users.signUp("beto");
  const { data: householdId, error } = await a.rpc("create_household", { p_name: "Casa", p_display_name: "Ana" });
  if (error) throw error;
  const { data: token } = await a.rpc("create_household_invite", { p_email: bEmail });
  const accepted = await b.rpc("accept_household_invite", { p_token: token, p_display_name: "Beto" });
  if (accepted.error) throw accepted.error;
  const { data: members } = await a.from("household_members").select("id, display_name");
  const memberA = members!.find((m) => m.display_name === "Ana")!.id as string;
  const memberB = members!.find((m) => m.display_name === "Beto")!.id as string;
  return { a, b, householdId: householdId as string, memberA, memberB };
}
