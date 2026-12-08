/** RLS y reglas de BD de H4: metas, apartados, aportaciones, partidas y pagos de la luna de miel. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coupleHousehold, supabaseAvailable, testUsers } from "./helpers";

describe.skipIf(!supabaseAvailable)("RLS de metas y luna de miel", () => {
  const users = testUsers();
  let a: SupabaseClient, b: SupabaseClient, c: SupabaseClient;
  let householdId: string, memberA: string, memberB: string;
  let savingsA: string, cardA: string, savingsB: string;
  let shared: string, personal: string, item: string;

  const account = async (client: SupabaseClient, owner: string, name: string, type: string) =>
    (
      await client
        .from("accounts")
        .insert({ household_id: householdId, owner_member_id: owner, name, type, visibility: "private", is_liquid: type !== "credit_card", opening_balance: 100000, opening_date: "2026-10-01" })
        .select("id")
        .single()
    ).data!.id as string;

  const goal = async (client: SupabaseClient, createdBy: string, name: string, isShared: boolean) =>
    (
      await client
        .from("goals")
        .insert({ household_id: householdId, created_by: createdBy, is_shared: isShared, name, type: "other", target_amount: 1000, start_date: "2026-10-01", deadline: "2027-09-25" })
        .select("id")
        .single()
    ).data!.id as string;

  beforeAll(async () => {
    ({ a, b, householdId, memberA, memberB } = await coupleHousehold(users));
    ({ client: c } = await users.signUp("intruso"));
    savingsA = await account(a, memberA, "Ahorro Ana", "savings");
    cardA = await account(a, memberA, "Tarjeta Ana", "credit_card");
    savingsB = await account(b, memberB, "Ahorro Beto", "savings");
    shared = await goal(a, memberA, "Luna de miel", true);
    personal = await goal(a, memberA, "Regalo sorpresa", false);
  });
  afterAll(() => users.cleanup([householdId]));

  it("meta compartida visible para ambos; la personal solo para quien la creó", async () => {
    const { data } = await b.from("goals").select("id");
    expect(data!.map((g) => g.id)).toEqual([shared]);
    const forged = await b.from("goals").insert({ household_id: householdId, created_by: memberA, name: "X", type: "other", target_amount: 1, start_date: "2026-10-01", deadline: "2027-01-01" });
    expect(forged.error).not.toBeNull();
  });

  it("cada quien aparta de sus cuentas; la pareja ve el monto aunque la cuenta sea privada", async () => {
    expect((await a.from("goal_allocations").insert({ household_id: householdId, goal_id: shared, member_id: memberA, account_id: savingsA, amount: 300, date: "2026-11-01" })).error).toBeNull();
    expect((await b.from("goal_allocations").insert({ household_id: householdId, goal_id: shared, member_id: memberB, account_id: savingsB, amount: 200, date: "2026-11-01" })).error).toBeNull();
    // Beto no puede apartar de la cuenta privada de Ana ni a nombre de Ana
    expect((await b.from("goal_allocations").insert({ household_id: householdId, goal_id: shared, member_id: memberB, account_id: savingsA, amount: 1, date: "2026-11-01" })).error).not.toBeNull();
    expect((await b.from("goal_allocations").insert({ household_id: householdId, goal_id: shared, member_id: memberA, account_id: savingsB, amount: 1, date: "2026-11-01" })).error).not.toBeNull();
    const { data } = await b.from("goal_allocations").select("amount").eq("goal_id", shared);
    expect(data!.map((x) => Number(x.amount)).sort()).toEqual([200, 300]);
    // Pero la cuenta de Ana sigue sin verse
    expect((await b.from("accounts").select("id").eq("id", savingsA)).data).toEqual([]);
  });

  it("no se aparta de una tarjeta ni se libera más de lo apartado", async () => {
    const fromCard = await a.from("goal_allocations").insert({ household_id: householdId, goal_id: shared, member_id: memberA, account_id: cardA, amount: 10, date: "2026-11-01" });
    expect(fromCard.error?.message).toMatch(/Solo puedes apartar/);
    const over = await a.from("goal_allocations").insert({ household_id: householdId, goal_id: shared, member_id: memberA, account_id: savingsA, amount: -301, date: "2026-11-02" });
    expect(over.error?.message).toMatch(/liberar más de lo apartado/);
  });

  it("pagar una partida desde el apartado: gasto + pago + liberación, progreso sin cambio", async () => {
    item = (
      await a
        .from("trip_items")
        .insert({ household_id: householdId, goal_id: shared, destination: "Ciudad del Cabo", category: "hotel", currency: "USD", amount: 10, fx_rate: 18.5, status: "booked" })
        .select("id")
        .single()
    ).data!.id;
    const { error } = await a.rpc("pay_trip_item", { p_item: item, p_account: savingsA, p_amount: 10, p_amount_mxn: 185, p_date: "2026-11-05", p_from_goal: true });
    expect(error).toBeNull();
    const { data: allocs } = await a.from("goal_allocations").select("amount, trip_payment_id").eq("goal_id", shared).eq("account_id", savingsA);
    expect(allocs!.reduce((s, x) => s + Number(x.amount), 0)).toBe(115); // 300 − 185
    const { data: status } = await a.from("trip_items").select("status").eq("id", item).single();
    expect(status!.status).toBe("paid");
    // La pareja ve el pago (monto) de la meta compartida
    const { data: seen } = await b.from("trip_payments").select("amount_mxn");
    expect(seen!.map((p) => Number(p.amount_mxn))).toEqual([185]);
  });

  it("pagar desde el apartado más de lo apartado se rechaza completo (atómico)", async () => {
    const before = (await a.from("transactions").select("id")).data!.length;
    const { error } = await a.rpc("pay_trip_item", { p_item: item, p_account: savingsA, p_amount: 1, p_amount_mxn: 500, p_date: "2026-11-06", p_from_goal: true });
    expect(error?.message).toMatch(/liberar más de lo apartado/);
    expect((await a.from("transactions").select("id")).data!.length).toBe(before);
  });

  it("la liberación automática no se borra a mano; borrar el gasto revierte pago y liberación", async () => {
    const { data: pay } = await a.from("trip_payments").select("id, transaction_id").single();
    const del = await a.from("goal_allocations").delete().eq("trip_payment_id", pay!.id).select();
    expect(del.data).toEqual([]);
    const edit = await a.from("transactions").update({ amount: -1 }).eq("id", pay!.transaction_id);
    expect(edit.error?.message).toMatch(/luna de miel/);
    await a.from("transactions").delete().eq("id", pay!.transaction_id);
    const { data: allocs } = await a.from("goal_allocations").select("amount").eq("goal_id", shared).eq("account_id", savingsA);
    expect(allocs!.reduce((s, x) => s + Number(x.amount), 0)).toBe(300);
  });

  it("no se puede invocar la liberación con un pago ajeno", async () => {
    const { error } = await b.rpc("release_allocation_for_payment", { p_payment: "00000000-0000-0000-0000-000000000000" });
    expect(error).not.toBeNull();
  });

  it("aportaciones planeadas: solo propias; terceros visibles para ambos", async () => {
    const own = await b.from("goal_contribution_plans").insert({ household_id: householdId, goal_id: shared, member_id: memberB, account_id: savingsB, amount: 50, frequency: "monthly", start_date: "2026-12-01", day_of_month: 1 });
    expect(own.error).toBeNull();
    const forged = await b.from("goal_contribution_plans").insert({ household_id: householdId, goal_id: shared, member_id: memberA, account_id: savingsA, amount: 50, frequency: "monthly", start_date: "2026-12-01", day_of_month: 1 });
    expect(forged.error).not.toBeNull();
    await a.from("goal_external_contributions").insert({ household_id: householdId, goal_id: shared, contributor_name: "Papás", amount: 100, date: "2026-12-01" });
    expect((await b.from("goal_external_contributions").select("contributor_name")).data).toEqual([{ contributor_name: "Papás" }]);
  });

  it("la pareja no ve partidas ni apartados de la meta personal", async () => {
    await a.from("goal_allocations").insert({ household_id: householdId, goal_id: personal, member_id: memberA, account_id: savingsA, amount: 10, date: "2026-11-01" });
    expect((await b.from("goal_allocations").select("id").eq("goal_id", personal)).data).toEqual([]);
  });

  it("un tercero no ve nada", async () => {
    for (const t of ["goals", "goal_allocations", "goal_contribution_plans", "goal_external_contributions", "trip_items", "trip_payments", "fx_rates"]) {
      expect((await c.from(t).select("*")).data, t).toEqual([]);
    }
  });
});
