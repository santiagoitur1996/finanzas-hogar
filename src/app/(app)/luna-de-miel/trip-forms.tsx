"use client";

import { useActionState, useState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/form";
import { TRIP_CATEGORIES, TRIP_CATEGORY_LABELS, TRIP_STATUSES, TRIP_STATUS_LABELS } from "@/lib/finance/trip";
import { TRIP_CURRENCIES } from "@/lib/validation/finance";
import { payTripItem, saveFxRate, saveTripItem } from "../metas/actions";
import { ActionForm } from "@/components/action-form";

export type ItemInitial = {
  id: string;
  destination: string;
  category: string;
  supplier: string | null;
  currency: string;
  amount: string;
  fxRate: string;
  status: string;
  paymentDueDate: string | null;
  cancellationPolicy: string | null;
  notes: string | null;
};

export function TripItemForm({ goalId, referenceRates, initial }: { goalId: string; referenceRates: Record<string, string>; initial?: ItemInitial }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveTripItem, {});
  const d = state.data;
  const e = state.fieldErrors;
  const [currency, setCurrency] = useState(d?.currency ?? initial?.currency ?? "MXN");
  const idp = initial ? `item-${initial.id}-` : "item-";
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="goalId" value={goalId} />
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField id={`${idp}destination`} name="destination" label="Destino" placeholder="Ej. Ciudad del Cabo" required maxLength={60} defaultValue={d?.destination ?? initial?.destination} errors={e?.destination} />
        <div className="grid gap-2">
          <Label htmlFor={`${idp}category`}>Concepto</Label>
          <NativeSelect id={`${idp}category`} name="category" defaultValue={d?.category ?? initial?.category ?? "hotel"}>
            {TRIP_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {TRIP_CATEGORY_LABELS[c]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <FormField id={`${idp}supplier`} name="supplier" label="Proveedor (opcional)" maxLength={80} defaultValue={d?.supplier ?? initial?.supplier ?? ""} errors={e?.supplier} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor={`${idp}currency`}>Moneda</Label>
          <NativeSelect id={`${idp}currency`} name="currency" value={currency} onChange={(ev) => setCurrency(ev.target.value)}>
            {TRIP_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </div>
        <FormField id={`${idp}amount`} name="amount" label={`Monto en ${currency}`} inputMode="decimal" placeholder="0.00" required defaultValue={d?.amount ?? initial?.amount} errors={e?.amount} />
        {currency === "MXN" ? (
          <input type="hidden" name="fxRate" value="1" />
        ) : (
          <FormField
            key={currency}
            id={`${idp}fxRate`}
            name="fxRate"
            label={`Tipo de cambio (MXN por ${currency})`}
            inputMode="decimal"
            placeholder="Ej. 18.25"
            required
            defaultValue={d?.fxRate ?? (initial?.currency === currency ? initial.fxRate : referenceRates[currency]) ?? ""}
            errors={e?.fxRate}
          />
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${idp}status`}>Estado</Label>
          <NativeSelect id={`${idp}status`} name="status" defaultValue={d?.status ?? initial?.status ?? "estimated"}>
            {TRIP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TRIP_STATUS_LABELS[s]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <FormField id={`${idp}due`} name="paymentDueDate" label="Fecha de pago del saldo" type="date" defaultValue={d?.paymentDueDate ?? initial?.paymentDueDate ?? ""} errors={e?.paymentDueDate} />
      </div>
      <FormField id={`${idp}cancel`} name="cancellationPolicy" label="Política de cancelación (opcional)" maxLength={300} defaultValue={d?.cancellationPolicy ?? initial?.cancellationPolicy ?? ""} />
      <FormField id={`${idp}notes`} name="notes" label="Notas (opcional)" maxLength={300} defaultValue={d?.notes ?? initial?.notes ?? ""} />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        {initial ? "Guardar partida" : "Agregar partida"}
      </Button>
    </ActionForm>
  );
}

export function PayItemForm({
  itemId,
  currency,
  pendingAmount,
  accounts,
  today,
}: {
  itemId: string;
  currency: string;
  pendingAmount: string;
  accounts: { id: string; name: string; isCard: boolean }[];
  today: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(payTripItem, {});
  const d = state.data;
  const e = state.fieldErrors;
  const p = `pay-${itemId}-`;
  const [accountId, setAccountId] = useState(accounts.find((a) => !a.isCard)?.id ?? accounts[0]?.id ?? "");
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="itemId" value={itemId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor={`${p}account`}>Pagado con</Label>
          <NativeSelect id={`${p}account`} name="accountId" value={accountId} onChange={(ev) => setAccountId(ev.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
          {e?.accountId && <p className="text-sm text-destructive">{e.accountId[0]}</p>}
        </div>
        <FormField id={`${p}date`} name="date" label="Fecha del pago" type="date" required defaultValue={d?.date ?? today} errors={e?.date} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField id={`${p}amount`} name="amount" label={`Monto pagado en ${currency}`} inputMode="decimal" required defaultValue={d?.amount ?? pendingAmount} errors={e?.amount} />
        {currency === "MXN" ? (
          <input type="hidden" name="amountMxn" value="" />
        ) : (
          <FormField id={`${p}mxn`} name="amountMxn" label="Cargo real en MXN" inputMode="decimal" placeholder="Como aparece en tu cuenta" required defaultValue={d?.amountMxn} errors={e?.amountMxn} />
        )}
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="fromGoal" defaultChecked={d ? d.fromGoal === "on" : true} className="mt-0.5 size-4" />
        <span>
          Con cargo al apartado de la meta
          <span className="block text-muted-foreground">El monto sale del apartado de esa cuenta; el avance de la meta no cambia.</span>
        </span>
      </label>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" size="sm" disabled={pending}>
        Registrar pago
      </Button>
    </ActionForm>
  );
}

export function FxRateForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveFxRate, {});
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <div className="grid gap-2">
          <Label htmlFor="fx-currency">Moneda</Label>
          <NativeSelect id="fx-currency" name="currency" defaultValue={d?.currency ?? "USD"}>
            {TRIP_CURRENCIES.filter((c) => c !== "MXN").map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </div>
        <FormField id="fx-rate" name="rate" label="MXN por unidad" inputMode="decimal" placeholder="Ej. 18.25" required defaultValue={d?.rate} errors={e?.rate} />
        <FormField id="fx-date" name="date" label="Fecha" type="date" required defaultValue={d?.date ?? today} errors={e?.date} />
        <FormField id="fx-source" name="source" label="Fuente (opcional)" placeholder="Ej. Banxico FIX" maxLength={60} defaultValue={d?.source} />
      </div>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        Guardar tipo de cambio
      </Button>
    </ActionForm>
  );
}
