"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form";
import { createInvite, updateDisplayName, updateSettings } from "./actions";
import { ActionForm } from "@/components/action-form";

export function InviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createInvite, {});
  const [copied, setCopied] = useState(false);
  const link = state.data?.link;

  return (
    <div className="grid gap-4">
      <ActionForm action={action} state={state} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <FormField name="email" label="Correo de tu pareja" type="email" required errors={state.fieldErrors?.email} />
        <Button type="submit" disabled={pending}>
          {pending ? "Generando…" : "Generar invitación"}
        </Button>
      </ActionForm>
      <FormMessage message={state.message} ok={state.ok} />
      {link && (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 p-2">
          <code className="min-w-0 flex-1 truncate px-2 text-xs">{link}</code>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copiado" : "Copiar"}
          </Button>
        </div>
      )}
    </div>
  );
}

export function DisplayNameForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateDisplayName, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <FormField name="displayName" label="Tu nombre" defaultValue={current} required errors={state.fieldErrors?.displayName} />
      <Button type="submit" variant="outline" disabled={pending}>
        Guardar
      </Button>
      <div className="sm:col-span-2">
        <FormMessage message={state.message} ok={state.ok} />
      </div>
    </ActionForm>
  );
}

export function SettingsForm({ buffer, horizonDays, contingency, disabled }: { buffer: string; horizonDays: number; contingency: string; disabled: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateSettings, {});
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-3">
        <FormField name="buffer" label="Colchón (MXN)" inputMode="decimal" defaultValue={d?.buffer ?? buffer} errors={e?.buffer} hint="Saldo mínimo que Safe to Spend nunca toca." />
        <FormField name="horizonDays" label="Horizonte (días)" inputMode="numeric" defaultValue={d?.horizonDays ?? String(horizonDays)} errors={e?.horizonDays} hint="Cuántos días de pagos futuros protege." />
        <FormField name="contingency" label="Contingencia cambiaria %" inputMode="decimal" defaultValue={d?.contingency ?? contingency} errors={e?.contingency} hint="Sobre lo pendiente en otra moneda." />
      </fieldset>
      <FormMessage message={state.message} ok={state.ok} />
      {!disabled && (
        <Button type="submit" variant="outline" disabled={pending}>
          Guardar parámetros
        </Button>
      )}
    </ActionForm>
  );
}
