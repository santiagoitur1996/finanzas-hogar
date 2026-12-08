import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { todayIso } from "@/lib/finance/dates";
import { CaptureForm } from "../capture-form";
import { loadCaptureData } from "../capture-data";

export const metadata: Metadata = { title: "Registrar movimiento" };

export default async function NewTransactionPage({ searchParams }: PageProps<"/movimientos/nuevo">) {
  const { cuenta, guardado } = await searchParams;
  const data = await loadCaptureData(typeof cuenta === "string" ? cuenta : undefined);

  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title="Registrar" subtitle="Movimientos" />
      {data.accounts.length === 0 ? (
        <EmptyState
          title="Primero registra una cuenta"
          body="Cada movimiento sale de o entra a una cuenta (débito, efectivo, tarjeta…)."
          action={
            <Button asChild>
              <Link href="/cuentas/nueva">Agregar cuenta</Link>
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <CaptureForm key={String(guardado)} {...data} today={todayIso()} saved={Boolean(guardado)} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
