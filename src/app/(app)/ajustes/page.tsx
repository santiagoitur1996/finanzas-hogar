import type { Metadata } from "next";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { signOut } from "@/app/(auth)/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { revokeInvite } from "./actions";
import { DisplayNameForm, InviteForm, SettingsForm } from "./forms";
import { formatCentsInput } from "@/components/money";
import { getSettings } from "@/lib/db/goals";

export const metadata: Metadata = { title: "Ajustes" };

const dateFmt = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeZone: "America/Mexico_City" });

export default async function SettingsPage() {
  const ctx = await requireHousehold();
  const isOwner = ctx.member.role === "owner";
  const settings = await getSettings();
  const supabase = await createClient();
  const { data: invites } = isOwner
    ? await supabase.from("household_invites").select("id, email, expires_at").is("accepted_at", null).order("created_at")
    : { data: [] };

  return (
    <div className="grid gap-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Ajustes</h1>
        <ThemeToggle />
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Tu perfil</CardTitle>
          <p className="text-sm">{ctx.email}</p>
        </CardHeader>
        <CardContent>
          <DisplayNameForm current={ctx.member.displayName} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Hogar · {ctx.household.name}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <ul className="grid gap-2">
            {ctx.members.map((m) => (
              <li key={m.id} className="flex items-center gap-2 text-sm">
                <span className="grid size-8 place-items-center rounded-full bg-muted font-medium">
                  {m.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span>{m.displayName}</span>
                {m.id === ctx.member.id && <span className="text-muted-foreground">(tú)</span>}
                <Badge variant="secondary" className="ml-auto">
                  {m.role === "owner" ? "Dueño" : "Miembro"}
                </Badge>
              </li>
            ))}
          </ul>

          {isOwner && ctx.members.length < 2 && (
            <>
              <InviteForm />
              {invites && invites.length > 0 && (
                <ul className="grid gap-2">
                  {invites.map((inv) => (
                    <li key={inv.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                      Invitación pendiente para {inv.email} · vence {dateFmt.format(new Date(inv.expires_at))}
                      <form action={revokeInvite} className="ml-auto">
                        <input type="hidden" name="id" value={inv.id} />
                        <Button size="sm" variant="ghost" type="submit">
                          Revocar
                        </Button>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Safe to Spend y luna de miel</CardTitle>
          {!isOwner && <p className="text-sm text-muted-foreground">Solo el dueño del hogar puede cambiarlos.</p>}
        </CardHeader>
        <CardContent>
          <SettingsForm
            buffer={formatCentsInput(settings.bufferCents)}
            horizonDays={settings.horizonDays}
            contingency={String(settings.fxContingencyBp / 100)}
            disabled={!isOwner}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Personalización</CardTitle>
        </CardHeader>
        <CardContent>
          <Link href="/ajustes/categorias" className="text-sm font-medium underline-offset-4 hover:underline">
            Categorías y subcategorías →
          </Link>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tus datos</CardTitle>
          <p className="text-sm text-muted-foreground">Respaldo y portabilidad: descarga todo lo que puedes ver. Las cuentas privadas de tu pareja no se incluyen.</p>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/exportar?formato=json" download>
              Respaldo completo (JSON)
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/exportar?formato=csv" download>
              Movimientos (CSV para Excel)
            </a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/importar">Importar estado de cuenta</Link>
          </Button>
        </CardContent>
      </Card>

      <form action={signOut}>
        <Button variant="outline" type="submit" className="w-full sm:w-auto">
          <LogOut /> Cerrar sesión
        </Button>
      </form>
    </div>
  );
}
