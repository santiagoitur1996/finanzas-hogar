import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { accountBalance } from "@/lib/finance/accounts";
import { cardAlerts, cardStatus, type Alert, type CardInfo, type CardStatus, type Statement } from "@/lib/finance/cards";
import { todayIso } from "@/lib/finance/dates";
import { parseCents, type Cents } from "@/lib/finance/money";
import { planStatus, type Installment, type MsiPlan, type PlanStatus } from "@/lib/finance/msi";
import { getAccounts, getAllTransactions, type Account } from "./finance";

export type CardDetails = {
  accountId: string;
  last4: string | null;
  creditLimit: Cents;
  statementDay: number;
  paymentDueDays: number;
  annualFee: Cents | null;
  annualFeeMonth: number | null;
  interestRateBp: number | null;
  benefits: string | null;
};

export type StoredStatement = Statement & { id: string; accountId: string };
export type StoredPlan = MsiPlan & { merchant: string | null; purchaseTransactionId: string | null };

export const getCardDetails = cache(async (): Promise<CardDetails[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("credit_card_details")
    .select("account_id, last4, credit_limit, statement_day, payment_due_days, annual_fee, annual_fee_month, interest_rate_bp, benefits");
  if (error) throw error;
  return (data ?? []).map((r) => ({
    accountId: r.account_id,
    last4: r.last4,
    creditLimit: parseCents(r.credit_limit),
    statementDay: r.statement_day,
    paymentDueDays: r.payment_due_days,
    annualFee: r.annual_fee == null ? null : parseCents(r.annual_fee),
    annualFeeMonth: r.annual_fee_month,
    interestRateBp: r.interest_rate_bp,
    benefits: r.benefits,
  }));
});

export const getStatements = cache(async (): Promise<StoredStatement[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("card_statements")
    .select("id, account_id, closing_date, due_date, statement_balance, no_interest_payment, minimum_payment")
    .order("closing_date", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    accountId: r.account_id,
    closingDate: r.closing_date,
    dueDate: r.due_date,
    statementBalance: parseCents(r.statement_balance),
    noInterestPayment: parseCents(r.no_interest_payment),
    minimumPayment: r.minimum_payment == null ? null : parseCents(r.minimum_payment),
  }));
});

export const getPlans = cache(async (): Promise<StoredPlan[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("installment_plans")
    .select("id, card_account_id, purchase_transaction_id, merchant, concept, original_amount, purchase_date, months, first_closing_date, closed_at")
    .order("purchase_date", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    cardId: r.card_account_id,
    purchaseTransactionId: r.purchase_transaction_id,
    merchant: r.merchant,
    concept: r.concept,
    originalAmount: parseCents(r.original_amount),
    purchaseDate: r.purchase_date,
    months: r.months,
    firstClosingDate: r.first_closing_date,
    closedAt: r.closed_at,
  }));
});

export type CardView = {
  account: Account;
  details: CardDetails | null;
  info: CardInfo | null;
  status: CardStatus | null;
  plans: PlanStatus[];
  installments: Installment[];
  statements: StoredStatement[];
  alerts: Alert[];
  /** Deuda según el motor de cuentas (disponible aunque falte configurar la tarjeta). */
  debt: Cents;
};

/** Estado de todas las tarjetas visibles: deuda, pago para no generar intereses, MSI y alertas. */
export const getCardViews = cache(async (): Promise<CardView[]> => {
  const [accounts, txns, details, statements, plans] = await Promise.all([getAccounts(), getAllTransactions(), getCardDetails(), getStatements(), getPlans()]);
  const today = todayIso();
  return accounts
    .filter((a) => a.type === "credit_card")
    .map((account) => {
      const d = details.find((x) => x.accountId === account.id) ?? null;
      const own = statements.filter((s) => s.accountId === account.id);
      const debt = accountBalance(account, txns);
      if (!d) return { account, details: null, info: null, status: null, plans: [], installments: [], statements: own, alerts: [], debt };

      const info: CardInfo = {
        id: account.id,
        name: account.name,
        statementDay: d.statementDay,
        paymentDueDays: d.paymentDueDays,
        creditLimit: d.creditLimit,
        annualFee: d.annualFee,
        annualFeeMonth: d.annualFeeMonth,
        openingDate: account.openingDate,
      };
      const cardPlans = plans.filter((p) => p.cardId === account.id).map((p) => planStatus(p, info, today));
      const installments = cardPlans.flatMap((p) => p.installments);
      const flows = txns.filter((t) => t.accountId === account.id && t.date >= account.openingDate).map((t) => ({ date: t.date, amount: t.amount }));
      const status = cardStatus({ card: info, debtAt: (date) => accountBalance(account, txns, date), flows, installments, statements: own, today });
      return {
        account,
        details: d,
        info,
        status,
        plans: cardPlans,
        installments,
        statements: own,
        alerts: account.archived ? [] : cardAlerts(info, status, today),
        debt,
      };
    });
});
