/** RLS y reglas de BD de H3: tarjetas, estados de cuenta, MSI. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coupleHousehold, supabaseAvailable, testUsers } from "./helpers";

describe.skipIf(!supabaseAvailable)("RLS de tarjetas y MSI", () => {
  const users = testUsers();
  let a: SupabaseClient, b: SupabaseClient, c: SupabaseClient;
  let householdId: string, memberA: string;
  let cardPrivate: string, cardShared: string, debit: string;

  const account = async (name: string, type: string, visibility: string) =>
    (
      await a
        .from("accounts")
        .insert({ household_id: householdId, owner_member_id: memberA, name, type, visibility, is_liquid: type !== "credit_card", opening_balance: 0, opening_date: "2026-10-01" })
        .select("id")
        .single()
    ).data!.id as string;

  beforeAll(async () => {
    ({ a, b, householdId, memberA } = await coupleHousehold(users));
    ({ client: c } = await users.signUp("intruso"));
    cardPrivate = await account("Amex", "credit_card", "private");
    cardShared = await account("BBVA Azul", "credit_card", "shared");
    debit = await account("Débito", "checking", "private");
  });
  afterAll(() => users.cleanup([householdId]));

  it("solo el dueño configura la tarjeta; la pareja ve los datos de la compartida", async () => {
    const own = await a.from("credit_card_details").insert({ account_id: cardShared, household_id: householdId, credit_limit: 50000, statement_day: 5 });
    expect(own.error).toBeNull();
    const byPartner = await b.from("credit_card_details").update({ credit_limit: 999999 }).eq("account_id", cardShared).select();
    expect(byPartner.data).toEqual([]);
    const { data } = await b.from("credit_card_details").select("credit_limit").eq("account_id", cardShared).single();
    expect(Number(data!.credit_limit)).toBe(50000);
  });

  it("los datos de tarjeta solo aplican a cuentas tipo tarjeta y solo guardan 4 dígitos", async () => {
    const wrongType = await a.from("credit_card_details").insert({ account_id: debit, household_id: householdId, credit_limit: 1, statement_day: 5 });
    expect(wrongType.error?.message).toMatch(/no es una tarjeta/);
    const fullNumber = await a.from("credit_card_details").insert({ account_id: cardPrivate, household_id: householdId, credit_limit: 1, statement_day: 5, last4: "4111111111111111" });
    expect(fullNumber.error).not.toBeNull();
  });

  it("compra a MSI atómica: gasto por el total + plan ligado", async () => {
    const { data: planId, error } = await a.rpc("create_msi_purchase", {
      p_card: cardPrivate, p_amount: 12000, p_date: "2026-10-20", p_months: 6, p_concept: "Laptop", p_merchant: "Liverpool",
    });
    expect(error).toBeNull();
    const { data: plan } = await a.from("installment_plans").select("purchase_transaction_id, original_amount, months").eq("id", planId).single();
    const { data: txn } = await a.from("transactions").select("amount, type").eq("id", plan!.purchase_transaction_id).single();
    expect([Number(txn!.amount), txn!.type, Number(plan!.original_amount), plan!.months]).toEqual([-12000, "expense", 12000, 6]);
  });

  it("el monto de una compra a MSI no se edita (evita desalinear gasto y plan)", async () => {
    const { data: plan } = await a.from("installment_plans").select("purchase_transaction_id").limit(1).single();
    const { error } = await a.from("transactions").update({ amount: -100 }).eq("id", plan!.purchase_transaction_id);
    expect(error?.message).toMatch(/meses sin intereses/);
  });

  it("borrar la compra borra su plan", async () => {
    const { data: planId } = await a.rpc("create_msi_purchase", { p_card: cardPrivate, p_amount: 3000, p_date: "2026-11-01", p_months: 3, p_concept: "Tenis" });
    const { data: plan } = await a.from("installment_plans").select("purchase_transaction_id").eq("id", planId).single();
    await a.from("transactions").delete().eq("id", plan!.purchase_transaction_id);
    const { data: after } = await a.from("installment_plans").select("id").eq("id", planId);
    expect(after).toEqual([]);
  });

  it("MSI solo en tarjetas de crédito", async () => {
    const { error } = await a.rpc("create_msi_purchase", { p_card: debit, p_amount: 1000, p_date: "2026-11-01", p_months: 3, p_concept: "X" });
    expect(error?.message).toMatch(/tarjeta de crédito/);
  });

  it("la pareja no ve MSI ni estados de cuenta de la tarjeta privada; sí los de la compartida", async () => {
    await a.from("card_statements").insert({ household_id: householdId, account_id: cardPrivate, closing_date: "2026-12-05", due_date: "2026-12-25", statement_balance: 10500, no_interest_payment: 2500, minimum_payment: 700 });
    await a.from("card_statements").insert({ household_id: householdId, account_id: cardShared, closing_date: "2026-12-05", due_date: "2026-12-25", statement_balance: 100, no_interest_payment: 100 });
    const { data: plans } = await b.from("installment_plans").select("id");
    const { data: statements } = await b.from("card_statements").select("account_id");
    expect(plans).toEqual([]);
    expect(statements!.map((s) => s.account_id)).toEqual([cardShared]);
    const viaRpc = await b.rpc("create_msi_purchase", { p_card: cardPrivate, p_amount: 1000, p_date: "2026-11-01", p_months: 3, p_concept: "X" });
    expect(viaRpc.error).not.toBeNull();
  });

  it("un estado de cuenta por corte; el mínimo no supera el pago sin intereses", async () => {
    const dup = await a.from("card_statements").insert({ household_id: householdId, account_id: cardPrivate, closing_date: "2026-12-05", due_date: "2026-12-25", statement_balance: 1, no_interest_payment: 1 });
    expect(dup.error).not.toBeNull();
    const bad = await a.from("card_statements").insert({ household_id: householdId, account_id: cardPrivate, closing_date: "2027-01-05", due_date: "2027-01-25", statement_balance: 1, no_interest_payment: 100, minimum_payment: 200 });
    expect(bad.error).not.toBeNull();
  });

  it("un tercero no ve nada de tarjetas", async () => {
    for (const table of ["credit_card_details", "card_statements", "installment_plans"]) {
      const { data } = await c.from(table).select("*");
      expect(data, table).toEqual([]);
    }
  });
});
