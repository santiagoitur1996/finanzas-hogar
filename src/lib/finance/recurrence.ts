/**
 * Ocurrencias de reglas recurrentes (nómina quincenal, renta mensual, anualidades…).
 * Base del calendario, Safe to Spend y proyecciones.
 */
import { addDays, addMonths, compareDates, daysBetween, parseIsoDate, toIsoDate, daysInMonth, type IsoDate } from "./dates";
import type { Cents } from "./money";

export const FREQUENCIES = ["weekly", "biweekly", "semimonthly", "monthly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: "Semanal",
  biweekly: "Cada 14 días",
  semimonthly: "Quincenal (2 días fijos)",
  monthly: "Mensual",
  yearly: "Anual",
};

export type RecurringRule = {
  id: string;
  type: "income" | "expense";
  amount: Cents; // magnitud positiva
  frequency: Frequency;
  startDate: IsoDate;
  endDate?: IsoDate | null;
  /** monthly/yearly: día del mes (acotado a fin de mes). semimonthly: primer día. */
  dayOfMonth?: number | null;
  /** semimonthly: segundo día (31 = último día del mes). */
  secondDay?: number | null;
  certainty: "confirmed" | "expected";
};

export type Occurrence = { ruleId: string; date: IsoDate; amount: Cents; type: "income" | "expense"; certainty: RecurringRule["certainty"] };

function clampDay(y: number, m: number, day: number): IsoDate {
  return toIsoDate(y, m, Math.min(day, daysInMonth(y, m)));
}

/** Ocurrencias en [from, to] (inclusive), en orden. */
export function occurrences(rule: RecurringRule, from: IsoDate, to: IsoDate): Occurrence[] {
  const lo = compareDates(from, rule.startDate) > 0 ? from : rule.startDate;
  const hi = rule.endDate && compareDates(rule.endDate, to) < 0 ? rule.endDate : to;
  if (compareDates(lo, hi) > 0) return [];

  const dates: IsoDate[] = [];
  const push = (d: IsoDate) => {
    if (compareDates(d, lo) >= 0 && compareDates(d, hi) <= 0 && compareDates(d, rule.startDate) >= 0) dates.push(d);
  };

  switch (rule.frequency) {
    case "weekly":
    case "biweekly": {
      const step = rule.frequency === "weekly" ? 7 : 14;
      const offset = Math.max(0, daysBetween(rule.startDate, lo));
      let d = addDays(rule.startDate, Math.ceil(offset / step) * step);
      while (compareDates(d, hi) <= 0) {
        push(d);
        d = addDays(d, step);
      }
      break;
    }
    case "semimonthly":
    case "monthly": {
      const start = parseIsoDate(lo);
      const days =
        rule.frequency === "semimonthly"
          ? [rule.dayOfMonth ?? 15, rule.secondDay ?? 31]
          : [rule.dayOfMonth ?? parseIsoDate(rule.startDate).d];
      let cursor = toIsoDate(start.y, start.m, 1);
      while (compareDates(cursor, hi) <= 0) {
        const { y, m } = parseIsoDate(cursor);
        for (const day of days) push(clampDay(y, m, day));
        cursor = addMonths(cursor, 1);
      }
      break;
    }
    case "yearly": {
      const s = parseIsoDate(rule.startDate);
      const day = rule.dayOfMonth ?? s.d;
      for (let y = parseIsoDate(lo).y; y <= parseIsoDate(hi).y; y++) push(clampDay(y, s.m, day));
      break;
    }
  }

  return dates.map((date) => ({ ruleId: rule.id, date, amount: rule.amount, type: rule.type, certainty: rule.certainty }));
}

/** Equivalente mensual de una regla (para "gastos fijos del mes" y % comprometido). */
export function monthlyEquivalent(rule: Pick<RecurringRule, "amount" | "frequency">): Cents {
  switch (rule.frequency) {
    case "weekly":
      return Math.round((rule.amount * 52) / 12);
    case "biweekly":
      return Math.round((rule.amount * 26) / 12);
    case "semimonthly":
      return rule.amount * 2;
    case "monthly":
      return rule.amount;
    case "yearly":
      return Math.round(rule.amount / 12);
  }
}
