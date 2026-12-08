import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { getCardViews } from "@/lib/db/cards";
import { getAccounts, getRecurring } from "@/lib/db/finance";
import { monthKey, todayIso } from "@/lib/finance/dates";
import { sum } from "@/lib/finance/money";
import { commitmentsByMonth } from "@/lib/finance/msi";
import { monthlyEquivalent } from "@/lib/finance/recurrence";
import { MsiSimulator } from "./simulator";

export const metadata: Metadata = { title: "Simulador de MSI" };

export default async function SimulatorPage() {
  const [views, rules, accounts] = await Promise.all([getCardViews(), getRecurring(), getAccounts()]);
  const today = todayIso();
  const configured = views.filter((v) => v.details && !v.account.archived);
  const existing = commitmentsByMonth(configured.flatMap((v) => v.installments), monthKey(today), 12);
  const active = rules.filter((r) => r.active);
  const income = sum(active.filter((r) => r.type === "income" && r.certainty === "confirmed").map(monthlyEquivalent));
  const fixed = sum(active.filter((r) => r.type === "expense").map(monthlyEquivalent));
  // Rendimiento de referencia: la mejor tasa registrada en tus cuentas de ahorro (no se inventa una).
  const yields = accounts.filter((a) => !a.archived && a.annualYieldBp != null).map((a) => a.annualYieldBp!);
  const defaultYieldBp = yields.length ? Math.max(...yields) : null;

  return (
    <div className="grid gap-6">
      <PageHeader title="¿Me conviene a meses?" subtitle="Simulador de MSI" />
      <Card>
        <CardContent className="pt-5">
          <MsiSimulator
            cards={configured.map((v) => ({ id: v.account.id, name: v.account.name, statementDay: v.details!.statementDay, paymentDueDays: v.details!.paymentDueDays }))}
            today={today}
            existing={existing}
            income={income}
            fixed={fixed}
            defaultYieldBp={defaultYieldBp}
          />
        </CardContent>
      </Card>
    </div>
  );
}
