"use client";

import { useActionState, useState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import type { FormState } from "@/lib/form";
import { createCategory } from "./actions";
import { ActionForm } from "@/components/action-form";

export function CategoryForm({ roots }: { roots: { id: string; name: string; kind: "income" | "expense" }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createCategory, {});
  const [kind, setKind] = useState<"income" | "expense">("expense");
  return (
    <ActionForm action={action} state={state} className="grid gap-3" key={state.ok ? state.message : "form"}>
      <input type="hidden" name="kind" value={kind} />
      <Segmented name="kindSel" label="Tipo" value={kind} onChange={setKind} options={[{ value: "expense", label: "Gasto" }, { value: "income", label: "Ingreso" }]} />
      <FormField name="name" label="Nombre" required errors={state.fieldErrors?.name} />
      <div className="grid gap-2">
        <Label htmlFor="parentId">Dentro de</Label>
        <NativeSelect id="parentId" name="parentId" defaultValue="">
          <option value="">— Categoría principal —</option>
          {roots.filter((r) => r.kind === kind).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </NativeSelect>
      </div>
      {kind === "expense" && (
        <div className="grid gap-2">
          <Label htmlFor="nature">Naturaleza</Label>
          <NativeSelect id="nature" name="nature" defaultValue="">
            <option value="">Igual que la categoría principal (o discrecional)</option>
            <option value="essential">Esencial</option>
            <option value="discretionary">Discrecional</option>
            <option value="extraordinary">Extraordinario</option>
          </NativeSelect>
        </div>
      )}
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>Agregar categoría</Button>
    </ActionForm>
  );
}
