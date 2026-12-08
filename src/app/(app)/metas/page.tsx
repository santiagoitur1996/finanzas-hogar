import type { Metadata } from "next";
import Link from "next/link";
import { GoalCard } from "@/components/goal-summary";
import { Money } from "@/components/money";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getGoalViews } from "@/lib/db/goals";
import { GOAL_TYPE_LABELS } from "@/lib/finance/goals";
import { sum } from "@/lib/finance/money";

export const metadata: Metadata = { title: "Metas" };

export default async function GoalsPage() {
  const views = await getGoalViews();
  const active = views.filter((v) => !v.goal.archived);
  const archived = views.filter((v) => v.goal.archived);
  const hasHoneymoon = views.some((v) => v.goal.type === "honeymoon");

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Metas"
        subtitle="Ahorro"
        actions={
          <Button asChild size="sm">
            <Link href="/metas/nueva">Nueva meta</Link>
          </Button>
        }
      />
      {active.length === 0 ? (
        <EmptyState
          title="Aún no tienes metas"
          body="Empieza por la luna de miel y un fondo de emergencia. Apartar dinero lo protege de Safe to Spend sin moverlo de tu cuenta."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {!hasHoneymoon && (
                <Button asChild>
                  <Link href="/luna-de-miel">Configurar luna de miel</Link>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link href="/metas/nueva?tipo=emergency">Fondo de emergencia</Link>
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Avance total</p>
                <Money cents={sum(active.map((v) => v.progress.progress))} className="text-2xl font-semibold" />
                <p className="text-xs text-muted-foreground">
                  de <Money cents={sum(active.map((v) => v.goal.targetAmount))} /> en {active.length} meta{active.length === 1 ? "" : "s"}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">Necesario al mes para todas</p>
                <Money cents={sum(active.map((v) => v.progress.requiredMonthly))} className="text-2xl font-semibold" />
                <p className="text-xs text-muted-foreground">
                  Planeado <Money cents={sum(active.map((v) => v.plannedMonthly))} />/mes
                </p>
              </CardContent>
            </Card>
          </section>
          <section className="grid gap-3">
            {active.map((v) => (
              <GoalCard
                key={v.goal.id}
                href={v.goal.type === "honeymoon" ? "/luna-de-miel" : `/metas/${v.goal.id}`}
                name={v.goal.name}
                subtitle={`${GOAL_TYPE_LABELS[v.goal.type]} · prioridad ${v.goal.priority}${v.goal.isShared ? "" : " · solo tú"}`}
                target={v.goal.targetAmount}
                deadline={v.goal.deadline}
                progress={v.progress}
              />
            ))}
          </section>
          {!hasHoneymoon && (
            <p className="text-sm">
              <Link href="/luna-de-miel" className="underline underline-offset-4">
                Configurar la meta de luna de miel
              </Link>
            </p>
          )}
        </>
      )}
      {archived.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground">Archivadas ({archived.length})</summary>
          <ul className="mt-2 grid gap-1 text-sm">
            {archived.map((v) => (
              <li key={v.goal.id}>
                <Link href={`/metas/${v.goal.id}`} className="underline underline-offset-4">
                  {v.goal.name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
