/** RLS y reglas de BD de H2: cuentas privadas/compartidas, movimientos, transferencias, categorías. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coupleHousehold, supabaseAvailable, testUsers } from "./helpers";

describe.skipIf(!supabaseAvailable)("RLS de cuentas y movimientos", () => {
  const users = testUsers();
  let a: SupabaseClient, b: SupabaseClient, c: SupabaseClient;
  let householdId: string, memberA: string, memberB: string;
  let privA: string, sharedA: string, privB: string;
  let catSuper: string, catNomina: string;

  const account = (client: SupabaseClient, owner: string, name: string, visibility: string, type = "checking") =>
    client
      .from("accounts")
      .insert({ household_id: householdId, owner_member_id: owner, name, visibility, type, is_liquid: true, opening_balance: 1000, opening_date: "2026-12-01" })
      .select("id")
      .single();

  beforeAll(async () => {
    ({ a, b, householdId, memberA, memberB } = await coupleHousehold(users));
    ({ client: c } = await users.signUp("intruso"));
    privA = (await account(a, memberA, "Nómina Ana", "private")).data!.id;
    sharedA = (await account(a, memberA, "Conjunta", "shared")).data!.id;
    privB = (await account(b, memberB, "Nómina Beto", "private")).data!.id;
    const { data: cats } = await a.from("categories").select("id, name").is("parent_id", null);
    catSuper = cats!.find((x) => x.name === "Supermercado")!.id;
    catNomina = cats!.find((x) => x.name === "Nómina")!.id;
  });

  afterAll(() => users.cleanup([householdId]));

  it("el hogar nuevo trae categorías por defecto", async () => {
    const { count } = await b.from("categories").select("*", { count: "exact", head: true });
    expect(count).toBeGreaterThan(40);
  });

  it("cada quien ve sus cuentas privadas y las compartidas, no las privadas del otro", async () => {
    const { data: fromA } = await a.from("accounts").select("name").order("name");
    const { data: fromB } = await b.from("accounts").select("name").order("name");
    expect(fromA!.map((x) => x.name)).toEqual(["Conjunta", "Nómina Ana"]);
    expect(fromB!.map((x) => x.name)).toEqual(["Conjunta", "Nómina Beto"]);
  });

  it("nadie puede crear cuentas a nombre del otro ni editar las del otro", async () => {
    const forged = await b.from("accounts").insert({
      household_id: householdId, owner_member_id: memberA, name: "Falsa", visibility: "shared",
      type: "checking", is_liquid: true, opening_balance: 0, opening_date: "2026-12-01",
    });
    expect(forged.error).not.toBeNull();
    await b.from("accounts").update({ name: "Hackeada" }).eq("id", sharedA);
    const { data } = await a.from("accounts").select("name").eq("id", sharedA).single();
    expect(data!.name).toBe("Conjunta");
  });

  it("movimientos de cuentas privadas son invisibles para la pareja", async () => {
    const ins = await a.from("transactions").insert({
      household_id: householdId, account_id: privA, member_id: memberA, date: "2026-12-05",
      amount: -500, type: "expense", category_id: catSuper,
    });
    expect(ins.error).toBeNull();
    const { data } = await b.from("transactions").select("id").eq("account_id", privA);
    expect(data).toEqual([]);
    const intoPrivate = await b.from("transactions").insert({
      household_id: householdId, account_id: privA, member_id: memberB, date: "2026-12-05", amount: -1, type: "expense",
    });
    expect(intoPrivate.error).not.toBeNull();
  });

  it("ambos registran gastos en la cuenta compartida", async () => {
    const ins = await b.from("transactions").insert({
      household_id: householdId, account_id: sharedA, member_id: memberB, date: "2026-12-06",
      amount: -200, type: "expense", category_id: catSuper,
    });
    expect(ins.error).toBeNull();
    const { data } = await a.from("transactions").select("amount").eq("account_id", sharedA);
    expect(data!.map((x) => Number(x.amount))).toEqual([-200]);
  });

  it("la categoría debe corresponder al tipo de movimiento", async () => {
    const { error } = await a.from("transactions").insert({
      household_id: householdId, account_id: privA, member_id: memberA, date: "2026-12-05",
      amount: -100, type: "expense", category_id: catNomina,
    });
    expect(error?.message).toMatch(/no corresponde/);
  });

  it("no se insertan transferencias sueltas: solo con create_transfer", async () => {
    const { error } = await a.from("transactions").insert({
      household_id: householdId, account_id: privA, member_id: memberA, date: "2026-12-05",
      amount: -100, type: "transfer_out", transfer_id: crypto.randomUUID(),
    });
    expect(error).not.toBeNull();
  });

  it("transferencia: dos patas de igual monto; borrar una borra ambas", async () => {
    const { data: transferId, error } = await a.rpc("create_transfer", {
      p_from: privA, p_to: sharedA, p_amount: 300, p_date: "2026-12-07", p_description: "Aportación",
    });
    expect(error).toBeNull();
    const { data: legs } = await a.from("transactions").select("id, amount, type").eq("transfer_id", transferId).order("amount");
    expect(legs!.map((l) => [l.type, Number(l.amount)])).toEqual([["transfer_out", -300], ["transfer_in", 300]]);

    await a.from("transactions").delete().eq("id", legs![1].id);
    const { data: after } = await a.from("transactions").select("id").eq("transfer_id", transferId);
    expect(after).toEqual([]);
  });

  it("no se puede transferir desde la cuenta privada de la pareja", async () => {
    const { error } = await a.rpc("create_transfer", { p_from: privB, p_to: sharedA, p_amount: 100, p_date: "2026-12-07" });
    expect(error).not.toBeNull();
  });

  it("un tercero no ve cuentas, movimientos, categorías ni recurrentes", async () => {
    for (const table of ["accounts", "transactions", "categories", "recurring_rules"]) {
      const { data } = await c.from(table).select("id");
      expect(data, table).toEqual([]);
    }
  });

  it("recurrentes siguen la visibilidad de su cuenta", async () => {
    const ins = await a.from("recurring_rules").insert({
      household_id: householdId, account_id: privA, member_id: memberA, type: "income", amount: 15000,
      category_id: catNomina, description: "Nómina", frequency: "semimonthly", day_of_month: 15, second_day: 31,
      start_date: "2026-12-01",
    });
    expect(ins.error).toBeNull();
    const { data } = await b.from("recurring_rules").select("id");
    expect(data).toEqual([]);
  });
});
