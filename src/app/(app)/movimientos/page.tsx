import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Repeat } from "lucide-react";
import { FormMessage } from "@/components/form-field";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ScopeToggle } from "@/components/scope-toggle";
import { TransactionList } from "@/components/transaction-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { accountsInScope, getAccounts, getAllTransactions, getCategories, parseScope } from "@/lib/db/finance";
import { addMonths, daysInMonth, todayIso } from "@/lib/finance/dates";
import { summarize } from "@/lib/finance/transactions";

export const metadata: Metadata = { title: "Movimientos" };

const monthFmt = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });

function monthBounds(month: string) {
  const [y, m] = month.split("-").map(Number);
  return { from: `${month}-01`, to: `${month}-${String(daysInMonth(y, m)).padStart(2, "0")}` };
}

export default async function TransactionsPage({ searchParams }: PageProps<"/movimientos">) {
  const sp = await searchParams;
  const ctx = await requireHousehold();
  const scope = parseScope(sp.vista);
  const today = todayIso();
  const month = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : today.slice(0, 7);
  const accountFilter = typeof sp.cuenta === "string" ? sp.cuenta : "";
  const categoryFilter = typeof sp.categoria === "string" ? sp.categoria : "";
  const { from, to } = monthBounds(month);

  const [accounts, categories, txns] = await Promise.all([getAccounts(), getCategories(), getAllTransactions()]);
  const scoped = new Set(accountsInScope(accounts, scope, ctx).map((a) => a.id));
  const inScope = txns.filter((t) => scoped.has(t.accountId));
  const childrenOf = (id: string) => new Set([id, ...categories.filter((c) => c.parentId === id).map((c) => c.id)]);
  const catSet = categoryFilter ? childrenOf(categoryFilter) : null;
  const visible = inScope.filter(
    (t) =>
      t.date >= from &&
      t.date <= to &&
      (!accountFilter || t.accountId === accountFilter) &&
      (!catSet || (t.categoryId && catSet.has(t.categoryId))),
  );
  const summary = summarize(
    inScope.filter((t) => !accountFilter || t.accountId === accountFilter),
    categories,
    { from, to },
  );
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const topSpend = Object.entries(summary.expenseByCategory)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const maxSpend = topSpend[0]?.[1] ?? 0;

  const qs = (overrides: Record<string, string>) => {
    const p = new URLSearchParams();
    const merged = { vista: scope === "hogar" ? "hogar" : "", mes: month, cuenta: accountFilter, categoria: categoryFilter, ...overrides };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/movimientos?${s}` : "/movimientos";
  };
  const monthLabel = monthFmt.format(new Date(`${from}T00:00:00Z`));

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Movimientos"
        subtitle={scope === "hogar" ? "Todo el hogar" : "Tus cuentas"}
        actions={
          <>
            <ScopeToggle scope={scope} basePath="/movimientos" hasPartner={ctx.members.length > 1} />
            <Button asChild size="sm" variant="outline">
              <Link href="/movimientos/recurrentes">
                <Repeat /> Recurrentes
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/movimientos/nuevo">
                <Plus /> Registrar
              </Link>
            </Button>
          </>
        }
      />
      {sp.guardado && <FormMessage ok message="Movimiento guardado." />}

      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Mes anterior">
          <Link href={qs({ mes: addMonths(from, -1).slice(0, 7) })}>
            <ChevronLeft />
          </Link>
        </Button>
        <p className="font-medium">{monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)}</p>
        <Button asChild variant="ghost" size="icon" aria-label="Mes siguiente">
          <Link href={qs({ mes: addMonths(from, 1).slice(0, 7) })}>
            <ChevronRight />
          </Link>
        </Button>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0" aria-label="Resumen del mes">
        <Card>
          <CardHeader><CardTitle>Ingresos</CardTitle></CardHeader>
          <CardContent><Money cents={summary.income} className="text-lg font-semibold sm:text-xl" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Gastos</CardTitle></CardHeader>
          <CardContent><Money cents={summary.expense} className="text-lg font-semibold sm:text-xl" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Te quedó</CardTitle></CardHeader>
          <CardContent><Money cents={summary.net} className="text-lg font-semibold sm:text-xl" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Tasa de ahorro</CardTitle></CardHeader>
          <CardContent>
            <span className="text-lg font-semibold tabular sm:text-xl">
              {summary.savingsRateBp == null ? "—" : `${(summary.savingsRateBp / 100).toFixed(1)} %`}
            </span>
          </CardContent>
        </Card>
      </section>

      {topSpend.length > 0 && (
        <Card>
          <CardHeader><CardTitle>¿En qué se fue?</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-2.5">
              {topSpend.map(([id, cents]) => (
                <li key={id}>
                  <Link href={qs({ categoria: id === "none" ? "" : id })} className="grid gap-1 text-sm">
                    <span className="flex justify-between gap-2">
                      <span>{id === "none" ? "Sin categoría" : catName.get(id)}</span>
                      <Money cents={cents} />
                    </span>
                    <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-primary/70" style={{ width: `${Math.max(2, (cents / maxSpend) * 100)}%` }} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">
              Esenciales <Money cents={summary.expenseByNature.essential} /> · Discrecionales <Money cents={summary.expenseByNature.discretionary} /> ·
              Extraordinarios <Money cents={summary.expenseByNature.extraordinary} />
            </p>
          </CardContent>
        </Card>
      )}

      <form className="grid grid-cols-2 gap-2" action="/movimientos">
        {scope === "hogar" && <input type="hidden" name="vista" value="hogar" />}
        <input type="hidden" name="mes" value={month} />
        <select name="cuenta" defaultValue={accountFilter} aria-label="Filtrar por cuenta" className="h-10 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm">
          <option value="">Todas las cuentas</option>
          {accountsInScope(accounts, scope, ctx).map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <select name="categoria" defaultValue={categoryFilter} aria-label="Filtrar por categoría" className="h-10 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-sm">
          <option value="">Todas las categorías</option>
          {categories.filter((c) => !c.parentId).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm" className="col-span-2 sm:col-span-1">Filtrar</Button>
        {(accountFilter || categoryFilter) && (
          <Button asChild variant="ghost" size="sm" className="col-span-2 sm:col-span-1">
            <Link href={qs({ cuenta: "", categoria: "" })}>Quitar filtros</Link>
          </Button>
        )}
      </form>

      {visible.length === 0 ? (
        <EmptyState
          title="Sin movimientos en este periodo"
          body="Registra tus gastos al momento: con el botón + toma menos de 10 segundos."
          action={<Button asChild><Link href="/movimientos/nuevo">Registrar movimiento</Link></Button>}
        />
      ) : (
        <TransactionList txns={visible} accounts={accounts} categories={categories} members={ctx.members} />
      )}
    </div>
  );
}
