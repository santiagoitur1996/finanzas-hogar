"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/auth";
import { getPlans } from "@/lib/db/cards";
import { getAccounts, getAllTransactions, getCategories } from "@/lib/db/finance";
import { getTripPayments } from "@/lib/db/goals";
import { isLiability } from "@/lib/finance/accounts";
import { suggestCategory, type CategorizedHistory } from "@/lib/finance/categorize";
import { analyzeImport, type AnalyzedRow, type ExistingTxn } from "@/lib/finance/import";
import { centsToDecimalString } from "@/lib/finance/money";
import { dbErrorMessage } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";
import { importAnalyzeSchema, importConfirmSchema } from "@/lib/validation/finance";

export type PreviewRow = AnalyzedRow & { categoryId: string | null };
export type AnalyzeState = { message?: string; accountId?: string; rows?: PreviewRow[]; at?: number };
export type ConfirmState = { message?: string };

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

function parseJson(value: FormDataEntryValue | null): unknown {
  try {
    return JSON.parse(String(value ?? ""));
  } catch {
    return null;
  }
}

/** Revisión: duplicados contra lo registrado, traspasos con tus otras cuentas y categoría sugerida por historial. */
export async function analyzeImportAction(_: AnalyzeState, formData: FormData): Promise<AnalyzeState> {
  await requireHousehold();
  const parsed = importAnalyzeSchema.safeParse({ accountId: formData.get("accountId"), rows: parseJson(formData.get("rows")) });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  const { accountId, rows } = parsed.data;

  const [accounts, txns, categories, plans, tripPayments] = await Promise.all([getAccounts(), getAllTransactions(), getCategories(), getPlans(), getTripPayments()]);
  const account = accounts.find((a) => a.id === accountId && !a.archived);
  if (!account) return { message: "Cuenta no encontrada." };

  const locked = new Set([...plans.map((p) => p.purchaseTransactionId), ...tripPayments.map((p) => p.transactionId)].filter(Boolean));
  const existing: ExistingTxn[] = txns.map((t) => ({ ...t, locked: locked.has(t.id) }));
  const analyzed = analyzeImport({ accountId, accountIsLiability: isLiability(account.type), openingDate: account.openingDate, rows, existing, hash: sha256 });

  const kindOf = new Map(categories.map((c) => [c.id, c.kind]));
  const history = (kind: "income" | "expense"): CategorizedHistory[] =>
    txns.filter((t) => t.categoryId && kindOf.get(t.categoryId) === kind).map((t) => ({ merchant: t.merchant ?? t.description, categoryId: t.categoryId, date: t.date }));
  const byKind = { income: history("income"), expense: history("expense") };

  return {
    accountId,
    at: Date.now(),
    rows: analyzed.map((r) => ({ ...r, categoryId: r.kind === "transfer" ? null : suggestCategory(r.description, byKind[r.kind]) })),
  };
}

export async function confirmImportAction(_: ConfirmState, formData: FormData): Promise<ConfirmState> {
  await requireHousehold();
  const parsed = importConfirmSchema.safeParse(parseJson(formData.get("payload")));
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  const { accountId, fileName, mapping, rows } = parsed.data;
  const missing = rows.find((r) => r.kind === "transfer" && !r.counterpartAccountId);
  if (missing) return { message: `Elige la otra cuenta del traspaso de la fila ${missing.line} (${missing.description}).` };

  const account = (await getAccounts()).find((a) => a.id === accountId && !a.archived);
  if (!account) return { message: "Cuenta no encontrada." };
  const early = rows.find((r) => r.date < account.openingDate);
  if (early) return { message: `La fila ${early.line} (${early.date}) es anterior al saldo inicial de "${account.name}" (${account.openingDate}); ese movimiento ya está incluido en él.` };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_transactions", {
    p_account: accountId,
    p_file_name: fileName,
    p_mapping: mapping,
    p_rows: rows.map((r) => ({
      date: r.date,
      amount: centsToDecimalString(r.amount),
      description: r.description,
      kind: r.kind,
      category_id: r.kind === "transfer" ? null : r.categoryId,
      counterpart_account_id: r.kind === "transfer" ? r.counterpartAccountId : null,
      counterpart_txn_id: r.kind === "transfer" ? r.counterpartTxnId : null,
      dedup_hash: r.hash,
    })),
  });
  if (error) return { message: dbErrorMessage(error) };
  revalidatePath("/", "layout");
  redirect(`/importar?lote=${data}`);
}

export async function undoImportAction(formData: FormData) {
  await requireHousehold();
  const supabase = await createClient();
  const { error } = await supabase.rpc("undo_import_batch", { p_batch: String(formData.get("batchId")) });
  revalidatePath("/", "layout");
  redirect(error ? `/importar?error=${encodeURIComponent(dbErrorMessage(error))}` : "/importar?deshecho=1");
}
