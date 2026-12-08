import type { Metadata } from "next";
import Link from "next/link";
import { HealthBreakdown, HealthHeadline } from "@/components/health-summary";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ScopeToggle } from "@/components/scope-toggle";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDashboard } from "@/lib/db/dashboard";
import { parseScope } from "@/lib/db/finance";
import { percentFromBp } from "@/lib/format";

export const metadata: Metadata = { title: "Salud financiera" };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

export default async function HealthPage({ searchParams }: PageProps<"/salud">) {
  const scope = parseScope((await searchParams).vista);
  const d = await getDashboard(scope);
  const { health, healthInputs: h, mainGoal } = d;
  const missing = health.components.filter((c) => c.points === null);

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title="Salud financiera" subtitle="Metodología visible" actions={<ScopeToggle scope={scope} basePath="/salud" hasPartner={d.ctx.members.length > 1} />} />

      <Card>
        <CardHeader>
          <CardTitle>Puntaje</CardTitle>
          <HealthHeadline health={health} />
          {missing.length > 0 && health.score !== null && (
            <p className="text-sm text-muted-foreground">
              Calculado con {health.coveredWeight} de 100 puntos posibles y reescalado: falta información de {missing.map((c) => c.label.toLowerCase()).join(", ")}. No suponemos valores.
            </p>
          )}
        </CardHeader>
        <CardContent>
          <HealthBreakdown health={health} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>De dónde salen los números</CardTitle>
          <p className="text-sm text-muted-foreground">Interpolación lineal entre “cero puntos” y “puntos completos”. Fuente: tus movimientos, reglas fijas, tarjetas y metas.</p>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-border/60">
            <Fact label={`Tasa de ahorro (${h.savingsWindow.label})`}>
              <Money cents={h.savingsNet} /> de <Money cents={h.savingsIncome} /> de ingreso
            </Fact>
            <Fact label="Gasto esencial mensual (promedio o gastos fijos, el mayor)">
              <Money cents={h.essentialMonthly} />
            </Fact>
            <Fact label="Fondo de emergencia apartado">
              <Money cents={h.emergencyFund} />
            </Fact>
            <Fact label="Deuda en tarjetas configuradas / línea total">
              <Money cents={h.cardDebt} /> / <Money cents={h.totalLimit} />
            </Fact>
            <Fact label="Gastos fijos + MSI del mes / ingreso confirmado">
              <Money cents={h.fixedExpense + h.msiThisMonth} /> / <Money cents={h.fixedIncome} />
            </Fact>
            <Fact label="Meta principal">
              {mainGoal ? (
                <Link href={mainGoal.goal.type === "honeymoon" ? "/luna-de-miel" : `/metas/${mainGoal.goal.id}`} className="underline underline-offset-4">
                  {mainGoal.goal.name}: {mainGoal.progress.coverageBp === null ? "cubierta" : `cobertura ${percentFromBp(mainGoal.progress.coverageBp)}`}
                </Link>
              ) : (
                "Sin meta"
              )}
            </Fact>
          </dl>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Niveles: 80–100 sólida · 60–79 estable · 40–59 frágil · 0–39 en riesgo. El puntaje es una guía para priorizar, no una calificación crediticia.
      </p>
    </div>
  );
}
