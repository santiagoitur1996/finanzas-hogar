import type { Metadata } from "next";
import { AlertList } from "@/components/alert-list";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ScopeToggle } from "@/components/scope-toggle";
import { getDashboard } from "@/lib/db/dashboard";
import { parseScope } from "@/lib/db/finance";

export const metadata: Metadata = { title: "Alertas" };

export default async function AlertsPage({ searchParams }: PageProps<"/alertas">) {
  const scope = parseScope((await searchParams).vista);
  const d = await getDashboard(scope);
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title="Alertas" subtitle={`${d.alerts.length} activas`} actions={<ScopeToggle scope={scope} basePath="/alertas" hasPartner={d.ctx.members.length > 1} />} />
      {d.alerts.length === 0 ? (
        <EmptyState title="Todo en orden" body="Sin pagos por vencer, déficits ni metas en riesgo. Las alertas aparecen aquí en cuanto el motor detecta algo." />
      ) : (
        <AlertList alerts={d.alerts} />
      )}
    </div>
  );
}
