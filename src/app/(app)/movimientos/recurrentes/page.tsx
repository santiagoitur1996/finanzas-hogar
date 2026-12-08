import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccounts, getAllTransactions, getRecurring } from "@/lib/db/finance";
import { addDays, todayIso } from "@/lib/finance/dates";
import { FREQUENCY_LABELS, monthlyEquivalent, occurrences } from "@/lib/finance/recurrence";
import { postOccurrence, setRecurringActive } from "../actions";

export const metadata: Metadata = { title: "Recurrentes" };

const dayFmt = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default async function RecurringPage() {
  const [rules, accounts, txns] = await Promise.all([getRecurring(), getAccounts(), getAllTransactions()]);
  const today = todayIso();
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const active = rules.filter((r) => r.active);

  // Pendientes de registrar: ocurrencias de los últimos 10 días y próximos 30 sin movimiento ligado.
  const posted = new Set(txns.filter((t) => t.recurringRuleId).map((t) => `${t.recurringRuleId}|${t.date}`));
  const upcoming = active
    .flatMap((r) => occurrences(r, addDays(today, -10), addDays(today, 30)).map((o) => ({ ...o, rule: r })))
    .filter((o) => !posted.has(`${o.ruleId}|${o.date}`))
    // Antes del saldo inicial de la cuenta ya está incluido en él.
    .filter((o) => o.date >= (accounts.find((a) => a.id === o.rule.accountId)?.openingDate ?? ""))
    .sort((a, b) => a.date.localeCompare(b.date));

  const fixedIncome = active.filter((r) => r.type === "income" && r.certainty === "confirmed").reduce((s, r) => s + monthlyEquivalent(r), 0);
  const fixedExpense = active.filter((r) => r.type === "expense").reduce((s, r) => s + monthlyEquivalent(r), 0);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Recurrentes"
        subtitle="Movimientos"
        actions={
          <Button asChild size="sm">
            <Link href="/movimientos/recurrentes/nueva">
              <Plus /> Nueva regla
            </Link>
          </Button>
        }
      />
      <p className="text-sm text-muted-foreground">
        Nómina, renta, servicios y suscripciones. Alimentan el calendario y el Safe to Spend. No se registran solas: confirmas cada
        una cuando ocurre, para que tus saldos siempre coincidan con el banco.
      </p>

      {rules.length === 0 ? (
        <EmptyState
          title="Sin reglas recurrentes"
          body="Empieza por tu nómina (quincenal el 15 y el último día, por ejemplo) y tus gastos fijos."
          action={<Button asChild><Link href="/movimientos/recurrentes/nueva">Crear la primera</Link></Button>}
        />
      ) : (
        <>
          <section className="grid grid-cols-2 gap-3">
            <Card>
              <CardHeader><CardTitle>Ingreso fijo confirmado / mes</CardTitle></CardHeader>
              <CardContent><Money cents={fixedIncome} className="text-xl font-semibold" /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Gasto fijo / mes</CardTitle></CardHeader>
              <CardContent><Money cents={fixedExpense} className="text-xl font-semibold" /></CardContent>
            </Card>
          </section>

          {upcoming.length > 0 && (
            <section className="grid gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">Por registrar y próximas</h2>
              <Card>
                <ul className="divide-y divide-border/60">
                  {upcoming.map((o) => (
                    <li key={`${o.ruleId}-${o.date}`} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{o.rule.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {dayFmt.format(new Date(`${o.date}T00:00:00Z`))}
                          {o.date < today && " · pendiente de registrar"}
                        </p>
                      </div>
                      <Money cents={o.type === "income" ? o.amount : -o.amount} signed tone="flow" className="text-sm font-medium" />
                      {o.date <= today ? (
                        <form action={postOccurrence}>
                          <input type="hidden" name="ruleId" value={o.ruleId} />
                          <input type="hidden" name="date" value={o.date} />
                          <Button type="submit" size="sm">
                            Registrar
                          </Button>
                        </form>
                      ) : (
                        <span className="w-[84px] text-center text-xs text-muted-foreground">Próxima</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          )}

          <section className="grid gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">Reglas</h2>
            <Card>
              <ul className="divide-y divide-border/60">
                {rules.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-sm font-medium">
                        {r.description}
                        {r.certainty === "expected" && <Badge variant="warning">Esperado</Badge>}
                        {!r.active && <Badge variant="secondary">Pausada</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {FREQUENCY_LABELS[r.frequency]} · {accountName.get(r.accountId)}
                      </p>
                    </div>
                    <Money cents={r.type === "income" ? r.amount : -r.amount} signed tone="flow" className="text-sm" />
                    <form action={setRecurringActive}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="active" value={r.active ? "0" : "1"} />
                      <Button type="submit" size="sm" variant="ghost">
                        {r.active ? "Pausar" : "Activar"}
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
