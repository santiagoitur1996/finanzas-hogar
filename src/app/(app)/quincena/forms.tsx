"use client";

import { useActionState, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/form";
import { confirmExpectedIncome, createExpectedIncome, savePayPlan, updateExpectedIncome } from "./actions";

export type Option = { id: string; name: string };
export type CategoryOption = { id: string; name: string; children: Option[] };

export function PayPlanForm({
  initial,
  categories,
}: {
  initial: { payDay1: number; payDay2: number; discretionaryLimit: string; categoryIds: string[] };
  categories: CategoryOption[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(savePayPlan, {});
  const d = state.data;
  const e = state.fieldErrors;
  const selected = new Set(initial.categoryIds);
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FormField id="pp-day1" name="payDay1" label="Primer día de pago" inputMode="numeric" required defaultValue={d?.payDay1 ?? String(initial.payDay1)} errors={e?.payDay1} />
        <FormField id="pp-day2" name="payDay2" label="Segundo día (31 = último)" inputMode="numeric" required defaultValue={d?.payDay2 ?? String(initial.payDay2)} errors={e?.payDay2} />
        <div className="col-span-2 sm:col-span-1">
          <FormField
            id="pp-limit"
            name="discretionaryLimit"
            label="Tope de salidas por quincena"
            inputMode="decimal"
            placeholder="7,000.00"
            required
            defaultValue={d?.discretionaryLimit ?? initial.discretionaryLimit}
            errors={e?.discretionaryLimit}
          />
        </div>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">¿Qué cuenta como salidas?</legend>
        <p className="text-sm text-muted-foreground">Una categoría principal incluye todas sus subcategorías.</p>
        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
          {categories.map((c) => (
            <div key={c.id} className="grid gap-1 py-1">
              <CategoryCheck id={c.id} name={c.name} defaultChecked={selected.has(c.id)} bold />
              {c.children.length > 0 && (
                <div className="grid gap-1 pl-6">
                  {c.children.map((s) => (
                    <CategoryCheck key={s.id} id={s.id} name={s.name} defaultChecked={selected.has(s.id)} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </fieldset>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" disabled={pending}>
        Guardar plan
      </Button>
    </ActionForm>
  );
}

function CategoryCheck({ id, name, defaultChecked, bold }: { id: string; name: string; defaultChecked: boolean; bold?: boolean }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input type="checkbox" name="categoryIds" value={id} defaultChecked={defaultChecked} className="size-4 accent-primary" />
      <span className={bold ? "font-medium" : "text-muted-foreground"}>{name}</span>
    </label>
  );
}

export function ExpectedIncomeForm({ accounts, categories, goals, today }: { accounts: Option[]; categories: Option[]; goals: Option[]; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createExpectedIncome, {});
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const d = state.data;
  const e = state.fieldErrors;
  if (accounts.length === 0) return <p className="text-sm text-muted-foreground">Primero agrega una cuenta de débito o efectivo donde te depositan.</p>;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <FormField id="ei-desc" name="description" label="Descripción" placeholder="Comisión diciembre" required maxLength={80} defaultValue={d?.description} errors={e?.description} />
      <div className="grid grid-cols-2 gap-3">
        <FormField id="ei-amount" name="amount" label="Monto esperado" inputMode="decimal" placeholder="0.00" required defaultValue={d?.amount} errors={e?.amount} />
        <FormField id="ei-date" name="expectedDate" label="¿Cuándo llega?" type="date" required defaultValue={d?.expectedDate ?? today} errors={e?.expectedDate} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="ei-account">Cuenta donde entra</Label>
          <NativeSelect id="ei-account" name="accountId" value={accountId} onChange={(ev) => setAccountId(ev.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ei-category">Categoría</Label>
          <NativeSelect id="ei-category" name="categoryId" defaultValue={d?.categoryId ?? categories[0]?.id ?? ""}>
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <GoalSelect id="ei-goal" goals={goals} defaultValue={d?.goalId ?? ""} />
        <FormField id="ei-months" name="months" label="Repetir (meses)" inputMode="numeric" defaultValue={d?.months ?? "1"} hint="Mismo monto y día cada mes" errors={e?.months} />
      </div>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" disabled={pending}>
        Guardar ingreso esperado
      </Button>
    </ActionForm>
  );
}

/** "Ya entró": monto y fecha reales (pueden diferir de lo esperado). */
export function ConfirmExpectedForm({ id, amount, date, accountId, accounts }: { id: string; amount: string; date: string; accountId: string; accounts: Option[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(confirmExpectedIncome, {});
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FormField id={`c-amount-${id}`} name="amount" label="Monto que entró" inputMode="decimal" required defaultValue={state.data?.amount ?? amount} errors={e?.amount} />
        <FormField id={`c-date-${id}`} name="date" label="Fecha" type="date" required defaultValue={state.data?.date ?? date} errors={e?.date} />
        <div className="col-span-2 grid gap-2 sm:col-span-1">
          <Label htmlFor={`c-account-${id}`}>Cuenta</Label>
          <NativeSelect id={`c-account-${id}`} name="accountId" defaultValue={state.data?.accountId ?? accountId}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" size="sm" disabled={pending}>
        Confirmar que entró
      </Button>
    </ActionForm>
  );
}

export function EditExpectedForm({ id, description, amount, date, goalId, goals }: { id: string; description: string; amount: string; date: string; goalId: string; goals: Option[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateExpectedIncome, {});
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      <FormField id={`e-desc-${id}`} name="description" label="Descripción" required maxLength={80} defaultValue={d?.description ?? description} errors={e?.description} />
      <div className="grid grid-cols-2 gap-3">
        <FormField id={`e-amount-${id}`} name="amount" label="Monto esperado" inputMode="decimal" required defaultValue={d?.amount ?? amount} errors={e?.amount} />
        <FormField id={`e-date-${id}`} name="expectedDate" label="Fecha esperada" type="date" required defaultValue={d?.expectedDate ?? date} errors={e?.expectedDate} />
      </div>
      <GoalSelect id={`e-goal-${id}`} goals={goals} defaultValue={d?.goalId ?? goalId} />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Guardar cambios
      </Button>
    </ActionForm>
  );
}

/** Meta destino de un ingreso esperado: al confirmarlo, su monto real se aparta para ella. */
function GoalSelect({ id, goals, defaultValue }: { id: string; goals: Option[]; defaultValue: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>¿Para qué meta?</Label>
      <NativeSelect id={id} name="goalId" defaultValue={defaultValue}>
        <option value="">Ninguna (dinero libre)</option>
        {goals.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
