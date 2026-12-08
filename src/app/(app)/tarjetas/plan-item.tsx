import Link from "next/link";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { StoredPlan } from "@/lib/db/cards";
import type { PlanStatus } from "@/lib/finance/msi";
import { shortDate } from "@/lib/format";
import { deleteExistingPlan, reopenPlan } from "./actions";
import { PayoffForm } from "./card-forms";

/** Un plan MSI: avance, mensualidad, saldo pendiente y liquidación anticipada. */
export function PlanItem({ status, cardName, today, canEdit }: { status: PlanStatus; cardName?: string; today: string; canEdit: boolean }) {
  const plan = status.plan as StoredPlan;
  const total = plan.months;
  const pct = Math.round((status.paidCount / total) * 100);
  return (
    <li className="grid gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{plan.concept}</p>
          <p className="text-sm text-muted-foreground">
            {[plan.merchant, cardName, `${total} MSI de `].filter(Boolean).join(" · ")}
            <Money cents={plan.originalAmount} />
          </p>
        </div>
        <div className="text-right">
          <Money cents={status.monthly} className="font-semibold" />
          <p className="text-xs text-muted-foreground">al mes</p>
        </div>
      </div>
      <div
        role="meter"
        aria-label={`Pagadas ${status.paidCount} de ${total}`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={status.paidCount}
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">
          {status.paidCount} de {total} pagadas · pendiente <Money cents={status.pendingAmount} />
        </span>
        {status.finished ? (
          <Badge variant="success">Terminado</Badge>
        ) : plan.closedAt ? (
          <Badge variant="secondary">Liquidado el {shortDate(plan.closedAt)}</Badge>
        ) : (
          <span className="text-muted-foreground">
            Siguiente {status.nextInstallment && shortDate(status.nextInstallment.dueDate)} · termina {shortDate(status.payoffDueDate)}
          </span>
        )}
      </div>
      {canEdit && !status.finished && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Opciones</summary>
          <div className="mt-3 grid gap-3">
            {plan.closedAt ? (
              <form action={reopenPlan}>
                <input type="hidden" name="id" value={plan.id} />
                <Button type="submit" size="sm" variant="ghost">
                  Deshacer liquidación
                </Button>
              </form>
            ) : (
              <PayoffForm planId={plan.id} today={today} />
            )}
            {plan.purchaseTransactionId ? (
              <p className="text-muted-foreground">
                Para corregir monto o plazo, elimina la{" "}
                <Link href={`/movimientos/${plan.purchaseTransactionId}`} className="underline underline-offset-4">
                  compra
                </Link>{" "}
                y regístrala de nuevo.
              </p>
            ) : (
              <form action={deleteExistingPlan}>
                <input type="hidden" name="id" value={plan.id} />
                <Button type="submit" size="sm" variant="ghost">
                  Eliminar este MSI
                </Button>
              </form>
            )}
          </div>
        </details>
      )}
    </li>
  );
}
