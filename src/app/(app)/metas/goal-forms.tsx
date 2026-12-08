"use client";

import { useActionState, useState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import type { FormState } from "@/lib/form";
import { formatMoney } from "@/lib/finance/money";
import { GOAL_TYPE_LABELS, GOAL_TYPES, type GoalType } from "@/lib/finance/goals";
import { FREQUENCIES, FREQUENCY_LABELS, type Frequency } from "@/lib/finance/recurrence";
import { createContributionPlan, createExternalContribution, createGoal, saveAllocation, updateGoal } from "./actions";
import { ActionForm } from "@/components/action-form";

export type AccountOption = { id: string; name: string; free?: number };

const PRIORITIES = [
  { value: "1", label: "1 · Máxima" },
  { value: "2", label: "2 · Alta" },
  { value: "3", label: "3 · Media" },
  { value: "4", label: "4 · Baja" },
  { value: "5", label: "5 · Mínima" },
];

export type GoalInitial = {
  id: string;
  name: string;
  type: GoalType;
  targetAmount: string;
  startDate: string;
  deadline: string;
  priority: number;
  isShared: boolean;
};

export function GoalForm({ initial, defaults, hasPartner }: { initial?: GoalInitial; defaults?: Partial<GoalInitial>; hasPartner: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(initial ? updateGoal : createGoal, {});
  const v = { ...defaults, ...initial };
  const d = state.data;
  const e = state.fieldErrors;
  const [visibility, setVisibility] = useState<"shared" | "private">(v.isShared === false ? "private" : "shared");
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField name="name" label="Nombre" required maxLength={60} defaultValue={d?.name ?? v.name} errors={e?.name} placeholder="Ej. Fondo de emergencia" />
        <div className="grid gap-2">
          <Label htmlFor="type">Tipo</Label>
          <NativeSelect id="type" name="type" defaultValue={d?.type ?? v.type ?? "other"}>
            {GOAL_TYPES.map((t) => (
              <option key={t} value={t}>
                {GOAL_TYPE_LABELS[t]}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField name="targetAmount" label="Monto objetivo" inputMode="decimal" placeholder="0.00" required defaultValue={d?.targetAmount ?? v.targetAmount} errors={e?.targetAmount} />
        <FormField name="startDate" label="Desde" type="date" required defaultValue={d?.startDate ?? v.startDate} errors={e?.startDate} />
        <FormField name="deadline" label="Fecha límite" type="date" required defaultValue={d?.deadline ?? v.deadline} errors={e?.deadline} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="priority">Prioridad</Label>
        <NativeSelect id="priority" name="priority" defaultValue={d?.priority ?? String(v.priority ?? 3)}>
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
        <p className="text-sm text-muted-foreground">Ante un déficit, sugerimos ajustar primero las metas de menor prioridad.</p>
      </div>
      {hasPartner ? (
        <Segmented
          name="visibility"
          label="Visibilidad"
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: "shared", label: "Compartida" },
            { value: "private", label: "Solo yo" },
          ]}
        />
      ) : (
        <input type="hidden" name="visibility" value="shared" />
      )}
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" disabled={pending} variant={initial ? "outline" : "default"}>
        {pending ? "Guardando…" : initial ? "Guardar cambios" : "Crear meta"}
      </Button>
    </ActionForm>
  );
}

export function AllocationForm({ goalId, accounts, today }: { goalId: string; accounts: AccountOption[]; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAllocation, {});
  const [direction, setDirection] = useState<"in" | "out">((state.data?.direction as "in" | "out") || "in");
  // Controlado: React restablece los campos no controlados tras cada envío y la cuenta elegida se perdería.
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const d = state.data;
  const e = state.fieldErrors;
  if (accounts.length === 0) return <p className="text-sm text-muted-foreground">Registra una cuenta de ahorro o débito para apartar dinero.</p>;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="goalId" value={goalId} />
      <Segmented
        name="direction"
        label="Movimiento"
        value={direction}
        onChange={setDirection}
        options={[
          { value: "in", label: "Apartar" },
          { value: "out", label: "Liberar" },
        ]}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="alloc-account">Cuenta</Label>
          <NativeSelect id="alloc-account" name="accountId" value={accountId} onChange={(ev) => setAccountId(ev.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.free != null ? ` · sin apartar ${formatMoney(Math.max(0, a.free))}` : ""}
              </option>
            ))}
          </NativeSelect>
        </div>
        <FormField id="alloc-amount" name="amount" label="Monto" inputMode="decimal" placeholder="0.00" required defaultValue={d?.amount} errors={e?.amount} />
        <FormField id="alloc-date" name="date" label="Fecha" type="date" required defaultValue={d?.date ?? today} errors={e?.date} />
      </div>
      <FormField id="alloc-note" name="note" label="Nota (opcional)" maxLength={120} defaultValue={d?.note} />
      <p className="text-xs text-muted-foreground">
        Apartar no mueve dinero: lo reserva dentro de la cuenta para que no cuente como disponible en Safe to Spend.
      </p>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        {direction === "in" ? "Apartar" : "Liberar"}
      </Button>
    </ActionForm>
  );
}

export function ContributionPlanForm({ goalId, accounts, today }: { goalId: string; accounts: AccountOption[]; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createContributionPlan, {});
  const [frequency, setFrequency] = useState<Frequency>((state.data?.frequency as Frequency) || "semimonthly");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const d = state.data;
  const e = state.fieldErrors;
  if (accounts.length === 0) return null;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="goalId" value={goalId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField id="plan-amount" name="amount" label="Monto por aportación" inputMode="decimal" placeholder="0.00" required defaultValue={d?.amount} errors={e?.amount} />
        <div className="grid gap-2">
          <Label htmlFor="plan-frequency">Frecuencia</Label>
          <NativeSelect id="plan-frequency" name="frequency" value={frequency} onChange={(ev) => setFrequency(ev.target.value as Frequency)}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABELS[f]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="plan-account">Desde la cuenta</Label>
          <NativeSelect id="plan-account" name="accountId" value={accountId} onChange={(ev) => setAccountId(ev.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField id="plan-start" name="startDate" label="A partir de" type="date" required defaultValue={d?.startDate ?? today} errors={e?.startDate} />
        {frequency !== "weekly" && frequency !== "biweekly" && (
          <FormField id="plan-day" name="dayOfMonth" label={frequency === "semimonthly" ? "Primer día" : "Día del mes"} inputMode="numeric" defaultValue={d?.dayOfMonth ?? "15"} errors={e?.dayOfMonth} />
        )}
        {frequency === "semimonthly" && (
          <FormField id="plan-day2" name="secondDay" label="Segundo día (31 = último)" inputMode="numeric" defaultValue={d?.secondDay ?? "31"} errors={e?.secondDay} />
        )}
      </div>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        Guardar plan de aportación
      </Button>
    </ActionForm>
  );
}

export function ExternalForm({ goalId, today }: { goalId: string; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createExternalContribution, {});
  const [status, setStatus] = useState<"promised" | "received">("promised");
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="goalId" value={goalId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField id="ext-name" name="contributorName" label="¿Quién?" placeholder="Ej. Papás de Ana" required maxLength={60} defaultValue={d?.contributorName} errors={e?.contributorName} />
        <FormField id="ext-amount" name="amount" label="Monto" inputMode="decimal" placeholder="0.00" required defaultValue={d?.amount} errors={e?.amount} />
        <FormField id="ext-date" name="date" label="Fecha" type="date" required defaultValue={d?.date ?? today} errors={e?.date} />
      </div>
      <Segmented
        name="status"
        label="Estado"
        value={status}
        onChange={setStatus}
        options={[
          { value: "promised", label: "Prometida" },
          { value: "received", label: "Ya la pagaron" },
        ]}
      />
      <p className="text-xs text-muted-foreground">
        {status === "promised"
          ? "No cuenta como avance hasta recibirla, pero reduce lo que te falta ahorrar."
          : "Úsalo si la pagaron directo a un proveedor. Si el dinero entró a tu cuenta, regístralo como ingreso y apártalo (así no se cuenta dos veces)."}
      </p>
      <FormField id="ext-note" name="note" label="Nota (opcional)" maxLength={120} defaultValue={d?.note} />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        Registrar aportación
      </Button>
    </ActionForm>
  );
}
