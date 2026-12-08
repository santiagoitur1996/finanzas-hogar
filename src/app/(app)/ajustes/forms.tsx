"use client";

import { useActionState, useState } from "react";
import { Check, Copy } from "lucide-react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form";
import { createInvite, updateDisplayName } from "./actions";

export function InviteForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createInvite, {});
  const [copied, setCopied] = useState(false);
  const link = state.data?.link;

  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <FormField name="email" label="Correo de tu pareja" type="email" required errors={state.fieldErrors?.email} />
        <Button type="submit" disabled={pending}>
          {pending ? "Generando…" : "Generar invitación"}
        </Button>
      </form>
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
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
      <FormField name="displayName" label="Tu nombre" defaultValue={current} required errors={state.fieldErrors?.displayName} />
      <Button type="submit" variant="outline" disabled={pending}>
        Guardar
      </Button>
      <div className="sm:col-span-2">
        <FormMessage message={state.message} ok={state.ok} />
      </div>
    </form>
  );
}
