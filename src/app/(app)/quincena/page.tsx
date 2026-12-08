import type { Metadata } from "next";
import Link from "next/link";
import { AlertList } from "@/components/alert-list";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { periodLabel, QuincenaBuckets, SalidasMeter } from "@/components/quincena-summary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DEFAULT_DISCRETIONARY, getQuincena } from "@/lib/db/paycycle";
import { isLiability } from "@/lib/finance/accounts";
import { formatCentsInput } from "@/components/money";
import { sum, type Cents } from "@/lib/finance/money";
import type { PlanLine } from "@/lib/finance/paycycle";
import { shortDate } from "@/lib/format";
import { ContributionPlanForm } from "../metas/goal-forms";
import { PayPlanForm, type CategoryOption } from "./forms";

export const metadata: Metadata = { title: "Mi quincena" };

function Lines({ title, lines, empty }: { title: string; lines: PlanLine[]; empty: string }) {
  const sorted = [...lines].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div className="grid gap-1">
      <h3 className="flex justify-between text-sm font-medium">
        {title} <Money cents={sum(lines.map((l) => l.amount))} />
      </h3>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid gap-0.5 text-sm">
          {sorted.map((l, i) => (
            <li key={`${l.label}-${l.date}-${i}`} className="flex justify-between gap-2 text-muted-foreground">
              <span className="min-w-0 truncate">
                {shortDate(l.date)} · {l.label}
              </span>
              <Money cents={l.amount} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function QuincenaPage() {
  const q = await getQuincena();
  const { plan, payPlan, lines, mainGoal } = q;

  const expenseCats = q.categories.filter((c) => c.kind === "expense" && !c.archived);
  const categoryOptions: CategoryOption[] = expenseCats
    .filter((c) => c.parentId === null)
    .map((c) => ({ id: c.id, name: c.name, children: expenseCats.filter((s) => s.parentId === c.id).map((s) => ({ id: s.id, name: s.name })) }));
  // Por omisión (sin plan): restaurantes, entretenimiento, compras y Uber, buscados por nombre en el catálogo.
  const defaultIds = expenseCats.filter((c) => DEFAULT_DISCRETIONARY.includes(c.name) && (c.parentId === null || c.name === "Uber y taxis")).map((c) => c.id);
  const initial = {
    payDay1: payPlan?.payDays.first ?? 15,
    payDay2: payPlan?.payDays.second ?? 31,
    discretionaryLimit: payPlan ? formatCentsInput(payPlan.discretionaryLimit) : "",
    categoryIds: payPlan?.categoryIds ?? defaultIds,
  };
  const savingAccounts = q.accounts.filter((a) => a.isLiquid && !isLiability(a.type)).map((a) => ({ id: a.id, name: a.name }));
  const neededPerPeriod: Cents | null = mainGoal && mainGoal.risk !== "done" && mainGoal.requiredMonthly > 0 ? Math.ceil(mainGoal.requiredMonthly / 2) : null;

  return (
    <div className="grid gap-6">
      <PageHeader title="Mi quincena" subtitle={`Quincena del ${shortDate(q.period.start)} al ${shortDate(q.period.end)} · siguiente pago ${shortDate(q.period.nextPay)}`} />

      {!plan ? (
        <Card>
          <CardHeader>
            <CardTitle>Arma tu plan de quincena</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              Cada quincena tu ingreso se reparte así: primero gastos fijos, luego pagos de tarjeta y MSI, luego tu ahorro fijo. Lo que queda es para
              salidas (con tu tope) y el resto es margen. Define tus días de pago, tu tope y qué categorías cuentan como salidas.
            </p>
            <PayPlanForm initial={initial} categories={categoryOptions} />
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Reparto · {periodLabel(plan)}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5">
              <QuincenaBuckets plan={plan} />
              <SalidasMeter plan={plan} />
            </CardContent>
          </Card>
        </>
      )}

      {q.advice.length > 0 && (
        <section className="grid gap-2" aria-labelledby="advice-title">
          <h2 id="advice-title" className="text-sm font-medium text-muted-foreground">
            Qué hacer esta quincena
          </h2>
          <AlertList alerts={q.advice} />
          <p className="text-xs text-muted-foreground">Recomendaciones calculadas con tus datos registrados. Brújula no mueve dinero: tú decides.</p>
        </section>
      )}

      {plan && (
        <Card>
          <CardHeader>
            <CardTitle>Detalle</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Lines
              title="Ingreso"
              lines={lines.incomes}
              empty="Sin nómina en esta quincena. Agrégala como regla recurrente quincenal (Confirmado) en una cuenta de débito."
            />
            {q.expectedPending > 0 && (
              <p className="text-sm text-muted-foreground">
                Además esperas <Money cents={q.expectedPending} /> en comisiones esta quincena. No cuentan hasta que las marques como recibidas en{" "}
                <Link href="/ingresos-esperados" className="underline">
                  Ingresos esperados
                </Link>
                .
              </p>
            )}
            <Lines title="Gastos fijos" lines={lines.fixed} empty="Sin gastos fijos de tus cuentas de débito en esta quincena." />
            <Lines title="Pagos de tarjeta y MSI" lines={lines.cards} empty="No vence ningún pago de tus tarjetas en esta quincena." />
            {q.cardSalidasDeducted > 0 && (
              <p className="text-sm text-muted-foreground">
                Se descontaron <Money cents={q.cardSalidasDeducted} /> de salidas pagadas con tarjeta: ya salieron de tu tope en su quincena.
              </p>
            )}
            <Lines title="Ahorro fijo" lines={lines.savings} empty="Aún no tienes ahorro fijo en esta quincena." />
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href="/movimientos/recurrentes/nueva">Agregar nómina o gasto fijo</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/ingresos-esperados">Comisiones</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {mainGoal && savingAccounts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Ahorro fijo para {mainGoal.name}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              Esta quincena se apartan <Money cents={mainGoal.savingsThisPeriod} /> entre los dos
              {neededPerPeriod !== null && (
                <>
                  {" "}
                  y para llegar a tiempo hacen falta <Money cents={neededPerPeriod} className="font-medium text-foreground" /> por quincena
                </>
              )}
              . Un plan de aportación quincenal reserva el monto en tu Safe to Spend cada día de pago.
            </p>
            <details className="rounded-xl border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">Agregar ahorro fijo quincenal</summary>
              <div className="mt-3">
                <ContributionPlanForm goalId={mainGoal.id} accounts={savingAccounts} today={q.today} />
              </div>
            </details>
            <Link href={mainGoal.href} className="text-sm underline">
              Ver la meta y sus planes
            </Link>
          </CardContent>
        </Card>
      )}

      {plan && (
        <details className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm">
          <summary className="cursor-pointer text-sm font-medium">Ajustar mi plan (días de pago, tope y categorías)</summary>
          <div className="mt-4">
            <PayPlanForm initial={initial} categories={categoryOptions} />
          </div>
        </details>
      )}
    </div>
  );
}
