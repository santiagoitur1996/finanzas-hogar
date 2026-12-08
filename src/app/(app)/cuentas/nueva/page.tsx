import type { Metadata } from "next";
import { CloseButton } from "@/components/close-button";
import { PageHeader } from "@/components/page-header";
import { FormMessage } from "@/components/form-field";
import { Card, CardContent } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { todayIso } from "@/lib/finance/dates";
import { NewAccountForm } from "../account-forms";

export const metadata: Metadata = { title: "Nueva cuenta" };

export default async function NewAccountPage({ searchParams }: PageProps<"/cuentas/nueva">) {
  const ctx = await requireHousehold();
  const { creada, tipo } = await searchParams;
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title="Nueva cuenta" subtitle="Cuentas" actions={<CloseButton href="/cuentas" />} />
      {creada && <FormMessage ok message="Cuenta guardada. Agrega la siguiente." />}
      <Card>
        <CardContent className="pt-5">
          <NewAccountForm key={String(creada)} today={todayIso()} hasPartner={ctx.members.length > 1} defaultType={tipo === "credit_card" ? "credit_card" : undefined} />
        </CardContent>
      </Card>
    </div>
  );
}
