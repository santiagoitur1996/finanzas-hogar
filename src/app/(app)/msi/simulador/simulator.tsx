"use client";

import { useMemo, useState } from "react";
import { Money } from "@/components/money";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { monthKey } from "@/lib/finance/dates";
import { parseCents, sum } from "@/lib/finance/money";
import { commitmentsByMonth, committedIncomeBp, schedule, simulateMsi, type CardCycle } from "@/lib/finance/msi";
import { longDate, monthLabel, percentFromBp } from "@/lib/format";
import { MSI_MONTHS } from "@/lib/validation/finance";

type SimCard = CardCycle & { id: string; name: string };

function toCents(v: string): number | null {
  try {
    const c = parseCents(v);
    return c > 0 ? c : null;
  } catch {
    return null;
  }
}

function toBp(v: string): number {
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : 0;
}

/** Simulador local: no guarda nada. Usa el mismo motor que el resto de la app. */
export function MsiSimulator({
  cards,
  today,
  existing,
  income,
  fixed,
  defaultYieldBp,
}: {
  cards: SimCard[];
  today: string;
  existing: { month: string; amount: number }[];
  income: number;
  fixed: number;
  defaultYieldBp: number | null;
}) {
  const [price, setPrice] = useState("");
  const [months, setMonths] = useState("12");
  const [discount, setDiscount] = useState("0");
  const [yieldPct, setYieldPct] = useState(defaultYieldBp != null ? String(defaultYieldBp / 100) : "");
  const [cardId, setCardId] = useState(cards[0]?.id ?? "");

  const cents = toCents(price);
  const n = Number(months);
  const sim = useMemo(
    () => (cents ? simulateMsi({ price: cents, months: n, cashDiscountBp: toBp(discount), annualYieldBp: toBp(yieldPct) }) : null),
    [cents, n, discount, yieldPct],
  );

  const impact = useMemo(() => {
    const card = cards.find((c) => c.id === cardId);
    if (!cents || !card) return null;
    const items = schedule({ id: "sim", cardId: card.id, concept: "", originalAmount: cents, purchaseDate: today, months: n }, card);
    const added = commitmentsByMonth(items, monthKey(today), 12);
    const peak = added.reduce((best, m, i) => {
      const total = m.amount + (existing[i]?.amount ?? 0);
      return total > best.total ? { month: m.month, total } : best;
    }, { month: added[0].month, total: 0 });
    return { first: items[0], last: items.at(-1)!, peak };
  }, [cents, n, cardId, cards, existing, today]);

  const before = committedIncomeBp(existing[0]?.amount ?? 0, fixed, income);
  const peakBp = impact ? committedIncomeBp(impact.peak.total, fixed, income) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="price">Precio de la compra</Label>
          <Input id="price" inputMode="decimal" placeholder="0.00" value={price} onChange={(e) => setPrice(e.target.value)} autoFocus />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="months">Plazo</Label>
            <NativeSelect id="months" value={months} onChange={(e) => setMonths(e.target.value)}>
              {MSI_MONTHS.map((m) => (
                <option key={m} value={m}>
                  {m} meses
                </option>
              ))}
            </NativeSelect>
          </div>
          {cards.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor="card">Tarjeta</Label>
              <NativeSelect id="card" value={cardId} onChange={(e) => setCardId(e.target.value)}>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="discount">Descuento de contado %</Label>
            <Input id="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="yield">Rendimiento de tu ahorro % anual</Label>
            <Input id="yield" inputMode="decimal" placeholder="Ej. 10" value={yieldPct} onChange={(e) => setYieldPct(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Nada de esto se guarda. Supuesto: si pagas a meses, el dinero sigue invertido y cada mes sale la mensualidad. No considera impuestos ni inflación.
        </p>
      </div>

      <div className="grid content-start gap-3" aria-live="polite">
        {!sim ? (
          <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Escribe un precio para ver el análisis.</p>
        ) : (
          <>
            <div className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm">
              <p className="text-sm text-muted-foreground">Mensualidad</p>
              <Money cents={sim.monthly} className="text-3xl font-semibold" />
              {impact && (
                <p className="text-sm text-muted-foreground">
                  Primera el {longDate(impact.first.dueDate)}, última en {monthLabel(monthKey(impact.last.dueDate)).toLowerCase()}
                </p>
              )}
            </div>
            <div className="grid gap-1 rounded-2xl border border-border/60 bg-card p-5 text-sm shadow-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Rendimiento por conservar tu dinero</span>
                <Money cents={sim.yieldBenefit} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Descuento si pagas de contado</span>
                <Money cents={sim.discount} />
              </div>
              <p className="mt-2 font-medium">
                {sim.msiAdvantage > 0 ? (
                  <>
                    MSI te conviene por <Money cents={sim.msiAdvantage} />, si pagas cada mensualidad completa y a tiempo.
                  </>
                ) : sim.msiAdvantage < 0 ? (
                  <>
                    De contado te ahorras <Money cents={-sim.msiAdvantage} /> más que con MSI.
                  </>
                ) : (
                  "Prácticamente da igual: decide por liquidez y flexibilidad."
                )}
              </p>
            </div>
            {impact && (
              <div className="grid gap-1 rounded-2xl border border-border/60 bg-card p-5 text-sm shadow-sm">
                <p className="text-muted-foreground">Impacto en tus compromisos</p>
                <p>
                  Tu mes más cargado de MSI sería {monthLabel(impact.peak.month).toLowerCase()} con <Money cents={impact.peak.total} className="font-semibold" />.
                </p>
                {before != null && peakBp != null ? (
                  <p className={peakBp >= 5000 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
                    Ingreso comprometido (fijos + MSI): {percentFromBp(before)} hoy → {percentFromBp(peakBp)} en ese mes.
                    {peakBp >= 5000 && " Arriba de 50 % reduce tu margen ante imprevistos y tu ahorro para la meta."}
                  </p>
                ) : (
                  <p className="text-muted-foreground">Registra tu nómina confirmada para ver qué % de tu ingreso quedaría comprometido.</p>
                )}
                {sum(existing.map((m) => m.amount)) > 0 && (
                  <p className="text-xs text-muted-foreground">Incluye las mensualidades de tus MSI actuales.</p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
