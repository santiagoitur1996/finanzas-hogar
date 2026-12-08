import "server-only";
import { getAccounts, getAllTransactions } from "@/lib/db/finance";
import { getAllocations } from "@/lib/db/goals";
import { accountBalance, isLiability } from "@/lib/finance/accounts";
import { sum } from "@/lib/finance/money";
import type { AccountOption } from "./goal-forms";

/** Cuentas de activo visibles donde se puede apartar, con lo que queda sin apartar. */
export async function allocatableAccounts(): Promise<AccountOption[]> {
  const [accounts, txns, allocations] = await Promise.all([getAccounts(), getAllTransactions(), getAllocations()]);
  return accounts
    .filter((a) => !a.archived && !isLiability(a.type))
    .map((a) => ({ id: a.id, name: a.name, free: accountBalance(a, txns) - sum(allocations.filter((x) => x.accountId === a.id).map((x) => x.amount)) }));
}
