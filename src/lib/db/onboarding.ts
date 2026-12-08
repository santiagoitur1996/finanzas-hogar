import "server-only";
import { cookies } from "next/headers";
import { requireHousehold } from "@/lib/auth";
import { getCardViews } from "@/lib/db/cards";
import { getAccounts, getRecurring } from "@/lib/db/finance";
import { getGoalViews } from "@/lib/db/goals";
import { isLiability } from "@/lib/finance/accounts";

export const SKIP_COOKIE = "onboarding_skip";
export const HIDE_COOKIE = "onboarding_hidden";

export type OnboardingStep = {
  key: string;
  title: string;
  body: string;
  href: string;
  cta: string;
  done: boolean;
  skipped: boolean;
  /** Se puede marcar como "no aplica". */
  skippable: boolean;
};

/**
 * Pasos de la configuración inicial (docs/UX.md §4): cada uno se detecta con los datos reales; los que no aplican
 * se pueden saltar (cookie) y retomar después. Ninguno inventa datos.
 */
export async function getOnboarding() {
  const ctx = await requireHousehold();
  const [accounts, rules, cards, goals, store] = await Promise.all([getAccounts(), getRecurring(), getCardViews(), getGoalViews(), cookies()]);
  const skipped = new Set((store.get(SKIP_COOKIE)?.value ?? "").split(",").filter(Boolean));
  const hidden = store.get(HIDE_COOKIE)?.value === "1";

  const mine = accounts.filter((a) => a.isMine && !a.archived);
  const myCards = cards.filter((c) => c.account.isMine && !c.account.archived);
  const myRules = rules.filter((r) => r.memberId === ctx.member.id);
  const honeymoon = goals.find((g) => g.goal.type === "honeymoon" && !g.goal.archived);
  const isOwner = ctx.member.role === "owner";

  const raw: Omit<OnboardingStep, "skipped">[] = [
    {
      key: "cuentas",
      title: "Cuentas y saldos",
      body: "Débito, ahorro, efectivo e inversiones con su saldo de hoy. Marca como privadas las que tu pareja no debe ver.",
      href: "/cuentas/nueva",
      cta: "Agregar cuenta",
      done: mine.some((a) => !isLiability(a.type)),
      skippable: false,
    },
    {
      key: "tarjetas",
      title: "Tarjetas de crédito",
      body: "Saldo, línea, día de corte y días para pagar. Solo los últimos 4 dígitos; nunca el número completo ni el CVV.",
      href: myCards.length > 0 ? `/tarjetas/${myCards.find((c) => !c.details)?.account.id ?? myCards[0].account.id}` : "/cuentas/nueva?tipo=credit_card",
      cta: myCards.length > 0 ? "Configurar tarjeta" : "Agregar tarjeta",
      done: myCards.length > 0 && myCards.every((c) => c.details),
      skippable: myCards.length === 0,
    },
    {
      key: "msi",
      title: "Compras a meses vigentes",
      body: "Las que ya venías pagando: con cuántas mensualidades van pagadas se calcula lo que falta.",
      href: myCards[0] ? `/tarjetas/${myCards[0].account.id}` : "/tarjetas",
      cta: "Registrar MSI",
      done: myCards.some((c) => c.plans.length > 0),
      skippable: true,
    },
    {
      key: "ingresos",
      title: "Ingresos",
      body: "Nómina u otros ingresos fijos. Solo los confirmados cuentan para Safe to Spend.",
      href: "/movimientos/recurrentes/nueva?tipo=income",
      cta: "Registrar ingreso",
      done: myRules.some((r) => r.type === "income"),
      skippable: false,
    },
    {
      key: "fijos",
      title: "Gastos fijos",
      body: "Renta, servicios, suscripciones, colegiaturas: lo que Safe to Spend debe proteger.",
      href: "/movimientos/recurrentes/nueva?tipo=expense",
      cta: "Registrar gasto fijo",
      done: myRules.some((r) => r.type === "expense"),
      skippable: true,
    },
    {
      key: "luna",
      title: "Meta de luna de miel",
      body: "Tope, fecha y prioridad. Después agregas las partidas del viaje.",
      href: "/luna-de-miel",
      cta: honeymoon ? "Ver meta" : "Configurar meta",
      done: Boolean(honeymoon),
      skippable: false,
    },
    {
      key: "ahorrado",
      title: "Lo que ya tienen ahorrado y su aportación",
      body: "Aparta lo ahorrado dentro de tus cuentas y define cuánto aportará cada quien por periodo.",
      href: "/luna-de-miel",
      cta: "Apartar",
      done: Boolean(honeymoon && (honeymoon.allocations.some((a) => a.memberId === ctx.member.id) || honeymoon.plans.some((p) => p.memberId === ctx.member.id))),
      skippable: true,
    },
    {
      key: "colchon",
      title: "Colchón de seguridad",
      body: isOwner ? "Lo mínimo que Safe to Spend debe dejar siempre libre (por defecto $3,000)." : "Lo configura quien creó el hogar, en Ajustes.",
      href: "/ajustes",
      cta: "Ajustar colchón",
      done: ctx.household.settings.settings_reviewed === true,
      skippable: true,
    },
    {
      key: "pareja",
      title: "Invitar a tu pareja",
      body: "Cada quien registra lo suyo; las metas compartidas se ven juntas.",
      href: "/ajustes",
      cta: "Invitar",
      done: ctx.members.length >= 2,
      skippable: true,
    },
  ];
  const steps: OnboardingStep[] = raw.map((s) => ({ ...s, skipped: !s.done && s.skippable && skipped.has(s.key) }));
  const resolved = steps.filter((s) => s.done || s.skipped).length;
  return { steps, resolved, total: steps.length, complete: resolved === steps.length, hidden, next: steps.find((s) => !s.done && !s.skipped) ?? null };
}
