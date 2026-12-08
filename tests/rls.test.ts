/**
 * Pruebas de integración de RLS contra Supabase local (`npx supabase start`).
 * Se omiten automáticamente si no hay instancia local.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.SUPABASE_TEST_URL ?? "http://127.0.0.1:54321";
// Claves de demostración públicas del stack local de Supabase (no son secretos).
const ANON = process.env.SUPABASE_TEST_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const SERVICE = process.env.SUPABASE_TEST_SERVICE_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

const available = await fetch(`${URL}/auth/v1/health`, { headers: { apikey: ANON } })
  .then((r) => r.ok)
  .catch(() => false);

const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const run = `${Date.now()}`;
const createdUserIds: string[] = [];

async function signUp(label: string): Promise<{ client: SupabaseClient; email: string }> {
  const email = `${label}.${run}@test.local`;
  const password = "contrasena-segura-123";
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  createdUserIds.push(data.user.id);
  const client = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { client, email };
}

describe.skipIf(!available)("RLS de hogares", () => {
  let a: SupabaseClient;
  let b: SupabaseClient;
  let c: SupabaseClient;
  let bEmail: string;
  let householdId: string;

  beforeAll(async () => {
    ({ client: a } = await signUp("ana"));
    ({ client: b, email: bEmail } = await signUp("beto"));
    ({ client: c } = await signUp("intruso"));
  });

  afterAll(async () => {
    for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
    if (householdId) await admin.from("households").delete().eq("id", householdId);
  });

  it("A crea su hogar y queda como dueña", async () => {
    const { data, error } = await a.rpc("create_household", { p_name: "Casa", p_display_name: "Ana" });
    expect(error).toBeNull();
    householdId = data as string;
    const { data: members } = await a.from("household_members").select("role, display_name");
    expect(members).toEqual([{ role: "owner", display_name: "Ana" }]);
  });

  it("A no puede crear un segundo hogar", async () => {
    const { error } = await a.rpc("create_household", { p_name: "Otra", p_display_name: "Ana" });
    expect(error?.message).toMatch(/Ya perteneces/);
  });

  it("no se puede insertar directamente en tablas (solo vía funciones)", async () => {
    const { error } = await c.from("households").insert({ name: "Hack" });
    expect(error).not.toBeNull();
  });

  it("la invitación solo la acepta el correo invitado", async () => {
    const { data: token, error } = await a.rpc("create_household_invite", { p_email: bEmail.toUpperCase() });
    expect(error).toBeNull();
    expect(typeof token).toBe("string");

    const intruder = await c.rpc("accept_household_invite", { p_token: token, p_display_name: "X" });
    expect(intruder.error?.message).toMatch(/otro correo/);

    const ok = await b.rpc("accept_household_invite", { p_token: token, p_display_name: "Beto" });
    expect(ok.error).toBeNull();
    expect(ok.data).toBe(householdId);

    const reuse = await b.rpc("accept_household_invite", { p_token: token, p_display_name: "Beto" });
    expect(reuse.error).not.toBeNull();
  });

  it("ambos miembros ven el hogar; un tercero no ve nada", async () => {
    const { data: fromB } = await b.from("household_members").select("display_name").order("display_name");
    expect(fromB?.map((m) => m.display_name)).toEqual(["Ana", "Beto"]);

    const { data: hc } = await c.from("households").select("*");
    const { data: mc } = await c.from("household_members").select("*");
    const { data: ic } = await c.from("household_invites").select("*");
    expect(hc).toEqual([]);
    expect(mc).toEqual([]);
    expect(ic).toEqual([]);
  });

  it("un miembro no puede ascenderse a dueño", async () => {
    const { error } = await b.from("household_members").update({ role: "owner" }).eq("display_name", "Beto");
    expect(error).not.toBeNull();
    const { data } = await b.from("household_members").select("role").eq("display_name", "Beto").single();
    expect(data?.role).toBe("member");
  });

  it("el hogar no admite un tercer miembro", async () => {
    const { error } = await a.rpc("create_household_invite", { p_email: "otro@test.local" });
    expect(error?.message).toMatch(/dos miembros/);
  });

  it("solo la dueña ve las invitaciones", async () => {
    const { data: asOwner } = await a.from("household_invites").select("id");
    const { data: asMember } = await b.from("household_invites").select("id");
    expect(asOwner?.length).toBe(1);
    expect(asMember).toEqual([]);
  });
});
