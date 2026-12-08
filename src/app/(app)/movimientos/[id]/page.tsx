import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatCentsInput, Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccounts, getAllTransactions, getTransaction } from "@/lib/db/finance";
import { todayIso } from "@/lib/finance/dates";
import { deleteTransaction } from "../actions";
import { CaptureForm } from "../capture-form";
import { loadCaptureData } from "../capture-data";

export const metadata: Metadata = { title: "Movimiento" };

function DeleteButton({ id, label }: { id: string; label: string }) {
  return (
    <form action={deleteTransaction}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" className="w-full text-destructive">
        {label}
      </Button>
    </form>
  );
}

export default async function TransactionPage({ params }: PageProps<"/movimientos/[id]">) {
  const { id } = await params;
  const txn = await getTransaction(id);
  if (!txn) notFound();

  if (txn.type === "transfer_out" || txn.type === "transfer_in" || txn.type === "adjustment") {
    const [accounts, txns] = await Promise.all([getAccounts(), getAllTransactions()]);
    const name = (accountId?: string) => accounts.find((a) => a.id === accountId)?.name ?? "Cuenta no visible";
    const legs = txn.transferId ? txns.filter((t) => t.transferId === txn.transferId) : [txn];
    const out = legs.find((l) => l.type === "transfer_out");
    const inn = legs.find((l) => l.type === "transfer_in");
    return (
      <div className="mx-auto grid max-w-xl gap-6">
        <PageHeader title={txn.transferId ? "Transferencia" : "Ajuste de saldo"} subtitle="Movimientos" />
        <Card>
          <CardHeader>
            <CardTitle>{txn.date}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            <Money cents={Math.abs(txn.amount)} className="text-3xl font-semibold" />
            {txn.transferId ? (
              <p>
                {name(out?.accountId)} → {name(inn?.accountId)}
              </p>
            ) : (
              <p>{name(txn.accountId)}</p>
            )}
            {txn.description && <p className="text-muted-foreground">{txn.description}</p>}
            <p className="text-muted-foreground">
              {txn.transferId
                ? "Las transferencias no cuentan como ingreso ni gasto. Para corregirla, elimínala y regístrala de nuevo."
                : "Los ajustes corrigen el saldo para cuadrar con el banco; no cuentan como ingreso ni gasto."}
            </p>
          </CardContent>
        </Card>
        <DeleteButton id={txn.id} label={txn.transferId ? "Eliminar transferencia (ambas cuentas)" : "Eliminar ajuste"} />
      </div>
    );
  }

  const data = await loadCaptureData(txn.accountId);
  const isRefund = txn.type === "expense" ? txn.amount > 0 : txn.amount < 0;
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title="Editar movimiento" subtitle="Movimientos" />
      <Card>
        <CardContent className="pt-5">
          <CaptureForm
            {...data}
            today={todayIso()}
            initial={{
              id: txn.id,
              kind: txn.type,
              amount: formatCentsInput(txn.amount),
              accountId: txn.accountId,
              categoryId: txn.categoryId,
              date: txn.date,
              merchant: txn.merchant,
              description: txn.description,
              isRefund,
            }}
          />
        </CardContent>
      </Card>
      <DeleteButton id={txn.id} label="Eliminar movimiento" />
    </div>
  );
}
