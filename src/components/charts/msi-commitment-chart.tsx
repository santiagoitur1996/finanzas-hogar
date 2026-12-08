"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/finance/money";

type Point = { month: string; amount: number };

const monthShort = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const label = (m: string, fmt: Intl.DateTimeFormat) => fmt.format(new Date(`${m}-01T00:00:00Z`));

/** Mensualidades MSI por mes de pago: una serie, barras delgadas con extremo redondeado, tooltip y tabla accesible. */
export function MsiCommitmentChart({ data }: { data: Point[] }) {
  return (
    <figure className="grid gap-2">
      <div className="h-44 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="month"
              tickFormatter={(m: string) => label(m, monthShort)}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              interval="preserveStartEnd"
              minTickGap={8}
            />
            <YAxis
              width={56}
              tickFormatter={(v: number) => formatMoney(v, "MXN", { compact: true })}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Point | undefined;
                if (!active || !p) return null;
                return (
                  <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
                    <p className="capitalize text-muted-foreground">{label(p.month, monthLong)}</p>
                    <p className="tabular font-medium text-foreground">{formatMoney(p.amount)} en mensualidades</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="amount" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>Mensualidades de meses sin intereses por mes de pago</caption>
          <tbody>
            {data.map((p) => (
              <tr key={p.month}>
                <th scope="row">{label(p.month, monthLong)}</th>
                <td>{formatMoney(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
