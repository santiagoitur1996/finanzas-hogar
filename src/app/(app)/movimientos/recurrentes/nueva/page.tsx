import type { Metadata } from "next";
import Link from "next/link";
import { CloseButton } from "@/components/close-button";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getAccounts, getCategories } from "@/lib/db/finance";
import { todayIso } from "@/lib/finance/dates";
import { RecurringForm } from "./recurring-form";

export const metadata: Metadata = { title: "Nueva regla recurrente" };

export default async function NewRecurringPage({ searchParams }: PageProps<"/movimientos/recurrentes/nueva">) {
  const { tipo } = await searchParams;
  const [accounts, categories] = await Promise.all([getAccounts(), getCategories()]);
  const active = accounts.filter((a) => !a.archived);
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title="Nueva regla recurrente" subtitle="Recurrentes" actions={<CloseButton href="/movimientos/recurrentes" />} />
      {active.length === 0 ? (
        <EmptyState title="Primero registra una cuenta" body="La regla necesita la cuenta donde se deposita o desde la que se paga." action={<Button asChild><Link href="/cuentas/nueva">Agregar cuenta</Link></Button>} />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <RecurringForm
              accounts={active.map((a) => ({ id: a.id, name: a.name }))}
              categories={categories.filter((c) => !c.archived).map((c) => ({ id: c.id, name: c.name, parentId: c.parentId, kind: c.kind }))}
              today={todayIso()}
              defaultType={tipo === "expense" ? "expense" : "income"}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
