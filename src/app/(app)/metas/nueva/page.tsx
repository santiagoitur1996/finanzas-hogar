import type { Metadata } from "next";
import { CloseButton } from "@/components/close-button";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { addMonths, todayIso } from "@/lib/finance/dates";
import { GOAL_TYPE_LABELS, GOAL_TYPES, type GoalType } from "@/lib/finance/goals";
import { GoalForm } from "../goal-forms";

export const metadata: Metadata = { title: "Nueva meta" };

export default async function NewGoalPage({ searchParams }: PageProps<"/metas/nueva">) {
  const ctx = await requireHousehold();
  const { tipo } = await searchParams;
  const type = (GOAL_TYPES as readonly string[]).includes(String(tipo)) ? (tipo as GoalType) : "other";
  const today = todayIso();
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title="Nueva meta" subtitle="Metas" actions={<CloseButton href="/metas" />} />
      <Card>
        <CardContent className="pt-5">
          <GoalForm
            hasPartner={ctx.members.length > 1}
            defaults={{
              type,
              name: type === "other" ? "" : GOAL_TYPE_LABELS[type],
              startDate: today,
              deadline: addMonths(today, 12),
              priority: type === "emergency" ? 1 : 3,
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
