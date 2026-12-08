/**
 * Resúmenes de ingresos y gastos. Transferencias y ajustes NUNCA cuentan como ingreso o gasto
 * (docs/BUSINESS_RULES.md §2).
 */
import { monthKey, type IsoDate } from "./dates";
import type { Cents } from "./money";

export const TXN_TYPES = ["income", "expense", "transfer_out", "transfer_in", "adjustment"] as const;
export type TxnType = (typeof TXN_TYPES)[number];
export type Nature = "essential" | "discretionary" | "extraordinary";

export type SummaryTxn = {
  date: IsoDate;
  amount: Cents;
  type: TxnType;
  categoryId: string | null;
};

export type CategoryInfo = { id: string; parentId: string | null; nature: Nature | null };

export type PeriodSummary = {
  /** Ingresos netos (ingresos − reversas de ingreso). */
  income: Cents;
  /** Gasto neto como número positivo (gastos − reembolsos). */
  expense: Cents;
  /** income − expense: lo que quedó del periodo. */
  net: Cents;
  /** net / income en puntos base (2000 = 20 %); null si no hubo ingreso. */
  savingsRateBp: number | null;
  /** Gasto por categoría raíz (positivo). Clave "none" = sin categoría. */
  expenseByCategory: Record<string, Cents>;
  expenseByNature: Record<Nature | "none", Cents>;
};

export function summarize(
  txns: readonly SummaryTxn[],
  categories: readonly CategoryInfo[],
  filter: { from?: IsoDate; to?: IsoDate } = {},
): PeriodSummary {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rootOf = (id: string | null): CategoryInfo | undefined => {
    let c = id ? byId.get(id) : undefined;
    while (c?.parentId) c = byId.get(c.parentId) ?? undefined;
    return c;
  };

  let income = 0;
  let expense = 0;
  const expenseByCategory: Record<string, Cents> = {};
  const expenseByNature: Record<Nature | "none", Cents> = { essential: 0, discretionary: 0, extraordinary: 0, none: 0 };

  for (const t of txns) {
    if (filter.from && t.date < filter.from) continue;
    if (filter.to && t.date > filter.to) continue;
    if (t.type === "income") {
      income += t.amount;
    } else if (t.type === "expense") {
      const spent = -t.amount; // reembolso (amount > 0) resta gasto
      expense += spent;
      const root = rootOf(t.categoryId);
      const key = root?.id ?? "none";
      expenseByCategory[key] = (expenseByCategory[key] ?? 0) + spent;
      const nature = (t.categoryId && byId.get(t.categoryId)?.nature) || root?.nature || "none";
      expenseByNature[nature] += spent;
    }
  }

  const net = income - expense;
  return {
    income,
    expense,
    net,
    savingsRateBp: income > 0 ? Math.round((net * 10_000) / income) : null,
    expenseByCategory,
    expenseByNature,
  };
}

/** Ingresos y gastos por mes (clave YYYY-MM) para tendencias. */
export function monthlyTotals(txns: readonly SummaryTxn[]): Map<string, { income: Cents; expense: Cents }> {
  const out = new Map<string, { income: Cents; expense: Cents }>();
  for (const t of txns) {
    if (t.type !== "income" && t.type !== "expense") continue;
    const key = monthKey(t.date);
    const row = out.get(key) ?? { income: 0, expense: 0 };
    if (t.type === "income") row.income += t.amount;
    else row.expense -= t.amount;
    out.set(key, row);
  }
  return out;
}

/** Signo correcto del monto capturado (siempre positivo en la UI) según el tipo. */
export function signedAmount(type: "income" | "expense", magnitude: Cents, isRefund = false): Cents {
  if (magnitude <= 0) throw new RangeError("El monto debe ser mayor a cero");
  const base = type === "income" ? magnitude : -magnitude;
  return isRefund ? -base : base;
}
