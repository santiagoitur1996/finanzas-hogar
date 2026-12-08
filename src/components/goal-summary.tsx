import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, type LucideIcon } from "lucide-react";
import { Money } from "@/components/money";
import { Card, CardContent } from "@/components/ui/card";
import type { GoalProgress, Risk } from "@/lib/finance/goals";
import { longDate, percentFromBp } from "@/lib/format";
import { cn } from "@/lib/utils";

const RISK: Record<Risk, { label: string; icon: LucideIcon; className: string }> = {
  done: { label: "Cumplida", icon: CheckCircle2, className: "text-emerald-700 dark:text-emerald-400" },
  low: { label: "Riesgo bajo", icon: CheckCircle2, className: "text-emerald-700 dark:text-emerald-400" },
  medium: { label: "Riesgo medio", icon: AlertTriangle, className: "text-amber-700 dark:text-amber-400" },
  high: { label: "Riesgo alto", icon: AlertOctagon, className: "text-red-700 dark:text-red-400" },
};

/** Riesgo con ícono + etiqueta + cobertura numérica (nunca solo color). */
export function RiskBadge({ progress }: { progress: GoalProgress }) {
  const r = RISK[progress.risk];
  const Icon = r.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium", r.className)}>
      <Icon className="size-3.5" aria-hidden />
      {r.label}
      {progress.coverageBp != null && progress.risk !== "done" && <span className="text-muted-foreground">· cobertura {percentFromBp(progress.coverageBp)}</span>}
    </span>
  );
}

export function ProgressBar({ bp, expectedBp, label }: { bp: number; expectedBp?: number; label: string }) {
  const pct = Math.min(100, Math.max(0, bp / 100));
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className="relative h-2 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${pct}%` }} />
      {expectedBp != null && (
        <div className="absolute inset-y-0 w-0.5 bg-foreground/60" style={{ left: `${Math.min(100, expectedBp / 100)}%` }} aria-hidden title="Avance esperado hoy" />
      )}
    </div>
  );
}

export function GoalCard({ href, name, subtitle, target, deadline, progress }: { href: string; name: string; subtitle?: string; target: number; deadline: string; progress: GoalProgress }) {
  const expectedBp = Math.round((progress.expectedToday * 10_000) / target);
  return (
    <Link href={href} className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-ring">
      <Card className="transition-colors hover:bg-muted/40">
        <CardContent className="grid gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{name}</p>
              <p className="text-sm text-muted-foreground">{subtitle ? `${subtitle} · ` : ""}al {longDate(deadline)}</p>
            </div>
            <div className="text-right">
              <Money cents={progress.progress} className="font-semibold" />
              <p className="text-xs text-muted-foreground">
                de <Money cents={target} />
              </p>
            </div>
          </div>
          <ProgressBar bp={progress.progressBp} expectedBp={expectedBp} label={`Avance de ${name}`} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">
              {percentFromBp(progress.progressBp)}
              {progress.pendingOwn > 0 && (
                <>
                  {" "}· faltan <Money cents={progress.pendingOwn} /> · <Money cents={progress.requiredMonthly} />/mes
                </>
              )}
            </span>
            <RiskBadge progress={progress} />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
