import type { Metadata } from "next";
import Link from "next/link";
import { MsiCommitmentChart } from "@/components/charts/msi-commitment-chart";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCardViews } from "@/lib/db/cards";
import { getRecurring } from "@/lib/db/finance";
import { monthKey, todayIso } from "@/lib/finance/dates";
import { sum } from "@/lib/finance/money";
import { commitmentsByMonth, committedIncomeBp, liberationCurve } from "@/lib/finance/msi";
import { monthlyEquivalent } from "@/lib/finance/recurrence";
import { monthLabel, percentFromBp } from "@/lib/format";
import { ExistingMsiForm } from "../tarjetas/card-forms";
import { PlanItem } from "../tarjetas/plan-item";

export const metadata: Metadata = { title: "Meses sin intereses" };

export default async function MsiPage() {
  const [views, rules] = await Promise.all([getCardViews(), getRecurring()]);
  const today = todayIso();
  const configured = views.filter((v) => v.status && !v.account.archived);
  const plans = configured.flatMap((v) => v.plans.map((p) => ({ p, card: v.account.name })));
  const active = plans.filter(({ p }) => !p.finished);
  const installments = configured.flatMap((v) => v.installments);

  const byMonth = commitmentsByMonth(installments, monthKey(today), 12);
  const curve = liberationCurve(byMonth);
  const thisMonth = byMonth[0]?.amount ?? 0;
  const pending = sum(active.map(({ p }) => p.pendingAmount));
  const lastMonth = [...byMonth].reverse().find((m) => m.amount > 0);
  // Primer mes con una baja relevante respecto del actual.
  const firstRelief = curve.find((m) => m.freed > 0);

  const activeRules = rules.filter((r) => r.active);
  const income = sum(activeRules.filter((r) => r.type === "income" && r.certainty === "confirmed").map(monthlyEquivalent));
  const fixed = sum(activeRules.filter((r) => r.type === "expense").map(monthlyEquivalent));
  const committedBp = committedIncomeBp(thisMonth, fixed, income);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Meses sin intereses"
        subtitle="Compromisos"
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/msi/simulador">Simular una compra</Link>
          </Button>
        }
      />

      {configured.length === 0 ? (
        <EmptyState
          title="Configura una tarjeta primero"
          body="Los MSI dependen del día de corte de la tarjeta: con él calculamos cuándo se cobra cada mensualidad."
          action={
            <Button asChild>
              <Link href="/tarjetas">Ir a tarjetas</Link>
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Mensualidades de {monthLabel(monthKey(today)).toLowerCase()}</p>
                <Money cents={thisMonth} className="text-2xl font-semibold" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Saldo MSI pendiente</p>
                <Money cents={pending} className="text-2xl font-semibold" />
                <p className="text-xs text-muted-foreground">
                  {active.length} plan{active.length === 1 ? "" : "es"} activo{active.length === 1 ? "" : "s"} · ya incluido en la deuda de tus tarjetas
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Ingreso comprometido (fijos + MSI)</p>
                {committedBp == null ? (
                  <>
                    <p className="text-2xl font-semibold text-muted-foreground/50">—</p>
                    <Link href="/movimientos/recurrentes/nueva" className="text-xs underline underline-offset-4">
                      Registra tu nómina confirmada para calcularlo
                    </Link>
                  </>
                ) : (
                  <>
                    <p className="text-2xl font-semibold tabular">{percentFromBp(committedBp)}</p>
                    <p className="text-xs text-muted-foreground">
                      MSI <Money cents={thisMonth} /> + fijos <Money cents={fixed} /> de <Money cents={income} />
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </section>

          {installments.some((i) => i.dueDate >= today) && (
            <Card>
              <CardHeader>
                <CardTitle>Mensualidades por mes de pago</CardTitle>
                <p className="text-sm">
                  {firstRelief ? (
                    <>
                      En {monthLabel(firstRelief.month).toLowerCase()} liberas <Money cents={firstRelief.freed} className="font-semibold" /> al mes
                    </>
                  ) : (
                    "Sin cambios en los próximos meses"
                  )}
                  {lastMonth && (
                    <span className="text-muted-foreground"> · último pago MSI en {monthLabel(lastMonth.month).toLowerCase()}</span>
                  )}
                </p>
              </CardHeader>
              <CardContent>
                <MsiCommitmentChart data={byMonth} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Planes</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin MSI. Registra compras nuevas a meses desde{" "}
                  <Link href="/movimientos/nuevo" className="underline underline-offset-4">
                    Registrar
                  </Link>{" "}
                  (gasto con tarjeta → «A meses sin intereses»).
                </p>
              ) : (
                <ul className="-mx-4 divide-y divide-border/60">
                  {[...active, ...plans.filter(({ p }) => p.finished)].map(({ p, card }) => (
                    <PlanItem key={p.plan.id} status={p} cardName={card} today={today} canEdit />
                  ))}
                </ul>
              )}
              <details className="rounded-xl border border-border p-4">
                <summary className="cursor-pointer text-sm font-medium">Agregar un MSI que ya tenías</summary>
                <p className="mt-2 text-sm text-muted-foreground">
                  Para compras anteriores al saldo inicial de la tarjeta: ya están en la deuda, solo registramos el calendario.
                </p>
                <div className="mt-3">
                  <ExistingMsiForm cards={configured.map((v) => ({ id: v.account.id, name: v.account.name }))} />
                </div>
              </details>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
