import { GoalChart } from "@/components/charts/goal-chart";
import { Money } from "@/components/money";
import { RiskBadge } from "@/components/goal-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Member } from "@/lib/auth";
import type { Account } from "@/lib/db/finance";
import type { GoalView } from "@/lib/db/goals";
import { goalTimeline } from "@/lib/finance/goals";
import { FREQUENCY_LABELS } from "@/lib/finance/recurrence";
import { longDate, percentFromBp, shortDate } from "@/lib/format";
import { deleteAllocation, deleteExternal, setExternalReceived, setPlanActive } from "./actions";
import { AllocationForm, ContributionPlanForm, ExternalForm, type AccountOption } from "./goal-forms";

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}

/** Secciones comunes de una meta: avance, ritmo, apartados, plan de aportación y terceros. */
export function GoalSections({
  view,
  accounts,
  allocatable,
  members,
  memberId,
  today,
}: {
  view: GoalView;
  accounts: Account[];
  allocatable: AccountOption[];
  members: Member[];
  memberId: string;
  today: string;
}) {
  const { goal, progress: p } = view;
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const memberName = new Map(members.map((m) => [m.id, m.displayName]));
  const timeline = goalTimeline(goal, view.entries, today);
  const manual = view.allocations.filter((a) => !a.tripPaymentId);

  return (
    <>
      <section className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2">
              Avance
              <RiskBadge progress={p} />
            </CardTitle>
            <p>
              <Money cents={p.progress} className="text-3xl font-semibold" />{" "}
              <span className="text-muted-foreground">
                de <Money cents={goal.targetAmount} /> · {percentFromBp(p.progressBp)}
              </span>
            </p>
          </CardHeader>
          <CardContent className="divide-y divide-border/60">
            <Row label="Apartado en cuentas">
              <Money cents={p.allocated} />
            </Row>
            <Row label="Ya pagado a proveedores">
              <Money cents={p.paid} />
            </Row>
            <Row label="Aportado por terceros">
              <Money cents={p.externalReceived} />
            </Row>
            {p.externalPromised > 0 && (
              <Row label="Prometido por terceros (aún no cuenta)">
                <Money cents={p.externalPromised} />
              </Row>
            )}
            <Row label="Te falta ahorrar">
              <Money cents={p.pendingOwn} className="font-semibold" />
            </Row>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ritmo</CardTitle>
            {p.pendingOwn > 0 ? (
              <p className="text-sm">
                Necesitas <Money cents={p.requiredMonthly} className="text-xl font-semibold" /> al mes (<Money cents={p.requiredWeekly} /> a la semana) durante{" "}
                {p.daysLeft} días.
              </p>
            ) : (
              <p className="text-sm">Meta cubierta.</p>
            )}
          </CardHeader>
          <CardContent className="divide-y divide-border/60">
            <Row label="Esperado hoy (ruta lineal)">
              <Money cents={p.expectedToday} />
            </Row>
            <Row label="Diferencia contra la ruta">
              <Money cents={p.deviation} className={p.deviation < 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"} signed />
            </Row>
            <Row label="Ritmo real (últimos 90 días)">
              <Money cents={p.realPaceMonthly} />
              /mes
            </Row>
            <Row label={p.capacitySource === "plan" ? "Aportación planeada" : "Capacidad (ritmo real)"}>
              <Money cents={p.capacityMonthly} />
              /mes
            </Row>
            <Row label="Fecha estimada a este ritmo">
              {p.estimatedDate ? (
                <span className={p.estimatedDate > goal.deadline ? "text-red-700 dark:text-red-400" : undefined}>{longDate(p.estimatedDate)}</span>
              ) : (
                "Sin ritmo todavía"
              )}
            </Row>
          </CardContent>
        </Card>
      </section>

      {view.entries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Avance contra la ruta</CardTitle>
          </CardHeader>
          <CardContent>
            <GoalChart data={timeline} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Apartados</CardTitle>
          <p className="text-sm text-muted-foreground">Dinero reservado para esta meta dentro de tus cuentas.</p>
        </CardHeader>
        <CardContent className="grid gap-4">
          {manual.length > 0 && (
            <ul className="divide-y divide-border/60">
              {manual.slice(0, 20).map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    {shortDate(a.date)} · {accountName.get(a.accountId) ?? "Cuenta privada"} · {memberName.get(a.memberId)}
                    {a.note && <span className="text-muted-foreground"> · {a.note}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <Money cents={a.amount} signed />
                    {a.memberId === memberId && (
                      <form action={deleteAllocation}>
                        <input type="hidden" name="id" value={a.id} />
                        <Button type="submit" size="sm" variant="ghost" aria-label="Eliminar apartado">
                          Eliminar
                        </Button>
                      </form>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <AllocationForm goalId={goal.id} accounts={allocatable} today={today} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aportación periódica</CardTitle>
          <p className="text-sm text-muted-foreground">
            Lo que planean apartar cada periodo. Safe to Spend lo reserva y es la base del cálculo de riesgo.
          </p>
        </CardHeader>
        <CardContent className="grid gap-4">
          {view.plans.length > 0 && (
            <ul className="divide-y divide-border/60">
              {view.plans.map((pl) => (
                <li key={pl.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    {memberName.get(pl.memberId)}: <Money cents={pl.amount} /> {FREQUENCY_LABELS[pl.frequency].toLowerCase()} · {accountName.get(pl.accountId) ?? "cuenta privada"}
                    {!pl.active && <Badge variant="secondary" className="ml-2">Pausado</Badge>}
                  </span>
                  {pl.memberId === memberId && (
                    <form action={setPlanActive}>
                      <input type="hidden" name="id" value={pl.id} />
                      <input type="hidden" name="active" value={pl.active ? "0" : "1"} />
                      <Button type="submit" size="sm" variant="ghost">
                        {pl.active ? "Pausar" : "Reanudar"}
                      </Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium">Agregar mi aportación periódica</summary>
            <div className="mt-3">
              <ContributionPlanForm goalId={goal.id} accounts={allocatable} today={today} />
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aportaciones de terceros</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {view.external.length > 0 && (
            <ul className="divide-y divide-border/60">
              {view.external.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    {x.contributorName} · <Money cents={x.amount} />{" "}
                    <Badge variant={x.status === "received" ? "success" : "secondary"}>{x.status === "received" ? "Recibida" : "Prometida"}</Badge>
                  </span>
                  <span className="flex gap-1">
                    {x.status === "promised" && (
                      <form action={setExternalReceived}>
                        <input type="hidden" name="id" value={x.id} />
                        <Button type="submit" size="sm" variant="ghost">
                          Marcar recibida
                        </Button>
                      </form>
                    )}
                    <form action={deleteExternal}>
                      <input type="hidden" name="id" value={x.id} />
                      <Button type="submit" size="sm" variant="ghost">
                        Eliminar
                      </Button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-medium">Registrar aportación de un tercero</summary>
            <div className="mt-3">
              <ExternalForm goalId={goal.id} today={today} />
            </div>
          </details>
        </CardContent>
      </Card>
    </>
  );
}
