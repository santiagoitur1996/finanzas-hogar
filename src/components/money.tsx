import { formatMoney, type Cents } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

/**
 * Monto con cifras tabulares.
 * - `signed`: antepone "+" a los positivos (listas de movimientos).
 * - `tone="flow"`: positivos en verde (ingresos/abonos).
 */
export function Money({
  cents,
  className,
  tone = "plain",
  signed = false,
  compact = false,
}: {
  cents: number;
  className?: string;
  tone?: "plain" | "flow";
  signed?: boolean;
  compact?: boolean;
}) {
  const text = formatMoney(cents + 0, "MXN", { compact }); // + 0 evita "-$0.00"
  return (
    <span className={cn("tabular whitespace-nowrap", tone === "flow" && cents > 0 && "text-emerald-600 dark:text-emerald-400", className)}>
      {signed && cents > 0 ? `+${text}` : text}
    </span>
  );
}

/** Centavos → texto para precargar un input ("1234.50"). */
export function formatCentsInput(cents: Cents): string {
  const abs = Math.abs(cents);
  return `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
