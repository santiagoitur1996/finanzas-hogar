import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getAccounts, getAllTransactions, getCategories } from "@/lib/db/finance";
import { accountBalance, isLiability } from "@/lib/finance/accounts";
import type { ImportMapping } from "@/lib/finance/import";
import { shortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { importMappingSchema } from "@/lib/validation/finance";
import { undoImportAction } from "./actions";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Importar" };

type Batch = { id: string; account_id: string; member_id: string; file_name: string; mapping: unknown; row_count: number; created_at: string };

export default async function ImportPage({ searchParams }: PageProps<"/importar">) {
  const ctx = await requireHousehold();
  const { lote, deshecho, error } = await searchParams;
  const supabase = await createClient();
  const [accounts, categories, txns, { data: batches }] = await Promise.all([
    getAccounts(),
    getCategories(),
    getAllTransactions(),
    supabase.from("import_batches").select("id, account_id, member_id, file_name, mapping, row_count, created_at").order("created_at", { ascending: false }).limit(50),
  ]);
  const active = accounts.filter((a) => !a.archived);
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));

  // Último mapeo válido por cuenta (se propone en la siguiente importación).
  const savedMappings: Record<string, ImportMapping> = {};
  for (const b of (batches ?? []) as Batch[]) {
    if (savedMappings[b.account_id]) continue;
    const m = importMappingSchema.safeParse(b.mapping);
    if (m.success) savedMappings[b.account_id] = m.data;
  }

  const byId = new Map(categories.map((c) => [c.id, c]));
  const catOptions = categories
    .filter((c) => !c.archived)
    .map((c) => ({ id: c.id, kind: c.kind, label: c.parentId ? `${byId.get(c.parentId)?.name ?? ""} › ${c.name}` : c.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));

  const done = lote ? ((batches ?? []) as Batch[]).find((b) => b.id === lote) : undefined;
  const doneAccount = done ? active.find((a) => a.id === done.account_id) : undefined;

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader title="Importar estado de cuenta" subtitle="CSV o Excel" />

      {done && doneAccount && (
        <Card className="border-emerald-500/40">
          <CardContent className="grid gap-2 pt-5">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-5 text-accent" aria-hidden /> Importaste {done.row_count} movimientos en {doneAccount.name}.
            </p>
            <p className="text-sm text-muted-foreground">
              Saldo en la app: <Money cents={accountBalance(doneAccount, txns)} />. ¿Coincide con tu banco? Si no, concilia la diferencia (queda como ajuste visible).
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href={`/cuentas/${doneAccount.id}`}>Conciliar saldo</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/movimientos">Ver movimientos</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {deshecho && <p className="rounded-xl bg-muted px-4 py-3 text-sm">Importación deshecha: se borraron sus movimientos y los traspasos volvieron a su estado anterior.</p>}
      {typeof error === "string" && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {active.length === 0 ? (
        <EmptyState title="Primero registra una cuenta" body="Cada archivo se importa a una cuenta (débito, ahorro o tarjeta)." action={<Button asChild><Link href="/cuentas/nueva">Agregar cuenta</Link></Button>} />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <ImportWizard
              accounts={active.map((a) => ({ id: a.id, name: a.name, isLiability: isLiability(a.type) }))}
              categories={catOptions}
              savedMappings={savedMappings}
            />
          </CardContent>
        </Card>
      )}

      {batches && batches.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Importaciones anteriores</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border/60">
              {(batches as Batch[]).slice(0, 10).map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-medium">{accountName.get(b.account_id)}</span> · {b.file_name}
                    <span className="block text-xs text-muted-foreground">
                      {shortDate(b.created_at)} · {b.row_count} movimientos
                    </span>
                  </span>
                  {b.member_id === ctx.member.id && (
                    <form action={undoImportAction}>
                      <input type="hidden" name="batchId" value={b.id} />
                      <Button type="submit" size="sm" variant="ghost">
                        Deshacer
                      </Button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
