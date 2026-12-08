import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { AcceptInviteForm } from "../../auth-forms";

export const metadata: Metadata = { title: "Invitación" };

export default async function InvitePage({ params }: PageProps<"/invitacion/[token]">) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const next = `/invitacion/${encodeURIComponent(token)}`;

  if (data.user) {
    const { data: member } = await supabase.from("household_members").select("id").eq("user_id", data.user.id).maybeSingle();
    if (member) redirect("/inicio");
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Te invitaron a un hogar</h1>
        <p className="text-sm text-muted-foreground">
          Compartirán metas como la luna de miel. Tus cuentas privadas seguirán siendo solo tuyas.
        </p>
      </CardHeader>
      <CardContent className="grid gap-3">
        {data.user ? (
          <>
            <p className="text-sm">
              Entrarás como <strong>{data.user.email}</strong>. La invitación debe ser para este correo.
            </p>
            <AcceptInviteForm token={token} />
          </>
        ) : (
          <>
            <Button asChild>
              <Link href={`/registro?next=${encodeURIComponent(next)}`}>Crear cuenta para aceptar</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/login?next=${encodeURIComponent(next)}`}>Ya tengo cuenta</Link>
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
