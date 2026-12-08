import { createClient } from "@/lib/supabase/server";
import { todayIso } from "@/lib/finance/dates";
import { toCsv } from "@/lib/import/table";

/**
 * Exportación de los datos del hogar que el usuario puede ver (RLS aplica: las cuentas privadas de la pareja
 * no salen). JSON = respaldo completo; CSV = movimientos para Excel.
 */
const TABLES = [
  "households",
  "household_members",
  "accounts",
  "categories",
  "transactions",
  "recurring_rules",
  "credit_card_details",
  "card_statements",
  "installment_plans",
  "goals",
  "goal_allocations",
  "goal_contribution_plans",
  "goal_external_contributions",
  "trip_items",
  "trip_payments",
  "fx_rates",
  "import_batches",
] as const;

const TYPE_LABELS: Record<string, string> = { income: "Ingreso", expense: "Gasto", transfer_out: "Traspaso (salida)", transfer_in: "Traspaso (entrada)", adjustment: "Ajuste" };

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function readAll(supabase: Supabase, table: string, columns = "*"): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select(columns).order("created_at").range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < 1000) return out;
  }
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return new Response("No autenticado", { status: 401 });

  const format = new URL(request.url).searchParams.get("formato") === "csv" ? "csv" : "json";
  const stamp = todayIso();
  const headers = (type: string, ext: string) => ({
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="brujula-${stamp}.${ext}"`,
    "Cache-Control": "no-store",
  });

  if (format === "json") {
    const entries = await Promise.all(TABLES.map(async (t) => [t, await readAll(supabase, t, t === "household_members" ? "id, display_name, role, created_at" : "*")] as const));
    const body = { exportedAt: new Date().toISOString(), currency: "MXN", note: "Montos en pesos (numeric). Solo incluye lo que tu usuario puede ver.", data: Object.fromEntries(entries) };
    return new Response(JSON.stringify(body, null, 2), { headers: headers("application/json; charset=utf-8", "json") });
  }

  const [txns, accounts, categories, members] = await Promise.all([
    readAll(supabase, "transactions"),
    readAll(supabase, "accounts", "id, name, created_at"),
    readAll(supabase, "categories", "id, name, parent_id, created_at"),
    readAll(supabase, "household_members", "id, display_name, created_at"),
  ]);
  const name = (rows: Record<string, unknown>[], key = "name") => new Map(rows.map((r) => [r.id as string, r[key] as string]));
  const accountName = name(accounts);
  const memberName = name(members, "display_name");
  const cat = new Map(categories.map((c) => [c.id as string, c]));
  const catPath = (id: unknown) => {
    const c = id ? cat.get(id as string) : undefined;
    if (!c) return "";
    const parent = c.parent_id ? cat.get(c.parent_id as string) : undefined;
    return parent ? `${parent.name} › ${c.name}` : (c.name as string);
  };
  const sorted = [...txns].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const csv = toCsv([
    ["Fecha", "Cuenta", "Tipo", "Monto", "Categoría", "Comercio", "Descripción", "Registró", "Estado"],
    ...sorted.map((t) => [
      t.date as string,
      accountName.get(t.account_id as string) ?? "",
      TYPE_LABELS[t.type as string] ?? (t.type as string),
      Number(t.amount).toFixed(2),
      catPath(t.category_id),
      (t.merchant as string) ?? "",
      (t.description as string) ?? "",
      memberName.get(t.member_id as string) ?? "",
      t.status === "pending" ? "Pendiente" : "Aplicado",
    ]),
  ]);
  // BOM para que Excel abra los acentos correctamente.
  return new Response(`﻿${csv}`, { headers: headers("text/csv; charset=utf-8", "csv") });
}
