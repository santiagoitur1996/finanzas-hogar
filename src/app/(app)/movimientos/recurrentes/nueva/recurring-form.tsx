"use client";

import { useActionState, useState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { FREQUENCIES, FREQUENCY_LABELS, type Frequency } from "@/lib/finance/recurrence";
import type { FormState } from "@/lib/form";
import { createRecurring } from "../../actions";
import { ActionForm } from "@/components/action-form";

type Cat = { id: string; name: string; parentId: string | null; kind: "income" | "expense" };

export function RecurringForm({ accounts, categories, today, defaultType = "income" }: { accounts: { id: string; name: string }[]; categories: Cat[]; today: string; defaultType?: "income" | "expense" }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createRecurring, {});
  const [type, setType] = useState<"income" | "expense">((state.data?.type as "income" | "expense") || defaultType);
  const [frequency, setFrequency] = useState<Frequency>((state.data?.frequency as Frequency) || (type === "income" ? "semimonthly" : "monthly"));
  const [certainty, setCertainty] = useState<"confirmed" | "expected">((state.data?.certainty as "confirmed" | "expected") || "confirmed");
  const ofKind = categories.filter((c) => c.kind === type);
  const err = state.fieldErrors;

  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="certainty" value={certainty} />
      <Segmented name="typeSel" label="Tipo" value={type} onChange={setType} options={[{ value: "income", label: "Ingreso" }, { value: "expense", label: "Gasto" }]} />
      <FormField name="description" label="Concepto" placeholder={type === "income" ? "Nómina" : "Renta"} required defaultValue={state.data?.description} errors={err?.description} />
      <FormField name="amount" label="Monto por ocurrencia" inputMode="decimal" placeholder="0.00" required defaultValue={state.data?.amount} errors={err?.amount} />
      <div className="grid gap-2">
        <Label htmlFor="accountId">{type === "income" ? "Se deposita en" : "Se paga con"}</Label>
        <NativeSelect id="accountId" name="accountId" defaultValue={state.data?.accountId} required>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </NativeSelect>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="categoryId">Categoría</Label>
        <NativeSelect id="categoryId" name="categoryId" defaultValue={state.data?.categoryId ?? ""}>
          <option value="">Sin categoría</option>
          {ofKind.filter((c) => !c.parentId).map((r) => {
            const children = ofKind.filter((c) => c.parentId === r.id);
            return children.length === 0 ? (
              <option key={r.id} value={r.id}>{r.name}</option>
            ) : (
              <optgroup key={r.id} label={r.name}>
                <option value={r.id}>{r.name} (general)</option>
                {children.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            );
          })}
        </NativeSelect>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="frequency">Frecuencia</Label>
        <NativeSelect id="frequency" name="frequency" value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
          {FREQUENCIES.map((f) => <option key={f} value={f}>{FREQUENCY_LABELS[f]}</option>)}
        </NativeSelect>
      </div>
      {frequency === "semimonthly" && (
        <div className="grid grid-cols-2 gap-3">
          <FormField name="dayOfMonth" label="Primer día" type="number" min={1} max={31} defaultValue={state.data?.dayOfMonth || "15"} errors={err?.dayOfMonth} />
          <FormField name="secondDay" label="Segundo día" type="number" min={1} max={31} defaultValue={state.data?.secondDay || "31"} hint="31 = último día del mes" errors={err?.secondDay} />
        </div>
      )}
      {(frequency === "monthly" || frequency === "yearly") && (
        <FormField name="dayOfMonth" label="Día del mes" type="number" min={1} max={31} defaultValue={state.data?.dayOfMonth} hint="Si lo dejas vacío, se usa el día de la fecha de inicio." errors={err?.dayOfMonth} />
      )}
      <div className="grid grid-cols-2 gap-3">
        <FormField name="startDate" label={frequency === "yearly" ? "Primera fecha" : "Desde"} type="date" required defaultValue={state.data?.startDate || today} errors={err?.startDate} />
        <FormField name="endDate" label="Hasta (opcional)" type="date" defaultValue={state.data?.endDate} errors={err?.endDate} />
      </div>
      {type === "income" && (
        <div className="grid gap-2">
          <Label>Certeza</Label>
          <Segmented name="certSel" label="Certeza" value={certainty} onChange={setCertainty} options={[{ value: "confirmed", label: "Confirmado" }, { value: "expected", label: "Esperado" }]} />
          <p className="text-sm text-muted-foreground">Safe to Spend solo usa ingresos confirmados. Los esperados (comisiones, freelance) entran en escenarios.</p>
        </div>
      )}
      <FormMessage message={state.message} />
      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar regla"}</Button>
    </ActionForm>
  );
}
