/**
 * Luna de miel: partidas multimoneda. Ver docs/BUSINESS_RULES.md §8.
 * Lo pagado se valúa al tipo de cambio real de cada pago; lo pendiente, al de referencia vigente (o el de la cotización).
 */
import { compareDates, daysBetween, type IsoDate } from "./dates";
import { applyBasisPoints, convert, sum, type Cents, type Currency } from "./money";

export const TRIP_CATEGORIES = ["flight", "hotel", "safari", "activity", "transport", "food", "insurance", "visa", "other"] as const;
export type TripCategory = (typeof TRIP_CATEGORIES)[number];
export const TRIP_CATEGORY_LABELS: Record<TripCategory, string> = {
  flight: "Vuelo",
  hotel: "Hotel",
  safari: "Safari",
  activity: "Actividad",
  transport: "Transporte",
  food: "Comida",
  insurance: "Seguro",
  visa: "Visa",
  other: "Otro",
};
export const TRIP_STATUSES = ["estimated", "quoted", "booked", "paid"] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = { estimated: "Estimado", quoted: "Cotizado", booked: "Reservado", paid: "Pagado" };

export type TripItem = {
  id: string;
  destination: string;
  category: TripCategory;
  supplier: string | null;
  currency: Currency;
  /** Centavos en la moneda de la partida. */
  amount: Cents;
  /** MXN por unidad usado al cotizar (texto decimal, 8 decimales). */
  fxRate: string;
  status: TripStatus;
  paymentDueDate: IsoDate | null;
};

export type TripPayment = { itemId: string; date: IsoDate; amount: Cents; amountMxn: Cents };

export type ItemCost = {
  item: TripItem;
  paidCur: Cents;
  paidMxn: Cents;
  /** Marcada como pagada sin pagos registrados por el saldo (p. ej. la pagó un familiar): valuada al TC de la partida. */
  paidOutsideMxn: Cents;
  pendingCur: Cents;
  pendingMxn: Cents;
  rateUsed: string;
  rateSource: "reference" | "item";
};

export type TripCost = {
  items: ItemCost[];
  paidMxn: Cents;
  paidOutsideMxn: Cents;
  pendingMxn: Cents;
  /** % de contingencia sobre lo pendiente en moneda extranjera. */
  contingency: Cents;
  total: Cents;
};

export function tripCost(items: readonly TripItem[], payments: readonly TripPayment[], referenceRates: Partial<Record<Currency, string>>, contingencyBp: number): TripCost {
  const costs = items.map((item): ItemCost => {
    const own = payments.filter((p) => p.itemId === item.id);
    const paidCur = sum(own.map((p) => p.amount));
    const paidMxn = sum(own.map((p) => p.amountMxn));
    const remaining = Math.max(0, item.amount - paidCur);
    const ref = item.currency === "MXN" ? undefined : referenceRates[item.currency];
    const rateUsed = item.currency === "MXN" ? "1" : (ref ?? item.fxRate);
    const toMxn = (c: Cents, rate: string) => (item.currency === "MXN" ? c : convert(c, rate));
    if (item.status === "paid") {
      return { item, paidCur, paidMxn, paidOutsideMxn: toMxn(remaining, item.fxRate), pendingCur: 0, pendingMxn: 0, rateUsed, rateSource: ref ? "reference" : "item" };
    }
    return { item, paidCur, paidMxn, paidOutsideMxn: 0, pendingCur: remaining, pendingMxn: toMxn(remaining, rateUsed), rateUsed, rateSource: ref ? "reference" : "item" };
  });
  const paidMxn = sum(costs.map((c) => c.paidMxn));
  const paidOutsideMxn = sum(costs.map((c) => c.paidOutsideMxn));
  const pendingMxn = sum(costs.map((c) => c.pendingMxn));
  const contingency = applyBasisPoints(sum(costs.filter((c) => c.item.currency !== "MXN").map((c) => c.pendingMxn)), contingencyBp);
  return { items: costs, paidMxn, paidOutsideMxn, pendingMxn, contingency, total: paidMxn + paidOutsideMxn + pendingMxn + contingency };
}

export type Checkpoint = {
  date: IsoDate;
  items: ItemCost[];
  /** Pendiente acumulado hasta esta fecha (incluye contingencia proporcional de partidas en moneda extranjera). */
  cumulative: Cents;
  funded: boolean;
  shortfall: Cents;
  /** Aportación mensual necesaria para cubrir la falta antes de la fecha. */
  requiredMonthly: Cents;
};

/**
 * Calendario de necesidades: cada partida pendiente debe estar cubierta por el apartado antes de su fecha de pago.
 * Las partidas sin fecha se agrupan en la fecha límite de la meta.
 */
export function fundingCheckpoints(cost: TripCost, available: Cents, contingencyBp: number, goalDeadline: IsoDate, today: IsoDate): Checkpoint[] {
  const pending = cost.items.filter((c) => c.pendingMxn > 0);
  const byDate = new Map<IsoDate, ItemCost[]>();
  for (const c of pending) {
    const d = c.item.paymentDueDate ?? goalDeadline;
    byDate.set(d, [...(byDate.get(d) ?? []), c]);
  }
  let cumulative = 0;
  return [...byDate.keys()]
    .sort(compareDates)
    .map((date) => {
      const items = byDate.get(date)!;
      for (const c of items) cumulative += c.pendingMxn + (c.item.currency === "MXN" ? 0 : applyBasisPoints(c.pendingMxn, contingencyBp));
      const shortfall = Math.max(0, cumulative - available);
      const days = daysBetween(today, date);
      return {
        date,
        items,
        cumulative,
        funded: shortfall === 0,
        shortfall,
        requiredMonthly: shortfall === 0 ? 0 : days <= 0 ? shortfall : Math.ceil((shortfall * 3044) / (days * 100)),
      };
    });
}

/** Fecha límite efectiva: la primera fecha en que falta dinero (o la de la meta si todo está cubierto). */
export function effectiveDeadline(checkpoints: readonly Checkpoint[], goalDeadline: IsoDate): IsoDate {
  return checkpoints.find((c) => !c.funded)?.date ?? goalDeadline;
}
