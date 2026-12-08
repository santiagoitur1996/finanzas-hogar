import type { Metadata } from "next";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { LoginForm } from "../auth-forms";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, aviso } = await searchParams;
  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold tracking-tight">Bienvenido de vuelta</h1>
        <p className="text-sm text-muted-foreground">Tu dinero, claro y en un solo lugar.</p>
      </CardHeader>
      <CardContent>
        {aviso === "confirmacion" ? (
          <p role="status" className="mb-4 rounded-lg border border-border bg-muted/50 p-3 text-sm">
            Si ya confirmaste tu correo, inicia sesión. Si el enlace venció, regístrate de nuevo con el mismo correo para recibir otro.
          </p>
        ) : null}
        <LoginForm next={typeof next === "string" ? next : undefined} />
      </CardContent>
    </Card>
  );
}
