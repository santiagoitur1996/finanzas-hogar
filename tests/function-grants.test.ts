import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { ANON, URL, supabaseAvailable, testUsers } from "./helpers";

// Migración 20261208000006: sin sesión no se ejecuta ninguna función; los disparadores no son RPC.
describe.skipIf(!supabaseAvailable)("permisos de funciones", () => {
  const users = testUsers();
  const households: string[] = [];
  afterAll(() => users.cleanup(households));

  const anon = createClient(URL, ANON, { auth: { persistSession: false } });

  it.each([
    ["current_household_id", {}],
    ["is_household_member", { p_household_id: "00000000-0000-0000-0000-000000000000" }],
    ["can_view_account", { p_account_id: "00000000-0000-0000-0000-000000000000" }],
    ["create_household", { p_name: "x", p_display_name: "x" }],
    ["confirm_expected_income", { p_id: "00000000-0000-0000-0000-000000000000", p_amount: 1, p_date: "2026-12-01", p_account: null }],
    ["undo_expected_income", { p_id: "00000000-0000-0000-0000-000000000000" }],
    ["import_transactions", { p_account: "00000000-0000-0000-0000-000000000000", p_file_name: "x", p_mapping: {}, p_rows: [] }],
  ])("anon no puede ejecutar %s", async (fn, args) => {
    const { error } = await anon.rpc(fn, args);
    expect(error).not.toBeNull();
  });

  it("un usuario con sesión no puede invocar funciones de disparador, pero los disparadores siguen operando", async () => {
    const { client } = await users.signUp("grants");
    const { error } = await client.rpc("transactions_validate");
    expect(error).not.toBeNull();

    // households_seed_categories y set_updated_at se disparan al crear el hogar y editarlo.
    const { data: householdId, error: createError } = await client.rpc("create_household", { p_name: "Casa", p_display_name: "Ana" });
    expect(createError).toBeNull();
    households.push(householdId as string);
    const { count } = await client.from("categories").select("id", { count: "exact", head: true });
    expect(count).toBeGreaterThan(20);
    const { error: updateError } = await client.from("households").update({ name: "Casa 2" }).eq("id", householdId as string);
    expect(updateError).toBeNull();
  });
});
