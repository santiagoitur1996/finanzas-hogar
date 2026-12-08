import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle, MinusCircle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getOnboarding } from "@/lib/db/onboarding";
import { setHidden, toggleSkip } from "./actions";

export const metadata: Metadata = { title: "Primeros pasos" };

export default async function OnboardingPage() {
  const { steps, resolved, total, next, hidden } = await getOnboarding();
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title="Configura tu centro financiero" subtitle={`Primeros pasos · ${resolved} de ${total}`} />
      <p className="text-sm text-muted-foreground">
        Unos 10 minutos. Cada paso se detecta con lo que registras; los que no apliquen puedes saltarlos y retomarlos cuando quieras. Con cuentas, ingresos y
        gastos fijos ya tienes Safe to Spend.
      </p>
      <div className="h-2 w-full overflow-hidden rounded bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={resolved} aria-label="Avance de la configuración">
        <div className="h-full rounded bg-accent" style={{ width: `${(resolved * 100) / total}%` }} />
      </div>

      <ol className="grid gap-3">
        {steps.map((s, i) => {
          const isNext = next?.key === s.key;
          return (
            <li key={s.key}>
              <Card className={isNext ? "ring-2 ring-accent/60" : undefined}>
                <CardContent className="flex gap-3 pt-5">
                  {s.done ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-accent" aria-label="Completado" />
                  ) : s.skipped ? (
                    <MinusCircle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label="No aplica" />
                  ) : (
                    <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label="Pendiente" />
                  )}
                  <div className="grid min-w-0 flex-1 gap-1">
                    <p className={s.done || s.skipped ? "font-medium text-muted-foreground" : "font-medium"}>
                      {i + 1}. {s.title}
                      {s.skipped && <span className="ml-2 text-xs font-normal">· No aplica</span>}
                    </p>
                    <p className="text-sm text-muted-foreground">{s.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {!s.done && !s.skipped && (
                        <Button asChild size="sm" variant={isNext ? "default" : "outline"}>
                          <Link href={s.href}>{s.cta}</Link>
                        </Button>
                      )}
                      {s.done && (
                        <Link href={s.href} className="text-sm underline underline-offset-4">
                          Revisar
                        </Link>
                      )}
                      {s.skippable && !s.done && (
                        <form action={toggleSkip}>
                          <input type="hidden" name="key" value={s.key} />
                          <Button type="submit" size="sm" variant="ghost">
                            {s.skipped ? "Retomar" : "No aplica / después"}
                          </Button>
                        </form>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline">
          <Link href="/inicio">Ir a Inicio</Link>
        </Button>
        <form action={setHidden}>
          <input type="hidden" name="hidden" value={hidden ? "0" : "1"} />
          <Button type="submit" variant="ghost" size="sm">
            {hidden ? "Mostrar recordatorio en Inicio" : "Ocultar recordatorio en Inicio"}
          </Button>
        </form>
      </div>
    </div>
  );
}
