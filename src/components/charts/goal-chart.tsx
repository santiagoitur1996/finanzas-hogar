"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatMoney } from "@/lib/finance/money";

type Point = { month: string; actual: number | null; ideal: number };

const monthShort = new Intl.DateTimeFormat("es-MX", { month: "short", year: "2-digit", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });
const label = (m: string, fmt: Intl.DateTimeFormat) => fmt.format(new Date(`${m}-01T00:00:00Z`));

/** Avance real vs ruta lineal hacia la meta: dos series, leyenda, tooltip y tabla accesible. */
export function GoalChart({ data }: { data: Point[] }) {
  // Con un solo punto real (meta que empieza este mes) la línea no se dibuja: mostrar el marcador.
  const singlePoint = data.filter((d) => d.actual !== null).length === 1;
  return (
    <figure className="grid gap-2">
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-[var(--series-1)]" /> Avance real
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0 w-4 border-t-2 border-dashed border-[var(--series-2)]" /> Ruta para llegar a tiempo
        </span>
      </div>
      <div className="h-48 w-full" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="month" tickFormatter={(m: string) => label(m, monthShort)} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} minTickGap={16} />
            <YAxis width={56} tickFormatter={(v: number) => formatMoney(v, "MXN", { compact: true })} tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Point | undefined;
                if (!active || !p) return null;
                return (
                  <div className="grid gap-0.5 rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-md">
                    <p className="capitalize text-muted-foreground">{label(p.month, monthLong)}</p>
                    {p.actual != null && <p className="tabular text-foreground">Real: {formatMoney(p.actual)}</p>}
                    <p className="tabular text-foreground">Ruta: {formatMoney(p.ideal)}</p>
                  </div>
                );
              }}
            />
            <Line type="linear" dataKey="ideal" stroke="var(--series-2)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="actual" stroke="var(--series-1)" strokeWidth={2} dot={singlePoint ? { r: 4, stroke: "var(--card)", strokeWidth: 2, fill: "var(--series-1)" } : false} connectNulls={false} activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2, fill: "var(--series-1)" }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>Avance real y ruta lineal por mes</caption>
          <thead>
            <tr>
              <th>Mes</th>
              <th>Real</th>
              <th>Ruta</th>
            </tr>
          </thead>
          <tbody>
            {data.map((p) => (
              <tr key={p.month}>
                <th scope="row">{label(p.month, monthLong)}</th>
                <td>{p.actual == null ? "—" : formatMoney(p.actual)}</td>
                <td>{formatMoney(p.ideal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
