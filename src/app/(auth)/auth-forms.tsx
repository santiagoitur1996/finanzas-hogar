"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form";
import { acceptInvite, createHousehold, signIn, signUp } from "./actions";
import { ActionForm } from "@/components/action-form";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signIn, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <FormField name="email" label="Correo" type="email" autoComplete="email" required defaultValue={state.data?.email} errors={state.fieldErrors?.email} />
      <FormField name="password" label="Contraseña" type="password" autoComplete="current-password" required errors={state.fieldErrors?.password} />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" disabled={pending}>
        {pending ? "Entrando…" : "Entrar"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        ¿No tienes cuenta?{" "}
        <Link className="font-medium text-foreground underline-offset-4 hover:underline" href={next ? `/registro?next=${encodeURIComponent(next)}` : "/registro"}>
          Crear cuenta
        </Link>
      </p>
    </ActionForm>
  );
}

export function SignupForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signUp, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <FormField name="email" label="Correo" type="email" autoComplete="email" required defaultValue={state.data?.email} errors={state.fieldErrors?.email} />
      <FormField
        name="password"
        label="Contraseña"
        type="password"
        autoComplete="new-password"
        required
        hint="Mínimo 10 caracteres."
        errors={state.fieldErrors?.password}
      />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creando cuenta…" : "Crear cuenta"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link className="font-medium text-foreground underline-offset-4 hover:underline" href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>
          Inicia sesión
        </Link>
      </p>
    </ActionForm>
  );
}

export function HouseholdForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createHousehold, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <FormField name="displayName" label="¿Cómo te llamas?" autoComplete="given-name" required defaultValue={state.data?.displayName} errors={state.fieldErrors?.displayName} />
      <FormField
        name="householdName"
        label="Nombre del hogar"
        placeholder="Ej. Casa Hernández López"
        required
        defaultValue={state.data?.householdName}
        errors={state.fieldErrors?.householdName}
      />
      <FormMessage message={state.message} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creando…" : "Crear hogar"}
      </Button>
    </ActionForm>
  );
}

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptInvite, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <FormField name="displayName" label="¿Cómo te llamas?" autoComplete="given-name" required defaultValue={state.data?.displayName} errors={state.fieldErrors?.displayName} />
      <FormMessage message={state.message} />
      <Button type="submit" disabled={pending}>
        {pending ? "Uniéndote…" : "Unirme al hogar"}
      </Button>
    </ActionForm>
  );
}
