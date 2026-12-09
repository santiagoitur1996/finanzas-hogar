import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import type { QuincenaPlan } from "@/lib/finance/paycycle";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS: Record<QuincenaPlan["status"], { label: string; variant: "success" | "warning" | "danger" | "secondary" }> = {
  ok: { label: "En plan", variant: "success" },
  watch: { label: "Atención", variant: "warning" },
  over: { label: "Excedido", variant: "danger" },
  no_income: { label: "Sin ingreso", variant: "secondary" },
};

export function periodLabel(plan: Pick<QuincenaPlan, "period">) {
  return `${shortDate(plan.period.start)} – ${shortDate(plan.period.end)}`;
}

/** Barra de salidas: gastado vs presupuesto, con marca del ritmo parejo a hoy. El texto lleva los montos. */
export function SalidasMeter({ plan }: { plan: QuincenaPlan }) {
  const budget = plan.discretionaryBudget;
  const pct = budget > 0 ? Math.min(100, (plan.spent * 100) / budget) : plan.spent > 0 ? 100 : 0;
  const pace = budget > 0 ? Math.min(100, (plan.expectedByToday * 100) / budget) : 0;
  const tone = plan.status === "over" ? "bg-red-500" : plan.status === "watch" ? "bg-amber-500" : "bg-[var(--series-1)]";
  const s = STATUS[plan.status];
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm">
          <span className="font-medium">Salidas:</span> <Money cents={plan.spent} /> de <Money cents={budget} />
        </p>
        <Badge variant={s.variant}>{s.label}</Badge>
      </div>
      <div
        role="meter"
        aria-label="Salidas gastadas de la quincena"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="relative h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
        {budget > 0 && <div className="absolute inset-y-0 w-0.5 bg-foreground/60" style={{ left: `${pace}%` }} aria-hidden />}
      </div>
      <p className="text-sm text-muted-foreground">
        {plan.remaining >= 0 ? (
          <>
            Te quedan <Money cents={plan.remaining} className="font-medium text-foreground" /> para {plan.period.daysLeft}{" "}
            {plan.period.daysLeft === 1 ? "día" : "días"} (<Money cents={plan.dailyRemaining} /> diarios). La marca indica lo que llevarías gastando
            parejo a hoy.
          </>
        ) : (
          <>
            Te pasaste por <Money cents={-plan.remaining} className="font-medium text-red-700 dark:text-red-400" />.
          </>
        )}
      </p>
    </div>
  );
}

/** Reparto de la quincena: ingreso → fijos → tarjetas → ahorro → salidas → margen. */
export function QuincenaBuckets({ plan }: { plan: QuincenaPlan }) {
  const rows: { label: string; value: number; sign: "+" | "−" | "=" }[] = [
    { label: "Ingreso de la quincena", value: plan.income, sign: "+" },
    { label: "Gastos fijos", value: plan.fixed, sign: "−" },
    { label: "Pagos de tarjeta y MSI", value: plan.cards, sign: "−" },
    { label: "Ahorro fijo", value: plan.savings, sign: "−" },
  ];
  return (
    <dl className="grid gap-1.5 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-2">
          <dt className="text-muted-foreground">
            <span className="mr-1.5 inline-block w-3 text-center" aria-hidden>
              {r.sign}
            </span>
            {r.label}
          </dt>
          <dd>
            <Money cents={r.value} />
          </dd>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-1.5 font-medium">
        <dt>
          <span className="mr-1.5 inline-block w-3 text-center" aria-hidden>
            =
          </span>
          Disponible para salidas y margen
        </dt>
        <dd className={plan.available < 0 ? "text-red-700 dark:text-red-400" : undefined}>
          <Money cents={plan.available} />
        </dd>
      </div>
      {plan.available < plan.discretionaryLimit && plan.carryover > 0 && (
        <>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">
              <span className="mr-1.5 inline-block w-3 text-center" aria-hidden>
                +
              </span>
              Saldo libre al inicio de la quincena
            </dt>
            <dd>
              <Money cents={plan.carryover} />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 font-medium">
            <dt>
              <span className="mr-1.5 inline-block w-3 text-center" aria-hidden>
                =
              </span>
              Contando tu saldo
            </dt>
            <dd className={plan.funds < 0 ? "text-red-700 dark:text-red-400" : undefined}>
              <Money cents={plan.funds} />
            </dd>
          </div>
        </>
      )}
      <div className="flex items-center justify-between gap-2">
        <dt className="text-muted-foreground">
          <span className="mr-1.5 inline-block w-3 text-center" aria-hidden>
            −
          </span>
          Tope de salidas
        </dt>
        <dd>
          <Money cents={plan.discretionaryLimit} />
        </dd>
      </div>
      <div className="flex items-center justify-between gap-2 font-medium">
        <dt>
          <span className="mr-1.5 inline-block w-3 text-center" aria-hidden>
            =
          </span>
          {plan.margin >= 0 ? "Margen (te sobra)" : plan.carryover > 0 && plan.balanceAfter >= 0 ? "Saldo libre que te quedaría" : "Faltante para tu tope"}
        </dt>
        <dd className={(plan.margin >= 0 ? plan.margin : plan.balanceAfter) < 0 ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}>
          <Money cents={plan.margin >= 0 ? plan.margin : plan.carryover > 0 ? plan.balanceAfter : plan.margin} />
        </dd>
      </div>
    </dl>
  );
}
