import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AlertList } from "@/components/alert-list";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { UtilizationMeter } from "@/components/utilization-meter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getCardViews, type CardView } from "@/lib/db/cards";
import { sum } from "@/lib/finance/money";
import { daysLeftLabel, percentFromBp, shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Tarjetas" };

function CardRow({ view }: { view: CardView }) {
  const { account, details, status } = view;
  const pendingMsi = view.plans.filter((p) => !p.finished).length;
  return (
    <Link href={`/tarjetas/${account.id}`} className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-ring">
      <Card className="transition-colors hover:bg-muted/40">
        <CardContent className="grid gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {account.name}
                {details?.last4 && <span className="text-muted-foreground"> ·· {details.last4}</span>}
              </p>
              <p className="text-sm text-muted-foreground">
                {[account.institution, !account.isMine && account.ownerName].filter(Boolean).join(" · ") || "Tarjeta de crédito"}
              </p>
            </div>
            <div className="text-right">
              <Money cents={view.debt} className="text-lg font-semibold" />
              <p className="text-xs text-muted-foreground">deuda total</p>
            </div>
          </div>

          {!status || !details ? (
            <p className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Configura día de corte y límite para calcular tus pagos.</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </p>
          ) : (
            <>
              <UtilizationMeter bp={status.utilizationBp} />
              <p className="text-xs text-muted-foreground">
                {percentFromBp(status.utilizationBp)} de <Money cents={details.creditLimit} /> · disponible <Money cents={status.available} />
              </p>
              <div className="grid gap-1 rounded-xl bg-muted/50 p-3 text-sm">
                {status.current.remaining > 0 ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span>
                      Para no generar intereses
                      {status.current.source === "estimate" && <span className="text-muted-foreground"> (estimado)</span>}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <Money cents={status.current.remaining} className="font-semibold" />
                      <span className={status.current.overdue ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}>
                        {shortDate(status.current.dueDate)} · {daysLeftLabel(status.current.daysLeft)}
                      </span>
                    </span>
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    Pago del corte del {shortDate(status.lastClosing)} cubierto.
                  </p>
                )}
                <p className="text-muted-foreground">
                  Próximo corte {shortDate(status.nextClosing)} · acumulado <Money cents={status.nextProjected} />
                  {pendingMsi > 0 && ` · ${pendingMsi} MSI activo${pendingMsi === 1 ? "" : "s"}`}
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}

export default async function CardsPage() {
  const views = (await getCardViews()).filter((v) => !v.account.archived);
  const alerts = views.flatMap((v) => v.alerts);
  const toPay = sum(views.map((v) => v.status?.current.remaining ?? 0));

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Tarjetas"
        subtitle="Crédito"
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/cuentas/nueva?tipo=credit_card">Agregar tarjeta</Link>
          </Button>
        }
      />
      {views.length === 0 ? (
        <EmptyState
          title="Aún no registras tarjetas"
          body="Agrega tu tarjeta con la deuda de hoy (incluido el saldo a MSI). Después configuras corte, límite y tus MSI."
          action={
            <Button asChild>
              <Link href="/cuentas/nueva?tipo=credit_card">Agregar tarjeta</Link>
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Deuda en tarjetas</p>
                <Money cents={sum(views.map((v) => v.debt))} className="text-2xl font-semibold" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Por pagar de cortes ya cerrados</p>
                <Money cents={toPay} className="text-2xl font-semibold" />
                {toPay === 0 && <Badge variant="success" className="ml-2">Al corriente</Badge>}
              </CardContent>
            </Card>
          </section>
          <AlertList alerts={alerts} />
          <section className="grid gap-3">
            {views.map((v) => (
              <CardRow key={v.account.id} view={v} />
            ))}
          </section>
          <p className="text-xs text-muted-foreground">
            El pago para no generar intereses es una estimación hasta que captures tu estado de cuenta: el dato del banco siempre prevalece.
          </p>
        </>
      )}
    </div>
  );
}
