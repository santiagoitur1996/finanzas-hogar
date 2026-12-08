import type { Metadata } from "next";
import Link from "next/link";
import { CloseButton } from "@/components/close-button";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { todayIso } from "@/lib/finance/dates";
import { CaptureForm } from "../capture-form";
import { loadCaptureData } from "../capture-data";

export const metadata: Metadata = { title: "Registrar movimiento" };

export default async function NewTransactionPage({ searchParams }: PageProps<"/movimientos/nuevo">) {
  const { cuenta, guardado, tipo, hacia, monto } = await searchParams;
  const data = await loadCaptureData(typeof cuenta === "string" ? cuenta : undefined);
  // Pago de tarjeta: transferencia prellenada hacia la tarjeta, desde una cuenta que no sea deuda.
  const prefill =
    tipo === "transferencia"
      ? {
          kind: "transfer" as const,
          toAccountId: typeof hacia === "string" ? hacia : undefined,
          amount: typeof monto === "string" && /^\d+(\.\d{1,2})?$/.test(monto) ? monto : undefined,
        }
      : undefined;
  if (prefill?.toAccountId && prefill.toAccountId === data.defaultAccountId) {
    data.defaultAccountId = data.accounts.find((a) => !a.isLiability)?.id ?? data.defaultAccountId;
  }

  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title="Registrar" subtitle="Movimientos" actions={<CloseButton href="/movimientos" />} />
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
            <CaptureForm key={String(guardado)} {...data} today={todayIso()} saved={Boolean(guardado)} prefill={prefill} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
