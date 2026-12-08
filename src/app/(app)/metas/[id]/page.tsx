import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatCentsInput } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { getAccounts } from "@/lib/db/finance";
import { getGoalViews } from "@/lib/db/goals";
import { todayIso } from "@/lib/finance/dates";
import { GOAL_TYPE_LABELS } from "@/lib/finance/goals";
import { setGoalArchived } from "../actions";
import { GoalForm } from "../goal-forms";
import { GoalSections } from "../goal-sections";
import { allocatableAccounts } from "../load";

export const metadata: Metadata = { title: "Meta" };

export default async function GoalPage({ params }: PageProps<"/metas/[id]">) {
  const { id } = await params;
  const ctx = await requireHousehold();
  const [views, accounts, allocatable] = await Promise.all([getGoalViews(), getAccounts(), allocatableAccounts()]);
  const view = views.find((v) => v.goal.id === id);
  if (!view) notFound();
  if (view.goal.type === "honeymoon" && !view.goal.archived) redirect("/luna-de-miel");
  const { goal } = view;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={goal.name}
        subtitle={
          <Link href="/metas" className="hover:underline">
            Metas · {GOAL_TYPE_LABELS[goal.type]} · prioridad {goal.priority}
          </Link>
        }
      />
      {goal.archived && <Badge variant="warning">Archivada</Badge>}
      <GoalSections view={view} accounts={accounts} allocatable={allocatable} members={ctx.members} memberId={ctx.member.id} today={todayIso()} />
      <Card>
        <CardHeader>
          <CardTitle>Editar meta</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <GoalForm
            hasPartner={ctx.members.length > 1}
            initial={{ id: goal.id, name: goal.name, type: goal.type, targetAmount: formatCentsInput(goal.targetAmount), startDate: goal.startDate, deadline: goal.deadline, priority: goal.priority, isShared: goal.isShared }}
          />
          <form action={setGoalArchived}>
            <input type="hidden" name="id" value={goal.id} />
            <input type="hidden" name="archive" value={goal.archived ? "0" : "1"} />
            <Button type="submit" size="sm" variant="ghost">
              {goal.archived ? "Reactivar meta" : "Archivar meta"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
