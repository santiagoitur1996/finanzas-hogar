import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AlertList } from "@/components/alert-list";
import { NetWorthChart } from "@/components/charts/net-worth-chart";
import { TrendChart } from "@/components/charts/trend-chart";
import { RiskBadge, ProgressBar } from "@/components/goal-summary";
import { HealthBreakdown, HealthHeadline } from "@/components/health-summary";
import { Money } from "@/components/money";
import { MoneyBar } from "@/components/money-bar";
import { ScopeToggle } from "@/components/scope-toggle";
import { TransactionList } from "@/components/transaction-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDashboard, goalHref } from "@/lib/db/dashboard";
import { getQuincena } from "@/lib/db/paycycle";
import { periodLabel, SalidasMeter } from "@/components/quincena-summary";
import { parseScope } from "@/lib/db/finance";
import { getOnboarding } from "@/lib/db/onboarding";
import { longDate, percentFromBp, shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Inicio" };

const rate = (bp: number | null) => (bp === null ? "—" : `${(bp / 100).toFixed(1)} %`);

export default async function HomePage({ searchParams }: PageProps<"/inicio">) {
  const scope = parseScope((await searchParams).vista);
  const [d, onboarding, q] = await Promise.all([getDashboard(scope), getOnboarding(), getQuincena()]);
  const { ctx, cash, sheet, mainGoal, debt, savings, health, alerts } = d;
  const { sts, liquidity, actions } = cash;
  const hasPartner = ctx.members.length >= 2;
  const critical = alerts.filter((a) => a.level === "critical");
  const others = alerts.filter((a) => a.level !== "critical");

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{ctx.household.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Hola, {ctx.member.displayName}</h1>
        </div>
        <ScopeToggle scope={scope} basePath="/inicio" hasPartner={hasPartner} />
      </header>

      <AlertList alerts={critical} />

      <Card>
        <CardHeader className="flex flex-row items-baseline justify-between gap-2">
          <CardTitle>Tu quincena</CardTitle>
          <Link href="/quincena" className="text-xs underline underline-offset-4">
            {q.plan ? "Ver plan" : "Armar plan"}
          </Link>
        </CardHeader>
        <CardContent className="grid gap-3">
          {q.plan ? (
            <>
              <p className="text-xs text-muted-foreground">{periodLabel(q.plan)}</p>
              <SalidasMeter plan={q.plan} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Define tu tope de salidas y tu ahorro fijo para saber cada quincena cuánto puedes gastar.</p>
          )}
          {q.incoming.current.items.length + q.incoming.next.items.length > 0 && (
            <Link href="/quincena" className="text-sm text-muted-foreground hover:underline">
              Por llegar (aún no sumado):{" "}
              <Money cents={q.incoming.current.free + q.incoming.next.free} className="font-medium text-foreground" /> libres
              {q.incoming.current.toGoal + q.incoming.next.toGoal > 0 && (
                <>
                  {" · "}
                  <Money cents={q.incoming.current.toGoal + q.incoming.next.toGoal} className="font-medium text-foreground" /> para metas
                </>
              )}
            </Link>
          )}
          {q.advice.filter((a) => a.level !== "good").slice(0, 2).map((a) => (
            <Link key={a.title} href={a.href ?? "/quincena"} className="rounded-xl bg-muted/50 px-3 py-2 text-sm hover:bg-muted">
              <span className="font-medium">{a.title}</span>
              <span className="block text-muted-foreground">{a.detail}</span>
            </Link>
          ))}
        </CardContent>
      </Card>

      <section aria-label="Las cinco preguntas" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto puedo gastar?</CardTitle>
          </CardHeader>
          <CardContent>
            {sts.sts >= 0 ? (
              <>
                <p className="text-sm text-muted-foreground">Hoy puedes gastar</p>
                <Money cents={sts.daily} className="text-3xl font-semibold" />
                <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Esta semana</dt>
                    <dd>
                      <Money cents={sts.weekly} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{sts.nextIncomeDate ? `Hasta el ${shortDate(sts.nextIncomeDate)}` : `Próximos ${cash.settings.horizonDays} días`}</dt>
                    <dd>
                      <Money cents={sts.sts} />
                    </dd>
                  </div>
                </dl>
              </>
            ) : (
              <>
                <Money cents={sts.sts} className="text-3xl font-semibold text-red-700 dark:text-red-400" />
                <p className="mt-1 text-sm text-red-700 dark:text-red-400">
                  Déficit: el {shortDate(sts.minDate)} tu saldo libre quedaría en <Money cents={sts.minBalance} /> (colchón <Money cents={cash.settings.bufferCents} />).
                </p>
              </>
            )}
            {!cash.hasIncome && (
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                Sin ingresos confirmados: el cálculo solo usa tu saldo actual.{" "}
                <Link href="/movimientos/recurrentes/nueva" className="underline underline-offset-4">
                  Registrar nómina
                </Link>
              </p>
            )}
            <Link href="/calendario" className="mt-2 inline-block text-xs underline underline-offset-4">
              Ver pagos que protege
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Voy a llegar a mi meta?</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {mainGoal ? (
              <>
                <p className="text-sm font-medium">{mainGoal.goal.name}</p>
                <p>
                  <Money cents={mainGoal.progress.progress} className="text-2xl font-semibold" />{" "}
                  <span className="text-sm text-muted-foreground">
                    de <Money cents={mainGoal.goal.targetAmount} /> · {percentFromBp(mainGoal.progress.progressBp)}
                  </span>
                </p>
                <ProgressBar
                  bp={mainGoal.progress.progressBp}
                  expectedBp={Math.round((mainGoal.progress.expectedToday * 10_000) / mainGoal.goal.targetAmount)}
                  label={`Avance de ${mainGoal.goal.name}`}
                />
                <p className="text-sm text-muted-foreground">
                  Vas <Money cents={Math.abs(mainGoal.progress.deviation)} /> {mainGoal.progress.deviation >= 0 ? "adelante" : "atrás"} del plan
                </p>
                <RiskBadge progress={mainGoal.progress} />
                {mainGoal.progress.pendingOwn > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Necesitas <Money cents={mainGoal.progress.requiredMonthly} />/mes hasta el {longDate(mainGoal.goal.deadline)}
                  </p>
                )}
                <Link href={goalHref(mainGoal.goal)} className="text-xs underline underline-offset-4">
                  Ver detalle
                </Link>
              </>
            ) : (
              <>
                <p className="text-2xl font-semibold text-muted-foreground/50">—</p>
                <Link href="/luna-de-miel" className="text-sm underline underline-offset-4">
                  Configura la meta de luna de miel
                </Link>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto dinero tengo?</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div>
              <Money cents={liquidity.liquid} className="text-2xl font-semibold" />
              <p className="text-sm text-muted-foreground">
                Líquido hoy · Patrimonio neto <Money cents={sheet.netWorth} />
              </p>
            </div>
            <MoneyBar liquidity={liquidity} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto debo?</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <div>
              <Money cents={debt.total} className="text-2xl font-semibold" />
              <p className="text-sm text-muted-foreground">Tarjetas (incluye saldo a meses) y préstamos</p>
            </div>
            {debt.upcomingCardPayments.length > 0 && (
              <ul className="grid gap-1 text-sm">
                {debt.upcomingCardPayments.slice(0, 3).map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <Link href={`/tarjetas/${p.id}`} className="text-muted-foreground hover:underline">
                      Pagar {p.name} · {shortDate(p.due)}
                    </Link>
                    <Money cents={p.amount} />
                  </li>
                ))}
              </ul>
            )}
            {debt.msiThisMonth > 0 && (
              <p className="text-sm text-muted-foreground">
                Mensualidades MSI este mes: <Money cents={debt.msiThisMonth} />
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto estoy ahorrando?</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1">
            <p>
              <Money cents={savings.thisMonth.net} className="text-2xl font-semibold" />{" "}
              <span className="text-sm text-muted-foreground">· {rate(savings.thisMonth.savingsRateBp)} de tu ingreso</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Este mes: ingresos <Money cents={savings.thisMonth.income} /> − gastos <Money cents={savings.thisMonth.expense} />
            </p>
            {savings.lastMonth.income > 0 && (
              <p className="text-sm text-muted-foreground">
                Mes pasado: <Money cents={savings.lastMonth.net} /> ({rate(savings.lastMonth.savingsRateBp)})
              </p>
            )}
            <p className="text-xs text-muted-foreground">Lo apartado a metas no es gasto: cuenta como ahorro.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Salud financiera</CardTitle>
            <HealthHeadline health={health} />
          </CardHeader>
          <CardContent className="grid gap-3">
            <HealthBreakdown health={health} compact />
            <Link href={`/salud?vista=${scope}`} className="text-xs underline underline-offset-4">
              ¿Cómo se calcula?
            </Link>
          </CardContent>
        </Card>
      </section>

      {actions.length > 0 && (
        <Card className="border-red-500/40">
          <CardHeader>
            <CardTitle>Cómo cubrir el déficit</CardTitle>
            <p className="text-sm text-muted-foreground">Sugerencias ordenadas de la meta menos prioritaria a la más prioritaria. Nada se mueve sin ti.</p>
          </CardHeader>
          <CardContent>
            <ol className="grid list-decimal gap-1 pl-5 text-sm">
              {actions.map((a) => (
                <li key={a.text}>
                  {a.text}
                  {a.impact > 0 && (
                    <span className="text-muted-foreground">
                      {" "}· libera hasta <Money cents={a.impact} />
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      {others.length > 0 && (
        <section className="grid gap-2" aria-label="Alertas">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground">Alertas</h2>
            {others.length > 3 && (
              <Link href={`/alertas?vista=${scope}`} className="text-sm font-medium underline-offset-4 hover:underline">
                Ver todas ({alerts.length})
              </Link>
            )}
          </div>
          <AlertList alerts={others.slice(0, 3)} />
        </section>
      )}

      {!onboarding.complete && !onboarding.hidden && onboarding.next && (
        <Card>
          <CardHeader>
            <CardTitle>Configura tu centro financiero</CardTitle>
            <p className="text-sm text-muted-foreground">
              {onboarding.resolved} de {onboarding.total} pasos
            </p>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="h-2 w-full overflow-hidden rounded bg-muted" aria-hidden>
              <div className="h-full rounded bg-accent" style={{ width: `${(onboarding.resolved * 100) / onboarding.total}%` }} />
            </div>
            <Link href={onboarding.next.href} className="flex items-center justify-between gap-2 rounded-xl border border-border/60 p-3 text-sm hover:bg-muted/50">
              <span>
                <span className="block font-medium">Siguiente: {onboarding.next.title}</span>
                <span className="block text-muted-foreground">{onboarding.next.body}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
            <Link href="/primeros-pasos" className="text-xs underline underline-offset-4">
              Ver todos los pasos
            </Link>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {savings.trend.length >= 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Tendencia mensual</CardTitle>
            </CardHeader>
            <CardContent>
              <TrendChart data={savings.trend} />
            </CardContent>
          </Card>
        )}
        {d.history.length >= 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Patrimonio neto</CardTitle>
              <Money cents={sheet.netWorth} className="text-xl font-semibold" />
            </CardHeader>
            <CardContent>
              <NetWorthChart data={d.history.map((p) => ({ month: p.month, netWorth: p.netWorth }))} />
            </CardContent>
          </Card>
        )}
      </div>

      {d.scopedTxns.length > 0 && (
        <section className="grid gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground">Últimos movimientos</h2>
            <Link href="/movimientos" className="text-sm font-medium underline-offset-4 hover:underline">
              Ver todos
            </Link>
          </div>
          <TransactionList txns={d.scopedTxns.slice(0, 6)} accounts={d.allAccounts} categories={d.categories} members={ctx.members} />
        </section>
      )}
    </div>
  );
}
