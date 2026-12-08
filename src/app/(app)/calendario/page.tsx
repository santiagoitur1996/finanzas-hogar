import type { Metadata } from "next";
import { CalendarDays, CreditCard, Landmark, PiggyBank, Plane, Repeat, type LucideIcon } from "lucide-react";
import { Money } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { ScopeToggle } from "@/components/scope-toggle";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getCashflow } from "@/lib/db/cashflow";
import { parseScope } from "@/lib/db/finance";
import { addDays } from "@/lib/finance/dates";
import { calendarWeeks, type CashEventKind } from "@/lib/finance/sts";
import { shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Calendario" };

const KIND: Record<CashEventKind, { icon: LucideIcon; label: string }> = {
  income: { icon: Landmark, label: "Ingreso" },
  card: { icon: CreditCard, label: "Tarjeta" },
  recurring: { icon: Repeat, label: "Fijo" },
  contribution: { icon: PiggyBank, label: "Apartado" },
  trip: { icon: Plane, label: "Proveedor" },
};

const dayFmt = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default async function CalendarPage({ searchParams }: PageProps<"/calendario">) {
  const ctx = await requireHousehold();
  const scope = parseScope((await searchParams).vista);
  const { events, today } = await getCashflow(scope, 90);
  const weeks = calendarWeeks(events, today, addDays(today, 90));

  return (
    <div className="grid gap-6">
      <PageHeader title="Calendario" subtitle="Próximos 90 días" actions={<ScopeToggle scope={scope} basePath="/calendario" hasPartner={ctx.members.length > 1} />} />
      <p className="text-sm text-muted-foreground">
        Ingresos confirmados, pagos de tarjeta (incluye MSI), gastos fijos, aportaciones planeadas a metas y pagos a proveedores de la luna de miel.
        Los pagos a proveedores salen del apartado de la meta, por eso no restan de Safe to Spend.
      </p>
      {events.length === 0 ? (
        <Card>
          <CardContent className="flex items-center gap-3 p-5 text-sm text-muted-foreground">
            <CalendarDays className="size-5" aria-hidden /> Registra tu nómina y gastos fijos como recurrentes y configura tus tarjetas para ver tu calendario.
          </CardContent>
        </Card>
      ) : (
        weeks
          .filter((w) => w.events.length > 0)
          .map((w) => (
            <Card key={w.start}>
              <CardHeader className="pb-2">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                  <span>Semana del {shortDate(w.start)}</span>
                  <span className="flex items-center gap-2 font-normal">
                    {w.heavy && <Badge variant="warning">Semana pesada</Badge>}
                    <span>
                      sale <Money cents={w.outflow} className="font-medium text-foreground" />
                      {w.inflow > 0 && (
                        <>
                          {" "}· entra <Money cents={w.inflow} className="font-medium text-foreground" />
                        </>
                      )}
                    </span>
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y divide-border/60">
                  {w.events.map((e, i) => {
                    const k = KIND[e.kind];
                    const Icon = k.icon;
                    return (
                      <li key={`${e.date}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                        <Icon className="size-4 shrink-0 text-muted-foreground" aria-label={k.label} />
                        <span className="w-24 shrink-0 capitalize text-muted-foreground">{dayFmt.format(new Date(`${e.date}T00:00:00Z`)).replace(".", "")}</span>
                        <span className="min-w-0 flex-1 truncate">
                          {e.label}
                          {e.informational && <span className="text-muted-foreground"> · del apartado</span>}
                        </span>
                        <Money cents={e.amount} tone="flow" signed />
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ))
      )}
    </div>
  );
}
