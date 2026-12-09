/**
 * Recomendaciones de la quincena. Ver docs/BUSINESS_RULES.md §13.
 * Acciones concretas con montos, calculadas por el motor. Sugieren; nunca mueven dinero.
 */
import type { Alert } from "./cards";
import type { Risk } from "./goals";
import { formatMoney, sum, type Cents } from "./money";
import type { QuincenaPlan } from "./paycycle";
import { shortDate } from "../format";

export type Advice = Alert;

const fmt = (c: Cents) => formatMoney(c, "MXN");
const ORDER: Advice["level"][] = ["critical", "warning", "info", "good"];

export type AdviceGoal = {
  name: string;
  href: string;
  risk: Risk;
  /** Lo que falta por mes para llegar a tiempo. */
  requiredMonthly: Cents;
  /** Ahorro fijo de este periodo para esa meta (planes de aportación de ambos miembros). */
  savingsThisPeriod: Cents;
  /** Ingresos esperados (comisiones) aún pendientes con esta meta como destino. */
  earmarkedPending?: Cents;
};

export function quincenaAdvice(input: {
  /** null: el miembro aún no configura su plan de quincena. */
  plan: QuincenaPlan | null;
  mainGoal: AdviceGoal | null;
  overdueExpected: readonly { description: string; amount: Cents; expectedDate: string }[];
  /** Siguiente ocurrencia de una regla de ingreso confirmada después de este periodo (p. ej. la nómina empieza el 15). */
  nextIncomeDate?: string | null;
}): Advice[] {
  const { plan, mainGoal } = input;
  const out: Advice[] = [];

  if (!plan) {
    out.push({
      level: "info",
      title: "Arma tu plan de quincena",
      detail: "Define tus días de pago y tu tope de salidas para saber cada quincena cuánto puedes gastar y cuánto apartar.",
      href: "/quincena",
    });
  } else if (plan.status === "no_income" && input.nextIncomeDate) {
    out.push({
      level: "info",
      title: `Tu plan arranca el ${shortDate(input.nextIncomeDate)}`,
      detail: "Esta quincena no tiene ingresos registrados: el dinero que ya tenías está en tus saldos iniciales. Desde tu siguiente nómina verás el reparto completo.",
      href: "/quincena",
    });
  } else if (plan.status === "no_income") {
    out.push({
      level: "warning",
      title: "Registra tu nómina",
      detail: "Agrega tu ingreso como regla recurrente quincenal (Confirmado) para repartir tu quincena.",
      href: "/movimientos/recurrentes/nueva",
    });
  } else {
    const { available, discretionaryLimit, margin, carryover, funds, balanceAfter } = plan;
    if (available < 0 && funds >= 0) {
      // El ingreso de la quincena no alcanza, pero el saldo libre sí.
      out.push({
        level: "warning",
        title: `Esta quincena usas ${fmt(-available)} de tu saldo`,
        detail:
          `Tus pagos y ahorro superan el ingreso de la quincena; tu saldo libre (${fmt(carryover)}) lo cubre` +
          (balanceAfter >= 0
            ? ` y con tus salidas completas te quedarían ${fmt(balanceAfter)}.`
            : `, pero no alcanza para todo tu tope: baja tus salidas a ${fmt(funds)}.`),
        href: "/quincena",
      });
    } else if (available < 0) {
      const short = -funds;
      out.push({
        level: "critical",
        title: carryover > 0 ? "Ni con tu saldo alcanza esta quincena" : "Tu quincena no cubre tus compromisos",
        detail:
          `Faltan ${fmt(short)} para fijos, tarjetas y ahorro, antes de cualquier salida` +
          (carryover > 0 ? `, aun usando tu saldo libre (${fmt(carryover)}).` : ".") +
          (plan.savings > 0 ? ` Si pausas el ahorro de esta quincena (${fmt(plan.savings)}) ${plan.savings >= short ? "se cubre" : `aún faltan ${fmt(short - plan.savings)}`}.` : ""),
        href: "/quincena",
      });
    } else if (margin < 0 && balanceAfter >= 0) {
      out.push({
        level: "info",
        title: "Completas tus salidas con tu saldo",
        detail: `Tu ingreso deja ${fmt(available)} para salidas; para tu tope de ${fmt(discretionaryLimit)} tomarías hasta ${fmt(-margin)} de tu saldo libre.`,
        href: "/quincena",
      });
    } else if (margin < 0) {
      out.push({
        level: "warning",
        title: `No alcanza para ${fmt(discretionaryLimit)} de salidas`,
        detail: `Después de fijos, tarjetas y ahorro te quedan ${fmt(funds)}${carryover > 0 ? " contando tu saldo libre" : ""}. Baja tus salidas a ${fmt(funds)} esta quincena${plan.savings > 0 ? ` o aparta ${fmt(-balanceAfter)} menos de ahorro` : ""}.`,
        href: "/quincena",
      });
    }

    // Salidas.
    if (plan.discretionaryBudget > 0 || plan.spent > 0) {
      const days = `${plan.period.daysLeft} ${plan.period.daysLeft === 1 ? "día" : "días"}`;
      if (plan.status === "over") {
        out.push({
          level: "critical",
          title: `Te pasaste ${fmt(-plan.remaining)} en salidas`,
          detail: "Lo que gastes de más sale de tu margen o de tu ahorro. Evita más salidas hasta tu siguiente quincena.",
          href: "/quincena",
        });
      } else if (plan.status === "watch") {
        out.push({
          level: "warning",
          title: `Llevas ${fmt(plan.spent)} de ${fmt(plan.discretionaryBudget)} en salidas`,
          detail: `Te quedan ${fmt(plan.remaining)} para ${days}: ${fmt(plan.dailyRemaining)} diarios.`,
          href: "/quincena",
        });
      } else {
        out.push({
          level: "good",
          title: `Salidas: te quedan ${fmt(plan.remaining)}`,
          detail: `Para ${days}: ${fmt(plan.dailyRemaining)} diarios sin salirte del plan.`,
          href: "/quincena",
        });
      }
    }

    // Margen positivo: sugerir a dónde mandarlo.
    if (margin > 0) {
      const behind = mainGoal && (mainGoal.risk === "medium" || mainGoal.risk === "high");
      out.push({
        level: behind ? "info" : "good",
        title: `Te sobran ${fmt(margin)} esta quincena`,
        detail: behind
          ? `Apártalos para ${mainGoal!.name}: va atrasada.`
          : "Después de fijos, tarjetas, ahorro y salidas. Súmalos a tu colchón o adelanta un MSI.",
        href: behind ? mainGoal!.href : "/metas",
      });
    }
  }

  // Ahorro fijo vs lo que pide la meta principal.
  if (mainGoal && mainGoal.risk !== "done" && mainGoal.requiredMonthly > 0) {
    const needed = Math.ceil(mainGoal.requiredMonthly / 2);
    const earmarked = mainGoal.earmarkedPending ?? 0;
    if (mainGoal.savingsThisPeriod < needed && earmarked > 0) {
      // Estrategia ahorro fijo + comisiones: decir cuánto deben aportar las comisiones.
      const gap = needed - mainGoal.savingsThisPeriod;
      out.push({
        level: "info",
        title: `Tus comisiones deben aportar ${fmt(gap * 2)} al mes a ${mainGoal.name}`,
        detail:
          `El ahorro fijo cubre ${fmt(mainGoal.savingsThisPeriod)} de ${fmt(needed)} por quincena. ` +
          `Tienes ${fmt(earmarked)} en comisiones esperadas para la meta: al marcarlas «Ya entró» se apartan solas.`,
        href: "/ingresos-esperados",
      });
    } else if (mainGoal.savingsThisPeriod === 0) {
      out.push({
        level: "warning",
        title: `Define tu ahorro fijo para ${mainGoal.name}`,
        detail: `Para llegar a tiempo hay que apartar ${fmt(needed)} por quincena (entre los dos).`,
        href: "/quincena",
      });
    } else if (mainGoal.savingsThisPeriod < needed) {
      out.push({
        level: "warning",
        title: `El ahorro para ${mainGoal.name} no alcanza`,
        detail: `Entre los dos apartan ${fmt(mainGoal.savingsThisPeriod)} esta quincena; hacen falta ${fmt(needed)} (${fmt(needed - mainGoal.savingsThisPeriod)} más).`,
        href: "/quincena",
      });
    }
  }

  // Comisiones que ya debieron entrar.
  if (input.overdueExpected.length > 0) {
    const first = input.overdueExpected[0];
    const more = input.overdueExpected.length - 1;
    out.push({
      level: "info",
      title: `¿Ya entró ${first.description}?`,
      detail:
        `Esperabas ${fmt(first.amount)} el ${shortDate(first.expectedDate)}. Márcala como recibida o cambia la fecha.` +
        (more > 0 ? ` Hay ${more} más pendientes (${fmt(sum(input.overdueExpected.slice(1).map((e) => e.amount)))}).` : ""),
      href: "/ingresos-esperados",
    });
  }

  return out.sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
}
