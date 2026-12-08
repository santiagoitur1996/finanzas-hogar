import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, Users } from "lucide-react";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { TransactionList } from "@/components/transaction-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getAccounts, getAllTransactions, getCategories } from "@/lib/db/finance";
import { ACCOUNT_TYPE_LABELS, accountBalance, isLiability } from "@/lib/finance/accounts";
import { todayIso } from "@/lib/finance/dates";
import { setAccountArchived } from "../actions";
import { EditAccountForm, ReconcileForm } from "../account-forms";

export const metadata: Metadata = { title: "Cuenta" };

export default async function AccountPage({ params }: PageProps<"/cuentas/[id]">) {
  const { id } = await params;
  const ctx = await requireHousehold();
  const [accounts, txns, categories] = await Promise.all([getAccounts(), getAllTransactions(), getCategories()]);
  const account = accounts.find((a) => a.id === id);
  if (!account) notFound();

  const balance = accountBalance(account, txns);
  const liability = isLiability(account.type);
  const own = txns.filter((t) => t.accountId === id && t.date >= account.openingDate);
  const hasPartner = ctx.members.length > 1;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={account.name}
        subtitle={
          <span className="flex items-center gap-1.5">
            {account.visibility === "shared" ? <Users className="size-3.5" /> : <Lock className="size-3.5" />}
            {[account.institution, ACCOUNT_TYPE_LABELS[account.type], account.ownerName].filter(Boolean).join(" · ")}
          </span>
        }
        actions={
          <>
            {account.type === "credit_card" && (
              <Button asChild size="sm" variant="outline">
                <Link href={`/tarjetas/${account.id}`}>Pagos y MSI</Link>
              </Button>
            )}
            <Button asChild size="sm">
              <Link href={`/movimientos/nuevo?cuenta=${account.id}`}>Registrar movimiento</Link>
            </Button>
          </>
        }
      />
      {account.archived && <Badge variant="warning">Archivada</Badge>}

      <Card>
        <CardHeader>
          <CardTitle>{liability ? "Deuda actual" : "Saldo actual"}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-1">
          <Money cents={balance} className="text-3xl font-semibold" />
          <p className="text-sm text-muted-foreground">
            {liability ? "Deuda" : "Saldo"} inicial <Money cents={account.openingBalance} /> al {account.openingDate}
            {account.annualYieldBp != null && ` · Rendimiento ${(account.annualYieldBp / 100).toFixed(2)} % anual`}
            {!liability && !account.isLiquid && " · No líquida"}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Conciliar con el banco</CardTitle>
          <p className="text-sm text-muted-foreground">
            Si tu banco muestra otra cifra, captúrala: registramos un ajuste visible por la diferencia, sin contarlo como ingreso ni gasto.
          </p>
        </CardHeader>
        <CardContent>
          <ReconcileForm accountId={account.id} today={todayIso()} liability={liability} />
        </CardContent>
      </Card>

      <section className="grid gap-2">
        <h2 className="text-sm font-medium text-muted-foreground">Movimientos</h2>
        {own.length === 0 ? (
          <EmptyState title="Sin movimientos" body="Los gastos, ingresos y transferencias de esta cuenta aparecerán aquí." />
        ) : (
          <TransactionList txns={own.slice(0, 100)} accounts={accounts} categories={categories} members={ctx.members} hideAccount />
        )}
      </section>

      {account.isMine && (
        <Card>
          <CardHeader>
            <CardTitle>Editar cuenta</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <EditAccountForm account={account} hasPartner={hasPartner} />
            <form action={setAccountArchived}>
              <input type="hidden" name="id" value={account.id} />
              <input type="hidden" name="archive" value={account.archived ? "0" : "1"} />
              <Button type="submit" variant="ghost" size="sm">
                {account.archived ? "Reactivar cuenta" : "Archivar cuenta"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
