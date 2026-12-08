import { HEALTH_TIER_LABELS, MIN_COVERED_WEIGHT, type HealthComponent, type HealthScore } from "@/lib/finance/health";
import { cn } from "@/lib/utils";

const TIER_CLASS = {
  solid: "text-emerald-700 dark:text-emerald-400",
  stable: "text-sky-700 dark:text-sky-400",
  fragile: "text-amber-700 dark:text-amber-400",
  risk: "text-red-700 dark:text-red-400",
} as const;

export function formatHealthValue(c: HealthComponent): string {
  if (c.value === null) return "Sin datos";
  if (c.key === "emergency") return `${(c.value / 100).toFixed(1)} meses`;
  if (c.key === "goal" && c.value >= 11000) return c.value === 11000 ? "≥ 110 %" : `${Math.round(c.value / 100)} %`;
  return `${(c.value / 100).toFixed(c.key === "savings" ? 1 : 0)} %`;
}

/** Puntaje grande con su nivel en texto (el color nunca va solo). */
export function HealthHeadline({ health }: { health: HealthScore }) {
  if (health.score === null)
    return (
      <div>
        <p className="text-lg font-semibold">Datos insuficientes</p>
        <p className="text-sm text-muted-foreground">
          {health.coveredWeight} de 100 puntos medibles; el puntaje aparece con al menos {MIN_COVERED_WEIGHT}. Registra ingresos fijos, tarjetas o tu meta para completarlo.
        </p>
      </div>
    );
  return (
    <p className="flex items-baseline gap-2">
      <span className="text-3xl font-semibold tabular">{health.score}</span>
      <span className="text-sm text-muted-foreground">/ 100</span>
      <span className={cn("text-sm font-semibold", TIER_CLASS[health.tier!])}>{HEALTH_TIER_LABELS[health.tier!]}</span>
    </p>
  );
}

/** Cada componente: valor, puntos/peso y barra de puntos. */
export function HealthBreakdown({ health, compact = false }: { health: HealthScore; compact?: boolean }) {
  return (
    <ul className="grid gap-3">
      {health.components.map((c) => (
        <li key={c.key} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span>{c.label}</span>
            <span className="tabular text-muted-foreground">
              {formatHealthValue(c)} · <span className="font-medium text-foreground">{c.points === null ? "—" : c.points}</span>/{c.weight}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded bg-muted" aria-hidden>
            {c.points !== null && <div className="h-full rounded bg-[var(--series-1)]" style={{ width: `${(c.points * 100) / c.weight}%` }} />}
          </div>
          {!compact && <p className="text-xs text-muted-foreground">{c.rule}</p>}
        </li>
      ))}
    </ul>
  );
}
