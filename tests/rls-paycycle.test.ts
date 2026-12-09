/** RLS y funciones de H7: plan de quincena e ingresos esperados (comisiones). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coupleHousehold, supabaseAvailable, testUsers } from "./helpers";

describe.skipIf(!supabaseAvailable)("RLS de plan de quincena e ingresos esperados", () => {
  const users = testUsers();
  let a: SupabaseClient, b: SupabaseClient, c: SupabaseClient;
  let householdId: string, memberA: string, memberB: string;
  let debitA: string, privateA: string, debitB: string;

  const account = async (client: SupabaseClient, owner: string, name: string, visibility: "shared" | "private") =>
    (
      await client
        .from("accounts")
        .insert({ household_id: householdId, owner_member_id: owner, name, type: "checking", visibility, is_liquid: true, opening_balance: 1000, opening_date: "2026-10-01" })
        .select("id")
        .single()
    ).data!.id as string;

  const expected = (client: SupabaseClient, member: string, accountId: string, extra: Record<string, unknown> = {}) =>
    client
      .from("expected_incomes")
      .insert({ household_id: householdId, member_id: member, account_id: accountId, description: "Comisión diciembre", amount: 15000, expected_date: "2026-12-20", ...extra })
      .select("id")
      .single();

  beforeAll(async () => {
    ({ a, b, householdId, memberA, memberB } = await coupleHousehold(users));
    ({ client: c } = await users.signUp("intruso"));
    debitA = await account(a, memberA, "Nómina Ana", "shared");
    privateA = await account(a, memberA, "Privada Ana", "private");
    debitB = await account(b, memberB, "Nómina Beto", "private");
  });
  afterAll(() => users.cleanup([householdId]));

  it("plan de quincena: uno por miembro, la pareja lo ve pero no lo edita", async () => {
    const plan = { household_id: householdId, member_id: memberA, pay_day_1: 15, pay_day_2: 31, discretionary_limit: 7000 };
    expect((await a.from("pay_plans").insert(plan)).error).toBeNull();
    expect((await a.from("pay_plans").insert(plan)).error).not.toBeNull(); // único por miembro
    // Upsert del propio plan
    expect((await a.from("pay_plans").upsert({ ...plan, discretionary_limit: 6500 }, { onConflict: "member_id" })).error).toBeNull();
    // Beto lo ve, no lo cambia ni crea uno a nombre de Ana
    const { data } = await b.from("pay_plans").select("discretionary_limit").eq("member_id", memberA).single();
    expect(Number(data!.discretionary_limit)).toBe(6500);
    await b.from("pay_plans").update({ discretionary_limit: 1 }).eq("member_id", memberA);
    expect(Number((await a.from("pay_plans").select("discretionary_limit").single()).data!.discretionary_limit)).toBe(6500);
    expect((await b.from("pay_plans").insert({ ...plan, member_id: memberA })).error).not.toBeNull();
    // Validaciones
    expect((await b.from("pay_plans").insert({ ...plan, member_id: memberB, pay_day_1: 31, pay_day_2: 15 })).error).not.toBeNull();
    expect((await b.from("pay_plans").insert({ ...plan, member_id: memberB, discretionary_limit: -1 })).error).not.toBeNull();
    // Un extraño no ve nada
    expect((await c.from("pay_plans").select("id")).data).toEqual([]);
  });

  it("ingresos esperados: cada quien los suyos; la pareja ve los de cuentas visibles", async () => {
    const shared = await expected(a, memberA, debitA);
    const priv = await expected(a, memberA, privateA, { description: "Bono privado" });
    expect(shared.error).toBeNull();
    expect(priv.error).toBeNull();
    // Beto ve el de la cuenta compartida, no el de la privada
    const { data } = await b.from("expected_incomes").select("id");
    expect(data!.map((x) => x.id)).toEqual([shared.data!.id]);
    // Beto no captura a nombre de Ana, ni en la cuenta privada de Ana, ni edita lo de Ana
    expect((await expected(b, memberA, debitA)).error).not.toBeNull();
    expect((await expected(b, memberB, privateA)).error).not.toBeNull();
    await b.from("expected_incomes").update({ amount: 1 }).eq("id", shared.data!.id);
    expect(Number((await a.from("expected_incomes").select("amount").eq("id", shared.data!.id).single()).data!.amount)).toBe(15000);
    // Monto positivo
    expect((await expected(b, memberB, debitB, { amount: 0 })).error).not.toBeNull();
    expect((await c.from("expected_incomes").select("id")).data).toEqual([]);
  });

  it("ya entró: crea el ingreso real (monto real), lo liga y se puede deshacer", async () => {
    const { data: e } = await expected(a, memberA, debitA, { description: "Comisión enero", expected_date: "2027-01-20" });
    const { data: txnId, error } = await a.rpc("confirm_expected_income", { p_id: e!.id, p_amount: 17250.5, p_date: "2027-01-19", p_account: null });
    expect(error).toBeNull();
    const { data: txn } = await a.from("transactions").select("amount, type, date, account_id, member_id").eq("id", txnId).single();
    expect(txn).toMatchObject({ type: "income", date: "2027-01-19", account_id: debitA, member_id: memberA });
    expect(Number(txn!.amount)).toBe(17250.5);
    expect((await a.from("expected_incomes").select("transaction_id").eq("id", e!.id).single()).data!.transaction_id).toBe(txnId);
    // No se confirma dos veces
    const twice = await a.rpc("confirm_expected_income", { p_id: e!.id, p_amount: 1, p_date: "2027-01-19", p_account: null });
    expect(twice.error?.message).toMatch(/ya está marcado como recibido/);
    // Beto no puede confirmar ni deshacer lo de Ana
    const otherConfirm = await b.rpc("undo_expected_income", { p_id: e!.id });
    expect(otherConfirm.error).not.toBeNull();
    // Deshacer borra el ingreso y vuelve a "esperado"
    expect((await a.rpc("undo_expected_income", { p_id: e!.id })).error).toBeNull();
    expect((await a.from("transactions").select("id").eq("id", txnId)).data).toEqual([]);
    expect((await a.from("expected_incomes").select("transaction_id").eq("id", e!.id).single()).data!.transaction_id).toBeNull();
  });

  it("con meta destino: al confirmar se aparta el monto real; deshacer quita apartado e ingreso", async () => {
    const goal = (
      await a
        .from("goals")
        .insert({ household_id: householdId, created_by: memberA, is_shared: true, name: "Luna de miel", type: "honeymoon", target_amount: 550000, start_date: "2026-12-01", deadline: "2027-09-25" })
        .select("id")
        .single()
    ).data!.id as string;
    const { data: e, error: insertError } = await expected(a, memberA, debitA, { description: "Comisión para el viaje", expected_date: "2027-03-15", goal_id: goal });
    expect(insertError).toBeNull();
    const { data: txnId, error } = await a.rpc("confirm_expected_income", { p_id: e!.id, p_amount: 28000, p_date: "2027-03-14", p_account: null });
    expect(error).toBeNull();
    const { data: row } = await a.from("expected_incomes").select("transaction_id, allocation_id").eq("id", e!.id).single();
    expect(row!.transaction_id).toBe(txnId);
    const { data: alloc } = await a.from("goal_allocations").select("goal_id, account_id, amount, date").eq("id", row!.allocation_id).single();
    expect(alloc).toMatchObject({ goal_id: goal, account_id: debitA, date: "2027-03-14" });
    expect(Number(alloc!.amount)).toBe(28000);
    // La pareja ve el apartado de la meta compartida
    expect((await b.from("goal_allocations").select("id").eq("id", row!.allocation_id)).data).toHaveLength(1);
    expect((await a.rpc("undo_expected_income", { p_id: e!.id })).error).toBeNull();
    expect((await a.from("goal_allocations").select("id").eq("goal_id", goal)).data).toEqual([]);
    expect((await a.from("transactions").select("id").eq("id", txnId)).data).toEqual([]);
  });

  it("validaciones de la confirmación y acceso anónimo", async () => {
    const { data: e } = await expected(a, memberA, debitA, { description: "Comisión febrero", expected_date: "2027-02-20" });
    expect((await a.rpc("confirm_expected_income", { p_id: e!.id, p_amount: 0, p_date: "2027-02-20", p_account: null })).error?.message).toMatch(/mayor a cero/);
    await a.from("expected_incomes").update({ cancelled: true }).eq("id", e!.id);
    expect((await a.rpc("confirm_expected_income", { p_id: e!.id, p_amount: 10, p_date: "2027-02-20", p_account: null })).error?.message).toMatch(/cancelado/);
    // Beto no ve el registro de una cuenta privada: "no encontramos"
    const { data: p } = await expected(a, memberA, privateA, { description: "Privado", expected_date: "2027-02-21" });
    expect((await b.rpc("confirm_expected_income", { p_id: p!.id, p_amount: 10, p_date: "2027-02-21", p_account: null })).error?.message).toMatch(/No encontramos/);
    expect((await a.rpc("undo_expected_income", { p_id: p!.id })).error?.message).toMatch(/no está marcado/);
  });
});
