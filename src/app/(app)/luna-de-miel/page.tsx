import type { Metadata } from "next";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Money, formatCentsInput } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getAccounts } from "@/lib/db/finance";
import { getFxRates, getGoalViews, getSettings, getTripItems, getTripPayments, type StoredTripItem } from "@/lib/db/goals";
import { todayIso } from "@/lib/finance/dates";
import { effectiveDeadline, fundingCheckpoints, tripCost, TRIP_CATEGORY_LABELS, TRIP_STATUS_LABELS, type ItemCost } from "@/lib/finance/trip";
import { longDate, percentFromBp, shortDate } from "@/lib/format";
import { formatMoney, type Currency } from "@/lib/finance/money";
import { deleteTripItem, setGoalArchived } from "../metas/actions";
import { GoalForm } from "../metas/goal-forms";
import { GoalSections } from "../metas/goal-sections";
import { allocatableAccounts } from "../metas/load";
import { FxRateForm, PayItemForm, TripItemForm } from "./trip-forms";

export const metadata: Metadata = { title: "Luna de miel" };

const cur = (cents: number, currency: Currency) => formatMoney(cents, currency);

function Row({ label, children, strong }: { label: React.ReactNode; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-semibold" : undefined}>{children}</span>
    </div>
  );
}

export default async function HoneymoonPage() {
  const ctx = await requireHousehold();
  const today = todayIso();
  const [views, accounts, allocatable, items, payments, fx, settings] = await Promise.all([
    getGoalViews(),
    getAccounts(),
    allocatableAccounts(),
    getTripItems(),
    getTripPayments(),
    getFxRates(),
    getSettings(),
  ]);
  const view = views.find((v) => v.goal.type === "honeymoon" && !v.goal.archived);

  if (!view) {
    return (
      <div className="mx-auto grid max-w-xl gap-6">
        <PageHeader title="Luna de miel" subtitle="Meta prioritaria" />
        <Card>
          <CardHeader>
            <CardTitle>Configura la meta</CardTitle>
            <p className="text-sm text-muted-foreground">
              Prellenamos el tope y la fecha que nos diste; ajústalos si cambian. Después agregas las partidas del viaje y lo que ya tienen ahorrado.
            </p>
          </CardHeader>
          <CardContent>
            <GoalForm
              hasPartner={ctx.members.length > 1}
              defaults={{ type: "honeymoon", name: "Luna de miel", targetAmount: "450000.00", startDate: today, deadline: "2027-09-25", priority: 1, isShared: true }}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const { goal } = view;
  const goalItems = items.filter((i) => i.goalId === goal.id);
  const refRates = Object.fromEntries(fx.map((r) => [r.currency, r.rate]));
  const cost = tripCost(goalItems, payments, refRates, settings.fxContingencyBp);
  const checkpoints = fundingCheckpoints(cost, view.progress.allocated, settings.fxContingencyBp, goal.deadline, today);
  const critical = effectiveDeadline(checkpoints, goal.deadline);
  const overBudget = cost.total > goal.targetAmount;
  const payAccounts = accounts.filter((a) => !a.archived && a.type !== "loan" && a.type !== "other_liability").map((a) => ({ id: a.id, name: a.name, isCard: a.type === "credit_card" }));
  const destinations = [...new Set(cost.items.map((c) => c.item.destination))];

  const itemRow = (c: ItemCost) => {
    const it = c.item;
    const foreign = it.currency !== "MXN";
    return (
      <li key={it.id} className="grid gap-2 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">
              {TRIP_CATEGORY_LABELS[it.category]}
              {it.supplier && <span className="text-muted-foreground"> · {it.supplier}</span>}
            </p>
            <p className="text-sm text-muted-foreground">
              {cur(it.amount, it.currency)}
              {foreign && ` · TC ${c.rateUsed}${c.rateSource === "reference" ? " (referencia)" : ""}`}
              {it.paymentDueDate && ` · pagar antes del ${shortDate(it.paymentDueDate)}`}
            </p>
          </div>
          <Badge variant={it.status === "paid" ? "success" : it.status === "booked" ? "default" : "secondary"}>{TRIP_STATUS_LABELS[it.status]}</Badge>
        </div>
        <p className="text-sm">
          {c.paidMxn > 0 && (
            <>
              Pagado <Money cents={c.paidMxn} />
              {foreign && ` (${cur(c.paidCur, it.currency)})`} ·{" "}
            </>
          )}
          {c.paidOutsideMxn > 0 && (
            <>
              Pagado fuera de tus cuentas <Money cents={c.paidOutsideMxn} /> ·{" "}
            </>
          )}
          {c.pendingMxn > 0 ? (
            <>
              Pendiente <Money cents={c.pendingMxn} className="font-semibold" />
              {foreign && ` (${cur(c.pendingCur, it.currency)})`}
            </>
          ) : (
            <span className="text-muted-foreground">Sin saldo pendiente</span>
          )}
        </p>
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{c.pendingCur > 0 ? "Registrar pago · editar" : "Editar"}</summary>
          <div className="mt-3 grid gap-4">
            {c.pendingCur > 0 && <PayItemForm itemId={it.id} currency={it.currency} pendingAmount={formatCentsInput(c.pendingCur)} accounts={payAccounts} today={today} />}
            <TripItemForm
              goalId={goal.id}
              referenceRates={refRates}
              initial={{ ...(it as StoredTripItem), amount: formatCentsInput(it.amount) }}
            />
            {c.paidCur === 0 && (
              <form action={deleteTripItem}>
                <input type="hidden" name="id" value={it.id} />
                <Button type="submit" size="sm" variant="ghost">
                  Eliminar partida
                </Button>
              </form>
            )}
          </div>
        </details>
      </li>
    );
  };

  return (
    <div className="grid gap-6">
      <PageHeader title={goal.name} subtitle={`Meta prioritaria · ${longDate(goal.deadline)}`} />

      <section className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Costo proyectado del viaje</CardTitle>
            <Money cents={cost.total} className="text-3xl font-semibold" />
            <p className={`flex items-center gap-1.5 text-sm ${overBudget ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>
              {overBudget ? <AlertTriangle className="size-4" aria-hidden /> : <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />}
              {overBudget ? (
                <>
                  Excede el tope de <Money cents={goal.targetAmount} /> por <Money cents={cost.total - goal.targetAmount} />
                </>
              ) : (
                <>
                  Dentro del tope de <Money cents={goal.targetAmount} /> · margen <Money cents={goal.targetAmount - cost.total} />
                </>
              )}
            </p>
          </CardHeader>
          <CardContent className="divide-y divide-border/60">
            <Row label="Pagado (al tipo de cambio real)">
              <Money cents={cost.paidMxn} />
            </Row>
            {cost.paidOutsideMxn > 0 && (
              <Row label="Pagado por terceros o fuera de tus cuentas">
                <Money cents={cost.paidOutsideMxn} />
              </Row>
            )}
            <Row label="Pendiente (al tipo de cambio de referencia)">
              <Money cents={cost.pendingMxn} />
            </Row>
            <Row label={`Contingencia cambiaria ${percentFromBp(settings.fxContingencyBp)} sobre lo pendiente en otra moneda`}>
              <Money cents={cost.contingency} />
            </Row>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pagos a proveedores</CardTitle>
            {checkpoints.length === 0 ? (
              <p className="text-sm text-muted-foreground">Agrega partidas con su fecha de pago para ver qué tienes que tener cubierto y cuándo.</p>
            ) : checkpoints.every((c) => c.funded) ? (
              <p className="text-sm">
                Tu apartado (<Money cents={view.progress.allocated} />) cubre todos los pagos pendientes.
              </p>
            ) : (
              <p className="text-sm">
                Fecha crítica: <span className="font-semibold">{longDate(critical)}</span>. Tu apartado de <Money cents={view.progress.allocated} /> no alcanza a cubrir los pagos hasta ese día.
              </p>
            )}
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border/60">
              {checkpoints.map((c) => (
                <li key={c.date} className="grid gap-0.5 py-2 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-1.5">
                      {c.funded ? (
                        <CheckCircle2 className="size-4 text-emerald-600" aria-label="Cubierto" />
                      ) : (
                        <AlertTriangle className="size-4 text-amber-600" aria-label="Sin cubrir" />
                      )}
                      {longDate(c.date)}
                    </span>
                    <span>
                      acumulado <Money cents={c.cumulative} />
                    </span>
                  </div>
                  <p className="text-muted-foreground">
                    {c.items.map((i) => `${TRIP_CATEGORY_LABELS[i.item.category]} ${i.item.destination}`).join(", ")}
                    {!c.funded && (
                      <>
                        {" "}· faltan <Money cents={c.shortfall} /> (<Money cents={c.requiredMonthly} />/mes)
                      </>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Partidas</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {destinations.map((dest) => (
            <section key={dest} className="grid gap-1">
              <h3 className="text-sm font-semibold">{dest}</h3>
              <ul className="-mx-4 divide-y divide-border/60">{cost.items.filter((c) => c.item.destination === dest).map(itemRow)}</ul>
            </section>
          ))}
          <details className="rounded-xl border border-border p-4" open={goalItems.length === 0}>
            <summary className="cursor-pointer text-sm font-medium">Agregar partida</summary>
            <div className="mt-3">
              <TripItemForm goalId={goal.id} referenceRates={refRates} />
            </div>
          </details>
        </CardContent>
      </Card>

      <GoalSections view={view} accounts={accounts} allocatable={allocatable} members={ctx.members} memberId={ctx.member.id} today={today} />

      <Card>
        <CardHeader>
          <CardTitle>Tipos de cambio de referencia</CardTitle>
          <p className="text-sm text-muted-foreground">Los capturas tú (no consultamos servicios externos). Valúan lo pendiente; lo pagado usa el tipo de cambio real.</p>
        </CardHeader>
        <CardContent className="grid gap-4">
          {fx.length > 0 && (
            <ul className="grid gap-1 text-sm">
              {fx.map((r) => (
                <li key={r.currency}>
                  {r.currency}: {Number(r.rate).toLocaleString("es-MX", { maximumFractionDigits: 4 })} MXN · {shortDate(r.date)}
                  {r.source && <span className="text-muted-foreground"> · {r.source}</span>}
                </li>
              ))}
            </ul>
          )}
          <FxRateForm today={today} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Editar meta</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <GoalForm
            hasPartner={ctx.members.length > 1}
            initial={{ id: goal.id, name: goal.name, type: goal.type, targetAmount: formatCentsInput(goal.targetAmount), startDate: goal.startDate, deadline: goal.deadline, priority: goal.priority, isShared: goal.isShared }}
          />
          <form action={setGoalArchived}>
            <input type="hidden" name="id" value={goal.id} />
            <input type="hidden" name="archive" value="1" />
            <Button type="submit" size="sm" variant="ghost">
              Archivar meta
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
