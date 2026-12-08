import type { Metadata } from "next";
import Link from "next/link";
import { Lock, Plus, Users } from "lucide-react";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ScopeToggle } from "@/components/scope-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { accountsInScope, getAccounts, getAllTransactions, parseScope } from "@/lib/db/finance";
import { ACCOUNT_TYPE_LABELS, balanceSheet, isLiability } from "@/lib/finance/accounts";

export const metadata: Metadata = { title: "Cuentas" };

const GROUPS = [
  { title: "Disponible", match: (t: string, liquid: boolean) => !isLiability(t as never) && liquid },
  { title: "Inversiones y activos", match: (t: string, liquid: boolean) => !isLiability(t as never) && !liquid },
  { title: "Deudas", match: (t: string) => isLiability(t as never) },
];

export default async function AccountsPage({ searchParams }: PageProps<"/cuentas">) {
  const ctx = await requireHousehold();
  const scope = parseScope((await searchParams).vista);
  const [all, txns] = await Promise.all([getAccounts(), getAllTransactions()]);
  const accounts = accountsInScope(all, scope, ctx).filter((a) => !a.archived);
  const archived = accountsInScope(all, scope, ctx).filter((a) => a.archived);
  const sheet = balanceSheet(accounts, txns);

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Cuentas"
        subtitle={scope === "hogar" ? "Todo el hogar (lo que ambos comparten y lo tuyo)" : "Tus cuentas"}
        actions={
          <>
            <ScopeToggle scope={scope} basePath="/cuentas" hasPartner={ctx.members.length > 1} />
            <Button asChild size="sm">
              <Link href="/cuentas/nueva">
                <Plus /> Nueva cuenta
              </Link>
            </Button>
          </>
        }
      />

      {accounts.length === 0 ? (
        <EmptyState
          title="Aún no tienes cuentas"
          body="Registra tus cuentas de débito, ahorro, efectivo, inversiones y tarjetas con su saldo actual. Es la base de todo lo demás."
          action={
            <Button asChild>
              <Link href="/cuentas/nueva">Agregar mi primera cuenta</Link>
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3" aria-label="Resumen">
            <Card>
              <CardHeader>
                <CardTitle>Patrimonio neto</CardTitle>
              </CardHeader>
              <CardContent>
                <Money cents={sheet.netWorth} className="text-2xl font-semibold" />
                <p className="mt-1 text-xs text-muted-foreground">Activos − deudas</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Liquidez</CardTitle>
              </CardHeader>
              <CardContent>
                <Money cents={sheet.liquid} className="text-2xl font-semibold" />
                <p className="mt-1 text-xs text-muted-foreground">Cuentas disponibles de inmediato</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Deudas</CardTitle>
              </CardHeader>
              <CardContent>
                <Money cents={sheet.liabilities} className="text-2xl font-semibold" />
                <p className="mt-1 text-xs text-muted-foreground">Tarjetas (incluye saldo MSI) y préstamos</p>
              </CardContent>
            </Card>
          </section>

          {GROUPS.map((g) => {
            const items = accounts.filter((a) => g.match(a.type, a.isLiquid));
            if (items.length === 0) return null;
            return (
              <section key={g.title} className="grid gap-2">
                <h2 className="text-sm font-medium text-muted-foreground">{g.title}</h2>
                <Card>
                  <ul className="divide-y divide-border/60">
                    {items.map((a) => (
                      <li key={a.id}>
                        <Link href={`/cuentas/${a.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-muted/50">
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium">{a.name}</p>
                            <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                              {a.visibility === "shared" ? <Users className="size-3" aria-label="Compartida" /> : <Lock className="size-3" aria-label="Privada" />}
                              {[a.institution, ACCOUNT_TYPE_LABELS[a.type], scope === "hogar" ? a.ownerName : null].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <Money cents={sheet.byAccount[a.id]} className="font-medium" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              </section>
            );
          })}

          {archived.length > 0 && (
            <details className="text-sm text-muted-foreground">
              <summary className="cursor-pointer">Cuentas archivadas ({archived.length})</summary>
              <ul className="mt-2 grid gap-1">
                {archived.map((a) => (
                  <li key={a.id}>
                    <Link className="underline-offset-4 hover:underline" href={`/cuentas/${a.id}`}>
                      {a.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
