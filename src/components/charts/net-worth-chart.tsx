"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/finance/money";

type Point = { month: string; netWorth: number };

const monthShort = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const label = (m: string, fmt: Intl.DateTimeFormat) => fmt.format(new Date(`${m}-01T00:00:00Z`));

/** Patrimonio neto mensual: una serie, área con lavado al 10 %, crosshair + tooltip, tabla accesible. */
export function NetWorthChart({ data }: { data: Point[] }) {
  // Margen explícito: con una serie plana, el dominio "auto" produce ticks repetidos ("$35 k" ×5).
  const values = data.map((p) => p.netWorth);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : 0;
  const pad = Math.max((max - min) * 0.15, Math.abs(max) * 0.1, 100_000);
  // 4 ticks equiespaciados en múltiplos de $1,000.
  const interval = Math.ceil((max - min + 2 * pad) / 3 / 100_000) * 100_000;
  const low = Math.floor((min - pad) / 100_000) * 100_000;
  const ticks = [0, 1, 2, 3].map((i) => low + i * interval);
  const domain: [number, number] = [ticks[0], ticks[3]];
  return (
    <figure className="grid gap-2">
      <div className="h-44 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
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
              width={64}
              tickFormatter={(v: number) => formatMoney(v, "MXN", { compact: true })}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              domain={domain}
              ticks={ticks}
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
