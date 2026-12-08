/**
 * Alertas del hogar: combina tarjetas, Safe to Spend, metas, luna de miel e ingreso comprometido.
 * Solo describen hechos calculados por el motor y sugieren dónde actuar; nunca mueven dinero.
 */
import type { Alert } from "./cards";
import { daysBetween, type IsoDate } from "./dates";
import { formatMoney, type Cents } from "./money";
import type { Risk } from "./goals";
import type { StsResult } from "./sts";
import type { Checkpoint } from "./trip";
import { shortDate } from "../format";

export type { Alert };

export const ALERT_ORDER: Alert["level"][] = ["critical", "warning", "info", "good"];

export type GoalAlertInput = { name: string; href: string; risk: Risk; coverageBp: number | null; requiredMonthly: Cents };

export type TripAlertInput = {
  name: string;
  href: string;
  cost: Cents;
  cap: Cents;
  checkpoints: readonly Checkpoint[];
};

const fmt = (c: Cents) => formatMoney(c, "MXN");
const pct = (bp: number) => `${Math.round(bp / 100)} %`;

export function financialAlerts(input: {
  today: IsoDate;
  sts: StsResult;
  hasIncome: boolean;
  goals: readonly GoalAlertInput[];
  trip: TripAlertInput | null;
  committedIncomeBp: number | null;
  cardAlerts: readonly Alert[];
}): Alert[] {
  const out: Alert[] = [];
  const { sts, today } = input;

  if (sts.sts < 0) {
    out.push({
      level: "critical",
      title: `Déficit de ${fmt(-sts.sts)}`,
      detail: `El ${shortDate(sts.minDate)} tu saldo libre no alcanzaría a cubrir tus pagos y el colchón. Revisa las acciones sugeridas.`,
      href: "/calendario",
    });
  }

  out.push(...input.cardAlerts);

  if (input.trip) {
    const t = input.trip;
    if (t.cost > t.cap) {
      out.push({ level: "warning", title: `${t.name}: costo proyectado arriba del tope`, detail: `${fmt(t.cost)} contra un tope de ${fmt(t.cap)} (${fmt(t.cost - t.cap)} de más).`, href: t.href });
    }
    const gap = t.checkpoints.find((c) => !c.funded);
    if (gap) {
      const days = daysBetween(today, gap.date);
      if (days <= 60) {
        const what = gap.items.map((i) => i.item.supplier || i.item.destination).filter(Boolean).slice(0, 2).join(", ");
        out.push({
          level: days <= 30 ? "critical" : "warning",
          title: `${t.name}: faltan ${fmt(gap.shortfall)} para el pago del ${shortDate(gap.date)}`,
          detail: `${what ? `${what}. ` : ""}Tu apartado aún no cubre lo que vence ${days <= 0 ? "ya" : `en ${days} día${days === 1 ? "" : "s"}`}.`,
          href: t.href,
        });
      }
    }
  }

  for (const g of input.goals) {
    if (g.risk === "high") {
      out.push({
        level: "warning",
        title: `${g.name}: riesgo alto`,
        detail: g.coverageBp === null ? "Sin ritmo de ahorro registrado." : `Tu capacidad cubre ${pct(g.coverageBp)} de los ${fmt(g.requiredMonthly)}/mes que necesitas.`,
        href: g.href,
      });
    } else if (g.risk === "medium") {
      out.push({ level: "info", title: `${g.name}: ritmo justo`, detail: `Cobertura ${pct(g.coverageBp ?? 0)}: cualquier imprevisto te retrasa.`, href: g.href });
    }
  }

  if (input.committedIncomeBp !== null && input.committedIncomeBp >= 6000) {
    out.push({
      level: input.committedIncomeBp >= 8000 ? "critical" : "warning",
      title: `${pct(input.committedIncomeBp)} de tu ingreso ya está comprometido`,
      detail: "Gastos fijos + mensualidades MSI. Evita nuevas compras a meses hasta que se liberen.",
      href: "/msi",
    });
  }

  if (!input.hasIncome) {
    out.push({ level: "info", title: "Registra tu ingreso", detail: "Sin ingresos confirmados, Safe to Spend solo usa tu saldo actual.", href: "/movimientos/recurrentes/nueva" });
  }

  return sortAlerts(out);
}

/** Ordena por severidad, estable dentro de cada nivel. */
export function sortAlerts(alerts: readonly Alert[]): Alert[] {
  return alerts
    .map((a, i) => ({ a, i }))
    .sort((x, y) => ALERT_ORDER.indexOf(x.a.level) - ALERT_ORDER.indexOf(y.a.level) || x.i - y.i)
    .map((x) => x.a);
}
