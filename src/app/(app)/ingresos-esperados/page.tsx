import type { Metadata } from "next";
import { Money, formatCentsInput } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getAccounts, getCategories } from "@/lib/db/finance";
import { getGoals } from "@/lib/db/goals";
import { getExpectedIncomes, getQuincena } from "@/lib/db/paycycle";
import { ProjectionTable } from "./projection";
import { isLiability } from "@/lib/finance/accounts";
import { todayIso } from "@/lib/finance/dates";
import { expectedByMonth, expectedStatus } from "@/lib/finance/expected";
import { monthLabel, shortDate } from "@/lib/format";
import { deleteExpectedIncome, setExpectedCancelled, undoExpectedIncome } from "../quincena/actions";
import { ConfirmExpectedForm, EditExpectedForm, ExpectedIncomeForm } from "../quincena/forms";

export const metadata: Metadata = { title: "Ingresos esperados" };

export default async function ExpectedIncomesPage() {
  const [ctx, all, accounts, categories, q, goals] = await Promise.all([requireHousehold(), getExpectedIncomes(), getAccounts(), getCategories(), getQuincena(), getGoals()]);
  const today = todayIso();
  const mine = all.filter((e) => e.memberId === ctx.member.id);
  const months = expectedByMonth(mine);
  const cancelled = mine.filter((e) => e.cancelled);
  const depositAccounts = accounts.filter((a) => a.ownerMemberId === ctx.member.id && !a.archived && !isLiability(a.type)).map((a) => ({ id: a.id, name: a.name }));
  const incomeCats = categories.filter((c) => c.kind === "income" && !c.archived);
  // Bonos/comisiones primero si existe esa categoría en el catálogo.
  const sortedCats = [...incomeCats].sort((a, b) => Number(/comisi|bono/i.test(b.name)) - Number(/comisi|bono/i.test(a.name))).map((c) => ({ id: c.id, name: c.name }));
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const goalOptions = goals.filter((g) => !g.archived).map((g) => ({ id: g.id, name: g.name }));
  const goalName = new Map(goals.map((g) => [g.id, g.name]));

  return (
    <div className="grid gap-6">
      <PageHeader title="Ingresos esperados" subtitle="Comisiones y bonos" />
      <p className="text-sm text-muted-foreground">
        Captura lo que sabes que va a llegar este mes y los siguientes. No cuenta en tu saldo, tu Safe to Spend ni tu quincena hasta que marques
        <span className="font-medium text-foreground"> Ya entró</span> con el monto real.
      </p>

      <ProjectionTable rows={q.projection} hasPlan={q.payPlan !== null} />

      <Card>
        <CardHeader>
          <CardTitle>Nuevo ingreso esperado</CardTitle>
        </CardHeader>
        <CardContent>
          <ExpectedIncomeForm accounts={depositAccounts} categories={sortedCats} goals={goalOptions} today={today} />
        </CardContent>
      </Card>

      {months.length === 0 ? (
        <EmptyState title="Sin ingresos esperados" body="Agrega tu comisión de este mes y la del siguiente para verlas aquí y confirmarlas cuando entren." />
      ) : (
        months.map((m) => (
          <section key={m.month} className="grid gap-2" aria-label={monthLabel(m.month)}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-medium">{monthLabel(m.month)}</h2>
              <p className="text-sm text-muted-foreground">
                Por llegar <Money cents={m.pending} className="font-medium text-foreground" />
                {m.received > 0 && (
                  <>
                    {" "}
                    · Entró <Money cents={m.received} tone="flow" /> de <Money cents={m.receivedEstimate} /> esperados
                  </>
                )}
              </p>
            </div>
            <Card>
              <ul className="divide-y divide-border/60">
                {m.items.map((e) => {
                  const status = expectedStatus(e);
                  const late = status === "expected" && e.expectedDate < today;
                  return (
                    <li key={e.id} className="grid gap-3 px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                            {e.description}
                            {status === "received" ? (
                              <Badge variant="success">Entró</Badge>
                            ) : late ? (
                              <Badge variant="warning">¿Ya entró?</Badge>
                            ) : (
                              <Badge variant="secondary">Esperado</Badge>
                            )}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {status === "received"
                              ? `Entró el ${shortDate(e.received!.date)} · esperabas ${shortDate(e.expectedDate)}`
                              : `Llega el ${shortDate(e.expectedDate)} · ${accountName.get(e.accountId) ?? ""}`}
                            {e.goalId && goalName.has(e.goalId) && ` · para ${goalName.get(e.goalId)}`}
                          </p>
                        </div>
                        <div className="text-right text-sm">
                          {status === "received" ? (
                            <>
                              <Money cents={e.received!.amount} tone="flow" className="font-medium" />
                              {e.received!.amount !== e.amount && (
                                <p className="text-xs text-muted-foreground">
                                  esperado <Money cents={e.amount} />
                                </p>
                              )}
                            </>
                          ) : (
                            <Money cents={e.amount} className="font-medium" />
                          )}
                        </div>
                      </div>
                      {status === "received" ? (
                        <form action={undoExpectedIncome}>
                          <input type="hidden" name="id" value={e.id} />
                          <Button type="submit" size="sm" variant="ghost">
                            Deshacer (borra el ingreso registrado)
                          </Button>
                        </form>
                      ) : (
                        <div className="grid gap-2">
                          <details className="rounded-xl border border-border p-3" open={late}>
                            <summary className="cursor-pointer text-sm font-medium">Ya entró</summary>
                            <div className="mt-3">
                              <ConfirmExpectedForm
                                id={e.id}
                                amount={formatCentsInput(e.amount)}
                                date={late || e.expectedDate > today ? today : e.expectedDate}
                                accountId={e.accountId}
                                accounts={depositAccounts}
                              />
                            </div>
                          </details>
                          <details className="text-sm">
                            <summary className="cursor-pointer text-muted-foreground">Editar, no llegó o borrar</summary>
                            <div className="mt-3 grid gap-3">
                              <EditExpectedForm id={e.id} description={e.description} amount={formatCentsInput(e.amount)} date={e.expectedDate} goalId={e.goalId ?? ""} goals={goalOptions} />
                              <div className="flex flex-wrap gap-2">
                                <form action={setExpectedCancelled}>
                                  <input type="hidden" name="id" value={e.id} />
                                  <input type="hidden" name="cancelled" value="1" />
                                  <Button type="submit" size="sm" variant="outline">
                                    No llegó
                                  </Button>
                                </form>
                                <form action={deleteExpectedIncome}>
                                  <input type="hidden" name="id" value={e.id} />
                                  <Button type="submit" size="sm" variant="ghost">
                                    Borrar
                                  </Button>
                                </form>
                              </div>
                            </div>
                          </details>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ))
      )}

      {cancelled.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">No llegaron</h2>
          <Card>
            <ul className="divide-y divide-border/60">
              {cancelled.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {e.description} · {shortDate(e.expectedDate)}
                  </span>
                  <Money cents={e.amount} className="text-muted-foreground" />
                  <form action={setExpectedCancelled}>
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="cancelled" value="0" />
                    <Button type="submit" size="sm" variant="ghost">
                      Reactivar
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}
