import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { AlertList } from "@/components/alert-list";
import { NetWorthChart } from "@/components/charts/net-worth-chart";
import { Money } from "@/components/money";
import { ScopeToggle } from "@/components/scope-toggle";
import { TransactionList } from "@/components/transaction-list";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getCardViews } from "@/lib/db/cards";
import { accountsInScope, getAccounts, getAllTransactions, getCategories, getRecurring, parseScope } from "@/lib/db/finance";
import { balanceSheet, netWorthHistory } from "@/lib/finance/accounts";
import { addMonths, daysInMonth, todayIso } from "@/lib/finance/dates";
import { summarize } from "@/lib/finance/transactions";
import { shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Inicio" };

function monthRange(date: string) {
  const [y, m] = date.split("-").map(Number);
  return { from: `${date.slice(0, 7)}-01`, to: `${date.slice(0, 7)}-${String(daysInMonth(y, m)).padStart(2, "0")}` };
}

function Pending({ q, need }: { q: string; need: string }) {
  return (
    <Card className="border-dashed bg-transparent shadow-none">
      <CardHeader>
        <CardTitle>{q}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold text-muted-foreground/50 tabular">—</p>
        <p className="mt-1 text-sm text-muted-foreground">{need}</p>
      </CardContent>
    </Card>
  );
}

export default async function HomePage({ searchParams }: PageProps<"/inicio">) {
  const ctx = await requireHousehold();
  const scope = parseScope((await searchParams).vista);
  const [allAccounts, txns, categories, rules, cards] = await Promise.all([getAccounts(), getAllTransactions(), getCategories(), getRecurring(), getCardViews()]);
  const accounts = accountsInScope(allAccounts, scope, ctx).filter((a) => !a.archived);
  const ids = new Set(accounts.map((a) => a.id));
  const scopedTxns = txns.filter((t) => ids.has(t.accountId));
  const today = todayIso();

  const sheet = balanceSheet(accounts, scopedTxns);
  const scopedCards = cards.filter((c) => ids.has(c.account.id));
  const alerts = scopedCards.flatMap((c) => c.alerts);
  const nextCardPayment = scopedCards
    .filter((c) => c.status && c.status.current.remaining > 0)
    .map((c) => ({ name: c.account.name, amount: c.status!.current.remaining, due: c.status!.current.dueDate }))
    .sort((a, b) => a.due.localeCompare(b.due))[0];
  const thisMonth = summarize(scopedTxns, categories, monthRange(today));
  const lastMonthDate = addMonths(today, -1);
  const lastMonth = summarize(scopedTxns, categories, monthRange(lastMonthDate));

  const firstOpening = accounts.map((a) => a.openingDate).sort()[0];
  const history = firstOpening
    ? netWorthHistory(accounts, scopedTxns, today, 12).filter((p) => p.month >= firstOpening.slice(0, 7))
    : [];

  const hasPartner = ctx.members.length >= 2;
  const steps = [
    { label: "Crear tu hogar", done: true },
    { label: "Invitar a tu pareja", done: hasPartner, href: "/ajustes" },
    { label: "Registrar cuentas y saldos", done: allAccounts.some((a) => a.isMine), href: "/cuentas/nueva" },
    { label: "Registrar tu nómina y gastos fijos", done: rules.length > 0, href: "/movimientos/recurrentes/nueva" },
    ...(allAccounts.some((a) => a.type === "credit_card")
      ? [{ label: "Configurar corte y límite de tus tarjetas", done: cards.filter((c) => c.account.isMine).every((c) => c.details), href: "/tarjetas" }]
      : []),
    { label: "Configurar la meta de luna de miel", done: false, milestone: true },
  ];
  const setupDone = steps.filter((s) => !s.milestone).every((s) => s.done);

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{ctx.household.name}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Hola, {ctx.member.displayName}</h1>
        </div>
        <ScopeToggle scope={scope} basePath="/inicio" hasPartner={hasPartner} />
      </header>

      <AlertList alerts={alerts} />

      <section aria-label="Las cinco preguntas" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Pending q="¿Cuánto puedo gastar?" need="Safe to Spend llega con tarjetas, MSI y metas (H4)." />
        <Pending q="¿Voy a llegar a mi meta?" need="Se calcula al configurar la meta de luna de miel (H4)." />

        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto dinero tengo?</CardTitle>
          </CardHeader>
          <CardContent>
            <Money cents={sheet.liquid} className="text-2xl font-semibold" />
            <p className="mt-1 text-sm text-muted-foreground">
              Líquido hoy · Patrimonio neto <Money cents={sheet.netWorth} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">El desglose libre / comprometido / apartado llega con metas y Safe to Spend.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto debo?</CardTitle>
          </CardHeader>
          <CardContent>
            <Money cents={sheet.liabilities} className="text-2xl font-semibold" />
            <p className="mt-1 text-sm text-muted-foreground">Tarjetas (incluye saldo MSI) y préstamos</p>
            {nextCardPayment && (
              <p className="mt-1 text-xs text-muted-foreground">
                Próximo pago: <Money cents={nextCardPayment.amount} /> de {nextCardPayment.name} el {shortDate(nextCardPayment.due)}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Cuánto estoy ahorrando?</CardTitle>
          </CardHeader>
          <CardContent>
            <Money cents={thisMonth.net} className="text-2xl font-semibold" />
            <p className="mt-1 text-sm text-muted-foreground">
              Este mes: ingresos <Money cents={thisMonth.income} /> − gastos <Money cents={thisMonth.expense} />
              {thisMonth.savingsRateBp != null && ` · ${(thisMonth.savingsRateBp / 100).toFixed(1)} %`}
            </p>
            {lastMonth.income > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                Mes pasado: <Money cents={lastMonth.net} /> ({((lastMonth.savingsRateBp ?? 0) / 100).toFixed(1)} %)
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      {!setupDone && (
        <Card>
          <CardHeader>
            <CardTitle>Configura tu centro financiero</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-3">
              {steps.map((s) => (
                <li key={s.label} className="flex items-center gap-3 text-sm">
                  {s.done ? (
                    <CheckCircle2 className="size-5 text-accent" aria-label="Completado" />
                  ) : (
                    <Circle className="size-5 text-muted-foreground" aria-label="Pendiente" />
                  )}
                  {!s.done && s.href ? (
                    <Link href={s.href} className="font-medium underline-offset-4 hover:underline">
                      {s.label}
                    </Link>
                  ) : (
                    <span className={s.done ? "text-muted-foreground line-through" : ""}>{s.label}</span>
                  )}
                  {s.milestone && <span className="ml-auto text-xs text-muted-foreground">Pronto</span>}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      {history.length >= 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Patrimonio neto</CardTitle>
            <Money cents={sheet.netWorth} className="text-xl font-semibold" />
          </CardHeader>
          <CardContent>
            <NetWorthChart data={history.map((p) => ({ month: p.month, netWorth: p.netWorth }))} />
          </CardContent>
        </Card>
      )}

      {scopedTxns.length > 0 && (
        <section className="grid gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-muted-foreground">Últimos movimientos</h2>
            <Link href="/movimientos" className="text-sm font-medium underline-offset-4 hover:underline">
              Ver todos
            </Link>
          </div>
          <TransactionList txns={scopedTxns.slice(0, 6)} accounts={allAccounts} categories={categories} members={ctx.members} />
        </section>
      )}
    </div>
  );
}
