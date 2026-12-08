import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, type LucideIcon } from "lucide-react";
import type { Alert } from "@/lib/finance/cards";
import { cn } from "@/lib/utils";

const LEVELS: Record<Alert["level"], { icon: LucideIcon; label: string; className: string }> = {
  critical: { icon: AlertOctagon, label: "Urgente", className: "text-red-700 dark:text-red-400" },
  warning: { icon: AlertTriangle, label: "Atención", className: "text-amber-700 dark:text-amber-400" },
  info: { icon: Info, label: "Aviso", className: "text-sky-700 dark:text-sky-400" },
  good: { icon: CheckCircle2, label: "Bien", className: "text-emerald-700 dark:text-emerald-400" },
};

const ORDER: Alert["level"][] = ["critical", "warning", "info", "good"];

/** Alertas con ícono + etiqueta (nunca solo color). */
export function AlertList({ alerts }: { alerts: Alert[] }) {
  if (alerts.length === 0) return null;
  const sorted = [...alerts].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));
  return (
    <ul className="grid gap-2" aria-label="Alertas">
      {sorted.map((a) => {
        const { icon: Icon, label, className } = LEVELS[a.level];
        const body = (
          <>
            <Icon className={cn("mt-0.5 size-5 shrink-0", className)} aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-medium">
                <span className={cn("mr-1.5 text-xs font-semibold uppercase tracking-wide", className)}>{label}</span>
                {a.title}
              </span>
              <span className="block text-sm text-muted-foreground">{a.detail}</span>
            </span>
          </>
        );
        return (
          <li key={a.title} className="rounded-2xl border border-border/60 bg-card shadow-sm">
            {a.href ? (
              <Link href={a.href} className="flex gap-3 p-4 hover:bg-muted/50 rounded-2xl">
                {body}
              </Link>
            ) : (
              <div className="flex gap-3 p-4">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
