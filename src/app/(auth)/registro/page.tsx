import type { Metadata } from "next";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { SignupForm } from "../auth-forms";

export const metadata: Metadata = { title: "Crear cuenta" };

export default async function SignupPage({ searchParams }: PageProps<"/registro">) {
  const { next } = await searchParams;
  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Crea tu cuenta</h1>
        <p className="text-sm text-muted-foreground">
          Cada miembro del hogar tiene su propia cuenta. Tus cuentas privadas solo las ves tú.
        </p>
      </CardHeader>
      <CardContent>
        <SignupForm next={typeof next === "string" ? next : undefined} />
      </CardContent>
    </Card>
  );
}
