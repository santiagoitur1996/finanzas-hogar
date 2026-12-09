import Link from "next/link";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { shortDate } from "@/lib/format";

type Item = { id: string; description: string; amount: number; expectedDate: string; goalName: string | null };
type Group = { items: Item[]; free: number; toGoal: number };

function Items({ items }: { items: Item[] }) {
  return (
    <ul className="grid gap-1.5 text-sm">
      {items.map((e) => (
        <li key={e.id} className="flex items-center justify-between gap-2">
          <span className="min-w-0">
            <span className="font-medium">{e.description}</span>
            <span className="text-muted-foreground"> · {shortDate(e.expectedDate)}</span>
            <span className="ml-2 align-middle">
              {e.goalName ? <Badge variant="default">Para {e.goalName}</Badge> : <Badge variant="success">Libre</Badge>}
            </span>
          </span>
          <Money cents={e.amount} className="shrink-0" />
        </li>
      ))}
    </ul>
  );
}

/**
 * "Por llegar": comisiones, aguinaldo y bonos que aún no entran. No cuentan en el plan hasta "Ya entró";
 * aquí se ve qué son, si son libres o van a una meta, y cuánto quedaría libre si entran.
 */
export function IncomingBox({
  current,
  next,
  freeNow,
}: {
  current: Group;
  next: Group & { start: string; end: string };
  /** Lo que hoy quedaría libre en la quincena (null sin plan). */
  freeNow: number | null;
}) {
  if (current.items.length === 0 && next.items.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Por llegar</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm text-muted-foreground">
          Todavía <span className="font-medium text-foreground">no están sumados</span> en tu quincena. Cuando te depositen, márcalos como «Ya
          entró» y se suman solos.
        </p>
        {current.items.length > 0 && (
          <section className="grid gap-2" aria-label="Por llegar esta quincena">
            <h3 className="text-sm font-medium">Esta quincena</h3>
            <Items items={current.items} />
            <p className="rounded-xl bg-muted/50 px-3 py-2 text-sm">
              Si entra todo
              {freeNow !== null && current.free > 0 && (
                <>
                  , te quedarían libres <Money cents={freeNow + current.free} className="font-semibold" /> (hoy{" "}
                  <Money cents={freeNow} />)
                </>
              )}
              {current.toGoal > 0 && (
                <>
                  {freeNow !== null && current.free > 0 ? " y " : ", "}se apartan <Money cents={current.toGoal} className="font-semibold" /> para tus metas
                </>
              )}
              .
            </p>
          </section>
        )}
        {next.items.length > 0 && (
          <section className="grid gap-2" aria-label="Por llegar la siguiente quincena">
            <h3 className="text-sm font-medium">
              Siguiente quincena <span className="font-normal text-muted-foreground">({shortDate(next.start)} – {shortDate(next.end)})</span>
            </h3>
            <Items items={next.items} />
            <p className="text-sm text-muted-foreground">
              {next.free > 0 && (
                <>
                  <Money cents={next.free} /> libres
                </>
              )}
              {next.free > 0 && next.toGoal > 0 && " · "}
              {next.toGoal > 0 && (
                <>
                  <Money cents={next.toGoal} /> para tus metas
                </>
              )}
              . Se sumarán a esa quincena cuando entren.
            </p>
          </section>
        )}
        <Link href="/ingresos-esperados" className="text-sm underline underline-offset-4">
          Marcar como recibido o editar
        </Link>
      </CardContent>
    </Card>
  );
}
