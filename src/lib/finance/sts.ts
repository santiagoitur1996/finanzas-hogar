/**
 * Flujo proyectado, Safe to Spend, desglose de liquidez y calendario. Ver docs/BUSINESS_RULES.md §5, §6.
 *
 * StS = mínimo del saldo proyectado (liquidez − apartados) en el horizonte − colchón.
 * Así una compra de hoy nunca deja sin fondos un pago que llega en tres semanas.
 */
import { addDays, compareDates, daysBetween, type IsoDate } from "./dates";
import { sum, type Cents } from "./money";
import { occurrences, type RecurringRule } from "./recurrence";

export type CashEventKind = "income" | "card" | "recurring" | "contribution" | "trip";

export type CashEvent = {
  date: IsoDate;
  /** Con signo: + entra, − sale. */
  amount: Cents;
  label: string;
  kind: CashEventKind;
  /** Para sugerencias de déficit. */
  goalId?: string;
  /** Informativo: no afecta el StS (p. ej. pagos a proveedores ya cubiertos por el apartado). */
  informational?: boolean;
};

export type ScheduledRule = RecurringRule & { label: string; accountId: string; goalId?: string };

/**
 * Ocurrencias de reglas recurrentes en (hoy, fin] y las de hoy que aún no se registran.
 * Solo ingresos confirmados: los esperados no cuentan para gastar.
 */
export function recurringEvents(rules: readonly ScheduledRule[], postedToday: ReadonlySet<string>, today: IsoDate, end: IsoDate, kind: CashEventKind = "recurring"): CashEvent[] {
  const out: CashEvent[] = [];
  for (const r of rules) {
    if (r.type === "income" && r.certainty !== "confirmed") continue;
    for (const o of occurrences(r, today, end)) {
      if (o.date === today && postedToday.has(r.id)) continue;
      out.push({ date: o.date, amount: r.type === "income" ? o.amount : -o.amount, label: r.label, kind: r.type === "income" ? "income" : kind, goalId: r.goalId });
    }
  }
  return out;
}

export type StsResult = {
  startBalance: Cents;
  horizonEnd: IsoDate;
  minBalance: Cents;
  minDate: IsoDate;
  sts: Cents;
  nextIncomeDate: IsoDate | null;
  daysToIncome: number;
  daily: Cents;
  weekly: Cents;
  /** Salidas entre hoy y el siguiente ingreso confirmado (o el horizonte). */
  committed: Cents;
  timeline: { date: IsoDate; balance: Cents }[];
};

export function safeToSpend(args: { startBalance: Cents; events: readonly CashEvent[]; buffer: Cents; horizonDays: number; today: IsoDate }): StsResult {
  const { startBalance, buffer, horizonDays, today } = args;
  const horizonEnd = addDays(today, horizonDays);
  const events = args.events
    .filter((e) => !e.informational && compareDates(e.date, today) >= 0 && compareDates(e.date, horizonEnd) <= 0)
    .sort((a, b) => compareDates(a.date, b.date));

  // Por día: primero salidas y luego entradas del mismo día sería optimista al revés; usamos el neto del día
  // pero evaluamos el mínimo después de las salidas (conservador: el ingreso puede llegar tarde en el día).
  const byDay = new Map<IsoDate, { out: Cents; in: Cents }>();
  for (const e of events) {
    const d = byDay.get(e.date) ?? { out: 0, in: 0 };
    if (e.amount < 0) d.out += e.amount;
    else d.in += e.amount;
    byDay.set(e.date, d);
  }
  let balance = startBalance;
  let minBalance = startBalance;
  let minDate = today;
  const timeline = [{ date: today, balance }];
  for (const date of [...byDay.keys()].sort(compareDates)) {
    const d = byDay.get(date)!;
    balance += d.out;
    if (balance < minBalance) {
      minBalance = balance;
      minDate = date;
    }
    balance += d.in;
    timeline.push({ date, balance });
  }

  const nextIncome = events.find((e) => e.kind === "income" && e.amount > 0 && compareDates(e.date, today) > 0);
  const nextIncomeDate = nextIncome?.date ?? null;
  const daysToIncome = Math.max(1, daysBetween(today, nextIncomeDate ?? horizonEnd));
  const sts = minBalance - buffer;
  const daily = sts > 0 ? Math.floor(sts / daysToIncome) : 0;
  const committed = -sum(events.filter((e) => e.amount < 0 && (!nextIncomeDate || compareDates(e.date, nextIncomeDate) < 0)).map((e) => e.amount));

  return {
    startBalance,
    horizonEnd,
    minBalance,
    minDate,
    sts,
    nextIncomeDate,
    daysToIncome,
    daily,
    weekly: sts > 0 ? Math.min(sts, daily * 7) : 0,
    committed,
    timeline,
  };
}

export type Liquidity = { liquid: Cents; emergency: Cents; allocated: Cents; committed: Cents; free: Cents };

/** Liquidez total = comprometido + fondo de emergencia + apartado a metas + libre disposición. */
export function liquidityBreakdown(liquid: Cents, emergency: Cents, allocated: Cents, committed: Cents): Liquidity {
  return { liquid, emergency, allocated, committed, free: liquid - emergency - allocated - committed };
}

export type DeficitAction = { text: string; impact: Cents };

/**
 * Acciones sugeridas ante un StS negativo, de la meta menos prioritaria a la más prioritaria.
 * El sistema sugiere; nunca mueve dinero.
 */
export function deficitActions(args: {
  deficit: Cents;
  events: readonly CashEvent[];
  minDate: IsoDate;
  goals: readonly { id: string; name: string; priority: number; allocatedInScope: Cents }[];
}): DeficitAction[] {
  const { deficit, events, minDate, goals } = args;
  if (deficit <= 0) return [];
  const byPriority = [...goals].sort((a, b) => b.priority - a.priority);
  const actions: DeficitAction[] = [];
  for (const g of byPriority) {
    const planned = -sum(events.filter((e) => e.kind === "contribution" && e.goalId === g.id && compareDates(e.date, minDate) <= 0).map((e) => e.amount));
    if (planned > 0) actions.push({ text: `Pausar la aportación a «${g.name}» hasta después del ${minDate}`, impact: planned });
  }
  for (const g of byPriority) {
    if (g.allocatedInScope > 0) {
      const amount = Math.min(g.allocatedInScope, deficit);
      actions.push({ text: `Liberar parte del apartado de «${g.name}» (tienes apartado ${fmt(g.allocatedInScope)})`, impact: amount });
    }
  }
  actions.push({ text: "Posponer un gasto no esencial o un pago programado que no tenga recargo", impact: 0 });
  return actions;
}

export type CalendarWeek = { start: IsoDate; events: CashEvent[]; outflow: Cents; inflow: Cents; heavy: boolean };

/** Agrupa por semana (lunes) y marca semanas de alta concentración de pagos (> 1.5 × promedio semanal). */
export function calendarWeeks(events: readonly CashEvent[], from: IsoDate, to: IsoDate): CalendarWeek[] {
  const monday = (d: IsoDate) => {
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 = domingo
    return addDays(d, -((dow + 6) % 7));
  };
  const weeks: CalendarWeek[] = [];
  for (let w = monday(from); compareDates(w, to) <= 0; w = addDays(w, 7)) {
    const end = addDays(w, 6);
    const evs = events
      .filter((e) => compareDates(e.date, w) >= 0 && compareDates(e.date, end) <= 0 && compareDates(e.date, from) >= 0 && compareDates(e.date, to) <= 0)
      .sort((a, b) => compareDates(a.date, b.date));
    weeks.push({
      start: w,
      events: evs,
      outflow: -sum(evs.filter((e) => e.amount < 0).map((e) => e.amount)),
      inflow: sum(evs.filter((e) => e.amount > 0).map((e) => e.amount)),
      heavy: false,
    });
  }
  const avg = weeks.length ? sum(weeks.map((w) => w.outflow)) / weeks.length : 0;
  for (const w of weeks) w.heavy = avg > 0 && w.outflow > avg * 1.5;
  return weeks;
}

function fmt(cents: Cents) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(cents / 100);
}
