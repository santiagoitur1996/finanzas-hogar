"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/finance/money";

type Point = { month: string; netWorth: number };

const monthShort = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const label = (m: string, fmt: Intl.DateTimeFormat) => fmt.format(new Date(`${m}-01T00:00:00Z`));

/** Patrimonio neto mensual: una serie, área con lavado al 10 %, crosshair + tooltip, tabla accesible. */
export function NetWorthChart({ data }: { data: Point[] }) {
  return (
    <figure className="grid gap-2">
      <div className="h-44 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="month"
              tickFormatter={(m: string) => label(m, monthShort)}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              minTickGap={16}
            />
            <YAxis
              width={56}
              tickFormatter={(v: number) => formatMoney(v, "MXN", { compact: true })}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              domain={["auto", "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Point | undefined;
                if (!active || !p) return null;
                return (
                  <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
                    <p className="capitalize text-muted-foreground">{label(p.month, monthLong)}</p>
                    <p className="tabular font-medium text-foreground">{formatMoney(p.netWorth)}</p>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="netWorth"
              stroke="var(--series-1)"
              strokeWidth={2}
              fill="var(--series-1)"
              fillOpacity={0.1}
              activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2, fill: "var(--series-1)" }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>Patrimonio neto al cierre de cada mes</caption>
          <tbody>
            {data.map((p) => (
              <tr key={p.month}>
                <th scope="row">{label(p.month, monthLong)}</th>
                <td>{formatMoney(p.netWorth)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
