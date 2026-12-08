/** RLS y reglas de BD de H5: importación atómica, traspasos detectados (conversión) y deshacer. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coupleHousehold, supabaseAvailable, testUsers } from "./helpers";

const HASH = (n: number) => n.toString(16).padStart(64, "0");

describe.skipIf(!supabaseAvailable)("RLS de importación", () => {
  const users = testUsers();
  let a: SupabaseClient, b: SupabaseClient;
  let householdId: string, memberA: string, memberB: string;
  let debitA: string, cardA: string, savingsB: string, groceries: string, salary: string;

  const account = async (client: SupabaseClient, owner: string, name: string, type: string) =>
    (
      await client
        .from("accounts")
        .insert({ household_id: householdId, owner_member_id: owner, name, type, visibility: "private", is_liquid: type !== "credit_card", opening_balance: 0, opening_date: "2026-10-01" })
        .select("id")
        .single()
    ).data!.id as string;

  const txns = async (client: SupabaseClient, accountId: string) =>
    (await client.from("transactions").select("id, amount, type, category_id, transfer_id, import_batch_id, dedup_hash").eq("account_id", accountId).order("date")).data!;

  beforeAll(async () => {
    ({ a, b, householdId, memberA, memberB } = await coupleHousehold(users));
    debitA = await account(a, memberA, "Nómina Ana", "checking");
    cardA = await account(a, memberA, "Tarjeta Ana", "credit_card");
    savingsB = await account(b, memberB, "Ahorro Beto", "savings");
    const { data: cats } = await a.from("categories").select("id, name, kind").is("parent_id", null);
    groceries = cats!.find((c) => c.kind === "expense")!.id;
    salary = cats!.find((c) => c.kind === "income")!.id;
  });
  afterAll(() => users.cleanup([householdId]));

  let batch: string;
  let manualPayment: string;

  it("importa gasto, ingreso y traspaso nuevo en una sola transacción", async () => {
    const { data, error } = await a.rpc("import_transactions", {
      p_account: debitA,
      p_file_name: "estado.csv",
      p_mapping: { date: 0 },
      p_rows: [
        { date: "2026-12-01", amount: 25000, description: "NOMINA", kind: "income", category_id: salary, dedup_hash: HASH(1) },
        { date: "2026-12-03", amount: -85.5, description: "OXXO", kind: "expense", category_id: groceries, dedup_hash: HASH(2) },
        { date: "2026-12-04", amount: -1000, description: "A TARJETA", kind: "transfer", counterpart_account_id: cardA, dedup_hash: HASH(3) },
      ],
    });
    expect(error).toBeNull();
    batch = data as string;
    const rows = await txns(a, debitA);
    expect(rows.map((r) => [Number(r.amount), r.type, r.import_batch_id === batch])).toEqual([
      [25000, "income", true],
      [-85.5, "expense", true],
      [-1000, "transfer_out", true],
    ]);
    const card = await txns(a, cardA);
    expect(card.map((r) => [Number(r.amount), r.type])).toEqual([[1000, "transfer_in"]]);
    expect(card[0].transfer_id).toBe(rows[2].transfer_id);
    const { data: b1 } = await a.from("import_batches").select("row_count, mapping").eq("id", batch).single();
    expect(b1).toEqual({ row_count: 3, mapping: { date: 0 } });
  });

  it("la pareja no ve lotes de cuentas privadas ni importa en ellas o hacia ellas", async () => {
    expect((await b.from("import_batches").select("id")).data).toEqual([]);
    const into = await b.rpc("import_transactions", { p_account: debitA, p_file_name: "x", p_mapping: {}, p_rows: [{ date: "2026-12-01", amount: 1, kind: "income" }] });
    expect(into.error?.message).toMatch(/Cuenta no encontrada/);
    const toward = await b.rpc("import_transactions", {
      p_account: savingsB,
      p_file_name: "x",
      p_mapping: {},
      p_rows: [{ date: "2026-12-01", amount: -1, kind: "transfer", counterpart_account_id: debitA }],
    });
    expect(toward.error?.message).toMatch(/otra cuenta del traspaso/);
    expect(await txns(b, savingsB)).toEqual([]); // atómico: no quedó nada
    const direct = await a.from("import_batches").insert({ household_id: householdId, account_id: debitA, member_id: memberA, file_name: "x" });
    expect(direct.error).not.toBeNull();
  });

  it("convierte un movimiento existente en la otra pata del traspaso (y valida monto opuesto)", async () => {
    manualPayment = (
      await a.from("transactions").insert({ household_id: householdId, account_id: debitA, member_id: memberA, date: "2026-12-10", amount: -3000, type: "expense", category_id: groceries }).select("id").single()
    ).data!.id;
    const wrong = await a.rpc("import_transactions", {
      p_account: cardA,
      p_file_name: "tdc.csv",
      p_mapping: {},
      p_rows: [{ date: "2026-12-11", amount: 2999, kind: "transfer", counterpart_account_id: debitA, counterpart_txn_id: manualPayment }],
    });
    expect(wrong.error?.message).toMatch(/contrapartida/);

    const { data, error } = await a.rpc("import_transactions", {
      p_account: cardA,
      p_file_name: "tdc.csv",
      p_mapping: {},
      p_rows: [
        { date: "2026-12-11", amount: 3000, description: "SU PAGO GRACIAS", kind: "transfer", counterpart_account_id: debitA, counterpart_txn_id: manualPayment, dedup_hash: HASH(4) },
        { date: "2026-12-12", amount: -450, description: "AMAZON", kind: "expense", category_id: groceries, dedup_hash: HASH(5) },
      ],
    });
    expect(error).toBeNull();
    const converted = (await txns(a, debitA)).find((t) => t.id === manualPayment)!;
    expect(converted).toMatchObject({ type: "transfer_out", category_id: null });
    const leg = (await txns(a, cardA)).find((t) => Number(t.amount) === 3000)!;
    expect(leg.transfer_id).toBe(converted.transfer_id);

    // Beto no puede deshacer la importación de Ana
    expect((await b.rpc("undo_import_batch", { p_batch: data })).error?.message).toMatch(/no encontrada/);
    // Ana la deshace: el pago manual vuelve a ser gasto con su categoría y se borra lo importado
    expect((await a.rpc("undo_import_batch", { p_batch: data })).error).toBeNull();
    const restored = (await txns(a, debitA)).find((t) => t.id === manualPayment)!;
    expect(restored).toMatchObject({ type: "expense", category_id: groceries, transfer_id: null });
    expect((await txns(a, cardA)).map((t) => Number(t.amount))).toEqual([1000]); // queda solo el traspaso del primer lote
  });

  it("deshacer el primer lote borra también la pata creada en la otra cuenta", async () => {
    expect((await a.rpc("undo_import_batch", { p_batch: batch })).error).toBeNull();
    expect(await txns(a, cardA)).toEqual([]);
    expect((await txns(a, debitA)).map((t) => t.id)).toEqual([manualPayment]);
  });

  it("valida el formato del hash de deduplicación", async () => {
    const { error } = await a.rpc("import_transactions", { p_account: debitA, p_file_name: "x", p_mapping: {}, p_rows: [{ date: "2026-12-01", amount: 1, kind: "income", dedup_hash: "nope" }] });
    expect(error).not.toBeNull();
  });
});
