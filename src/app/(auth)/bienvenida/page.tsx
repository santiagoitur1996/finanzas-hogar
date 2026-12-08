import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { HouseholdForm } from "../auth-forms";

export const metadata: Metadata = { title: "Crea tu hogar" };

export default async function WelcomePage() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("household_members").select("id").eq("user_id", user.id).maybeSingle();
  if (data) redirect("/inicio");

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Crea tu hogar</h1>
        <p className="text-sm text-muted-foreground">
          El hogar agrupa tus finanzas y las de tu pareja: metas compartidas como la luna de miel, y cuentas que cada
          quien decide si comparte o mantiene privadas.
        </p>
      </CardHeader>
      <CardContent className="grid gap-4">
        <HouseholdForm />
        <p className="text-sm text-muted-foreground">
          ¿Tu pareja ya creó el hogar? Pídele el enlace de invitación desde <em>Ajustes</em> y ábrelo con esta cuenta.
        </p>
      </CardContent>
    </Card>
  );
}
