import { cn } from "@/lib/utils";

/** Utilización de la línea de crédito. Umbrales: 30 % (sana) y 50 % (alta). */
export function UtilizationMeter({ bp, className }: { bp: number; className?: string }) {
  const pct = Math.min(100, Math.max(0, bp / 100));
  const tone = bp >= 5000 ? "bg-red-500" : bp >= 3000 ? "bg-amber-500" : "bg-[var(--series-1)]";
  return (
    <div className={cn("grid gap-1", className)}>
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label="Utilización de la línea"
        className="relative h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
        <div className="absolute inset-y-0 left-[30%] w-0.5 bg-card" aria-hidden />
      </div>
    </div>
  );
}
