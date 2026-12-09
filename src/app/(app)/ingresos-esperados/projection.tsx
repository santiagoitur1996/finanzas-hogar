import Link from "next/link";
import { Money } from "@/components/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProjectionMonth } from "@/lib/finance/projection";
import { monthLabel, shortDate } from "@/lib/format";

/** Proyección por mes: lo seguro y lo que quedaría si entran las comisiones esperadas (BUSINESS_RULES §12). */
export function ProjectionTable({ rows, hasPlan }: { rows: ProjectionMonth[]; hasPlan: boolean }) {
  const noIncome = rows.every((r) => r.income === 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Proyección por mes</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm text-muted-foreground">
          Cuánto te quedaría cada mes solo con lo seguro (nómina confirmada) y cuánto si llegan las comisiones esperadas. Es una proyección:
          no cambia tu Safe to Spend ni tu quincena.
        </p>
        {noIncome && (
          <p className="text-sm text-amber-700 dark:text-amber-400">
            No hay nómina confirmada en tus cuentas de débito: agrégala en{" "}
            <Link href="/movimientos/recurrentes/nueva" className="underline">
              Recurrentes
            </Link>{" "}
            (quincenal, Confirmado) para que la proyección tenga ingreso seguro.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((r) => (
            <section key={r.month} aria-label={`Proyección de ${monthLabel(r.month)}`} className="grid gap-1.5 rounded-xl border border-border p-4 text-sm">
              <h3 className="font-medium">
                {monthLabel(r.month)}
                {r.partial && <span className="font-normal text-muted-foreground"> · del {shortDate(r.from)} a fin de mes</span>}
              </h3>
              <dl className="grid gap-1">
                <Row label="Ingreso seguro" value={r.income} />
                <Row label="− Gastos fijos" value={r.fixed} />
                <Row label="− Tarjetas y MSI" value={r.cards} />
                <Row label="− Ahorro fijo" value={r.savings} />
                {hasPlan && <Row label={r.partial ? "− Salidas (lo que queda)" : "− Salidas (tope × 2)"} value={r.salidas} />}
                <div className="flex justify-between gap-2 border-t border-border/60 pt-1 font-medium">
                  <dt>Te quedaría (seguro)</dt>
                  <dd className={r.secure < 0 ? "text-red-700 dark:text-red-400" : undefined}>
                    <Money cents={r.secure} />
                  </dd>
                </div>
                <Row label="+ Comisiones esperadas" value={r.expected} />
                {r.expectedToGoal > 0 && <Row label="− De ellas, a metas" value={r.expectedToGoal} />}
                <div className="flex justify-between gap-2 font-semibold">
                  <dt>Con comisiones (libre)</dt>
                  <dd className={r.withExpected < 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
                    <Money cents={r.withExpected} />
                  </dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Tarjetas: estados de cuenta capturados, lo acumulado en el ciclo abierto y mensualidades MSI; las compras nuevas a meses o fuera de tus
          salidas no están incluidas. {hasPlan ? "Las salidas usan tu tope por quincena." : "Arma tu plan de quincena para incluir tus salidas."}
        </p>
      </CardContent>
    </Card>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        <Money cents={value} />
      </dd>
    </div>
  );
}
