"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/finance/money";

type Point = { month: string; income: number; expense: number; net: number };

const monthShort = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const label = (m: string, fmt: Intl.DateTimeFormat) => fmt.format(new Date(`${m}-01T00:00:00Z`));

/** Ingresos vs gastos por mes: barras agrupadas (2 series), leyenda, tooltip por mes y tabla accesible. */
export function TrendChart({ data }: { data: Point[] }) {
  return (
    <figure className="grid gap-2">
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--series-1)]" /> Ingresos
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[var(--series-2)]" /> Gastos
        </span>
      </div>
      <div className="h-44 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="month" tickFormatter={(m: string) => label(m, monthShort)} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
            <YAxis width={56} tickFormatter={(v: number) => formatMoney(v, "MXN", { compact: true })} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Point | undefined;
                if (!active || !p) return null;
                return (
                  <div className="grid gap-0.5 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
                    <p className="capitalize text-muted-foreground">{label(p.month, monthLong)}</p>
                    <p className="tabular text-foreground">Ingresos {formatMoney(p.income)}</p>
                    <p className="tabular text-foreground">Gastos {formatMoney(p.expense)}</p>
                    <p className="tabular font-medium text-foreground">Ahorro {formatMoney(p.net)}</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="income" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="expense" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>Ingresos, gastos y ahorro por mes</caption>
          <thead>
            <tr>
              <th scope="col">Mes</th>
              <th scope="col">Ingresos</th>
              <th scope="col">Gastos</th>
              <th scope="col">Ahorro</th>
            </tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.month}>
                <th scope="row">{label(p.month, monthLong)}</th>
                <td>{formatMoney(p.income)}</td>
                <td>{formatMoney(p.expense)}</td>
                <td>{formatMoney(p.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
