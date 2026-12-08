/**
 * Saldos, patrimonio y liquidez. Ver docs/BUSINESS_RULES.md §2 y §5.
 * Convención: `amount` de un movimiento = flujo entrante a la cuenta (gasto negativo).
 */
import { addMonths, compareDates, daysInMonth, parseIsoDate, toIsoDate, withDayOfMonth, type IsoDate } from "./dates";
import type { Cents } from "./money";

export const ACCOUNT_TYPES = [
  "checking",
  "savings",
  "cash",
  "investment",
  "asset",
  "credit_card",
  "loan",
  "other_liability",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const LIABILITY_TYPES: readonly AccountType[] = ["credit_card", "loan", "other_liability"];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: "Débito / cheques",
  savings: "Ahorro",
  cash: "Efectivo",
  investment: "Inversión",
  asset: "Activo (auto, inmueble…)",
  credit_card: "Tarjeta de crédito",
  loan: "Préstamo",
  other_liability: "Otra deuda",
};

/** Liquidez por defecto al crear la cuenta (el usuario puede cambiarla; p. ej. Cetes a plazo = no líquida). */
export const DEFAULT_LIQUID: Record<AccountType, boolean> = {
  checking: true,
  savings: true,
  cash: true,
  investment: false,
  asset: false,
  credit_card: false,
  loan: false,
  other_liability: false,
};

export function isLiability(type: AccountType): boolean {
  return LIABILITY_TYPES.includes(type);
}

export type AccountInput = {
  id: string;
  type: AccountType;
  isLiquid: boolean;
  /** Activo: saldo inicial. Pasivo: deuda inicial (positiva = debes). */
  openingBalance: Cents;
  openingDate: IsoDate;
  archived?: boolean;
};

export type TxnInput = {
  accountId: string;
  date: IsoDate;
  amount: Cents;
};

/**
 * Saldo "natural" de la cuenta a una fecha (inclusive):
 *   activo → dinero que tienes; pasivo → lo que debes (positivo).
 * Los movimientos anteriores a la fecha de apertura no cuentan: ya están en el saldo inicial.
 */
export function accountBalance(account: AccountInput, txns: readonly TxnInput[], asOf?: IsoDate): Cents {
  let flow = 0;
  for (const t of txns) {
    if (t.accountId !== account.id) continue;
    if (compareDates(t.date, account.openingDate) < 0) continue;
    if (asOf && compareDates(t.date, asOf) > 0) continue;
    flow += t.amount;
  }
  if (asOf && compareDates(asOf, account.openingDate) < 0) return 0;
  return isLiability(account.type) ? account.openingBalance - flow : account.openingBalance + flow;
}

export type BalanceSheet = {
  assets: Cents;
  liabilities: Cents;
  netWorth: Cents;
  /** Suma de cuentas de activo marcadas como líquidas. */
  liquid: Cents;
  byAccount: Record<string, Cents>;
};

export function balanceSheet(accounts: readonly AccountInput[], txns: readonly TxnInput[], asOf?: IsoDate): BalanceSheet {
  let assets = 0;
  let liabilities = 0;
  let liquid = 0;
  const byAccount: Record<string, Cents> = {};
  for (const a of accounts) {
    const bal = accountBalance(a, txns, asOf);
    byAccount[a.id] = bal;
    if (isLiability(a.type)) {
      liabilities += bal;
    } else {
      assets += bal;
      if (a.isLiquid) liquid += bal;
    }
  }
  return { assets, liabilities, netWorth: assets - liabilities, liquid, byAccount };
}

/** Patrimonio al cierre de cada uno de los últimos `months` meses (el mes en curso, hasta `today`). */
export function netWorthHistory(
  accounts: readonly AccountInput[],
  txns: readonly TxnInput[],
  today: IsoDate,
  months = 12,
): { month: string; netWorth: Cents; assets: Cents; liabilities: Cents }[] {
  const points = [];
  for (let i = months - 1; i >= 0; i--) {
    const { y, m } = parseIsoDate(addMonths(withDayOfMonth(today, 1), -i));
    const asOf = i === 0 ? today : toIsoDate(y, m, daysInMonth(y, m));
    const sheet = balanceSheet(accounts, txns, asOf);
    points.push({ month: asOf.slice(0, 7), netWorth: sheet.netWorth, assets: sheet.assets, liabilities: sheet.liabilities });
  }
  return points;
}

/**
 * Movimiento de ajuste para conciliar con el saldo real del banco.
 * Devuelve el `amount` (flujo entrante) a registrar, o 0 si ya cuadra.
 */
export function reconciliationAdjustment(type: AccountType, currentBalance: Cents, bankBalance: Cents): Cents {
  const diff = bankBalance - currentBalance;
  return isLiability(type) ? -diff : diff;
}
