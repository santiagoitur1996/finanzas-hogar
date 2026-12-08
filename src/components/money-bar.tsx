import { Money } from "@/components/money";
import type { Liquidity } from "@/lib/finance/sts";

/**
 * "Mi dinero": barra apilada de la liquidez (libre | comprometido | apartado | fondo de emergencia).
 * Composición = barra apilada; cada segmento lleva su leyenda con monto (el color nunca va solo).
 * Si lo libre es negativo, la barra muestra lo que sí está cubierto y el déficit se anuncia en texto.
 */
export function MoneyBar({ liquidity }: { liquidity: Liquidity }) {
  const parts = [
    { key: "free", label: "Libre disposición", value: liquidity.free, color: "var(--series-1)" },
    { key: "committed", label: "Comprometido hasta el próximo ingreso", value: liquidity.committed, color: "var(--series-2)" },
    { key: "allocated", label: "Apartado a metas", value: liquidity.allocated, color: "var(--series-3)" },
    { key: "emergency", label: "Fondo de emergencia", value: liquidity.emergency, color: "var(--series-4)" },
  ];
  const positive = parts.filter((p) => p.value > 0);
  const total = positive.reduce((s, p) => s + p.value, 0);
  return (
    <div className="grid gap-3">
      {total > 0 && (
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded" aria-hidden>
          {positive.map((p) => (
            <div key={p.key} className="h-full first:rounded-l last:rounded-r" style={{ width: `${(p.value * 100) / total}%`, minWidth: 4, background: p.color }} />
          ))}
        </div>
      )}
      <dl className="grid gap-1 text-sm">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} aria-hidden />
              {p.label}
            </dt>
            <dd className={p.value < 0 ? "font-medium text-red-700 dark:text-red-400" : undefined}>
              <Money cents={p.value} />
            </dd>
          </div>
        ))}
      </dl>
      {liquidity.free < 0 && (
        <p className="text-sm text-red-700 dark:text-red-400">
          Déficit: lo comprometido y apartado supera tu saldo líquido por <Money cents={-liquidity.free} />.
        </p>
      )}
    </div>
  );
}
