import "server-only";
import { cookies } from "next/headers";
import { LAST_ACCOUNT_COOKIE } from "@/lib/constants";
import { getAccounts, getAllTransactions, getCategories } from "@/lib/db/finance";
import { isLiability } from "@/lib/finance/accounts";
import { topCategories } from "@/lib/finance/categorize";
import type { CaptureAccount, CaptureCategory } from "./capture-form";

/** Datos para el formulario de captura: cuentas activas, categorías, historial reciente y cuenta predeterminada. */
export async function loadCaptureData(preferredAccountId?: string) {
  const [accounts, categories, txns, cookieStore] = await Promise.all([getAccounts(), getCategories(), getAllTransactions(), cookies()]);
  const active = accounts.filter((a) => !a.archived);
  const recent = txns.filter((t) => t.type === "expense" || t.type === "income").slice(0, 400);
  const last = cookieStore.get(LAST_ACCOUNT_COOKIE)?.value;
  const pick = [preferredAccountId, last].find((id) => id && active.some((a) => a.id === id));
  const mine = active.find((a) => a.isMine && a.isLiquid);

  return {
    accounts: active.map((a): CaptureAccount => ({ id: a.id, name: a.name, isLiability: isLiability(a.type), isCard: a.type === "credit_card" })),
    categories: categories.filter((c) => !c.archived).map((c): CaptureCategory => ({ id: c.id, name: c.name, parentId: c.parentId, kind: c.kind })),
    topCategoryIds: topCategories(recent.slice(0, 150), 8),
    history: recent.map((t) => ({ merchant: t.merchant, categoryId: t.categoryId, date: t.date })),
    defaultAccountId: pick ?? mine?.id ?? active[0]?.id ?? "",
  };
}
