import "server-only";
import { cache } from "react";
import { requireHousehold, type HouseholdContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { AccountInput, AccountType } from "@/lib/finance/accounts";
import { parseCents, type Cents } from "@/lib/finance/money";
import type { Frequency, RecurringRule } from "@/lib/finance/recurrence";
import type { Nature, TxnType } from "@/lib/finance/transactions";

export type Scope = "yo" | "hogar";

export function parseScope(value: unknown): Scope {
  return value === "hogar" ? "hogar" : "yo";
}

export type Account = AccountInput & {
  name: string;
  institution: string | null;
  visibility: "shared" | "private";
  ownerMemberId: string;
  ownerName: string;
  annualYieldBp: number | null;
  archived: boolean;
  isMine: boolean;
};

export type Category = {
  id: string;
  parentId: string | null;
  name: string;
  kind: "income" | "expense";
  nature: Nature | null;
  icon: string | null;
  archived: boolean;
};

export type Transaction = {
  id: string;
  accountId: string;
  memberId: string;
  date: string;
  amount: Cents;
  type: TxnType;
  categoryId: string | null;
  merchant: string | null;
  description: string | null;
  transferId: string | null;
  recurringRuleId: string | null;
  importBatchId: string | null;
  dedupHash: string | null;
};

export type Recurring = RecurringRule & {
  accountId: string;
  memberId: string;
  categoryId: string | null;
  description: string;
  active: boolean;
};

export const getAccounts = cache(async (): Promise<Account[]> => {
  const ctx = await requireHousehold();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, institution, type, visibility, owner_member_id, is_liquid, opening_balance, opening_date, annual_yield_bp, archived_at")
    .order("created_at");
  if (error) throw error;
  const names = new Map(ctx.members.map((m) => [m.id, m.displayName]));
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    institution: r.institution,
    type: r.type as AccountType,
    visibility: r.visibility as Account["visibility"],
    ownerMemberId: r.owner_member_id,
    ownerName: names.get(r.owner_member_id) ?? "",
    isLiquid: r.is_liquid,
    openingBalance: parseCents(r.opening_balance),
    openingDate: r.opening_date,
    annualYieldBp: r.annual_yield_bp,
    archived: r.archived_at !== null,
    isMine: r.owner_member_id === ctx.member.id,
  }));
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, parent_id, name, kind, nature, icon, archived_at")
    .order("sort_order")
    .order("name");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    parentId: r.parent_id,
    name: r.name,
    kind: r.kind as Category["kind"],
    nature: r.nature as Nature | null,
    icon: r.icon,
    archived: r.archived_at !== null,
  }));
});

const TXN_COLUMNS = "id, account_id, member_id, date, amount, type, category_id, merchant, description, transfer_id, recurring_rule_id, import_batch_id, dedup_hash";

type TxnRow = {
  id: string;
  account_id: string;
  member_id: string;
  date: string;
  amount: number | string;
  type: string;
  category_id: string | null;
  merchant: string | null;
  description: string | null;
  transfer_id: string | null;
  recurring_rule_id: string | null;
  import_batch_id: string | null;
  dedup_hash: string | null;
};

function toTxn(r: TxnRow): Transaction {
  return {
    id: r.id,
    accountId: r.account_id,
    memberId: r.member_id,
    date: r.date,
    amount: parseCents(r.amount),
    type: r.type as TxnType,
    categoryId: r.category_id,
    merchant: r.merchant,
    description: r.description,
    transferId: r.transfer_id,
    recurringRuleId: r.recurring_rule_id,
    importBatchId: r.import_batch_id,
    dedupHash: r.dedup_hash,
  };
}

/** Todos los movimientos visibles (escala personal: miles de filas). Paginado para superar el límite de PostgREST. */
export const getAllTransactions = cache(async (): Promise<Transaction[]> => {
  const supabase = await createClient();
  const out: Transaction[] = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("transactions")
      .select(TXN_COLUMNS)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []).map(toTxn));
    if (!data || data.length < PAGE) break;
  }
  return out;
});

export async function getTransaction(id: string): Promise<Transaction | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("transactions").select(TXN_COLUMNS).eq("id", id).maybeSingle();
  return data ? toTxn(data) : null;
}

export const getRecurring = cache(async (): Promise<Recurring[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recurring_rules")
    .select("id, account_id, member_id, type, amount, category_id, description, frequency, start_date, end_date, day_of_month, second_day, certainty, active")
    .order("created_at");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    accountId: r.account_id,
    memberId: r.member_id,
    type: r.type as Recurring["type"],
    amount: parseCents(r.amount),
    categoryId: r.category_id,
    description: r.description,
    frequency: r.frequency as Frequency,
    startDate: r.start_date,
    endDate: r.end_date,
    dayOfMonth: r.day_of_month,
    secondDay: r.second_day,
    certainty: r.certainty as Recurring["certainty"],
    active: r.active,
  }));
});

/** Cuentas dentro del alcance: "yo" = las mías (privadas o compartidas); "hogar" = todas las visibles. */
export function accountsInScope(accounts: Account[], scope: Scope, ctx: HouseholdContext): Account[] {
  return scope === "hogar" ? accounts : accounts.filter((a) => a.ownerMemberId === ctx.member.id);
}
