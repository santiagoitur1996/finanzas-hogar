"use client";

import { useActionState, useState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, DEFAULT_LIQUID, isLiability, type AccountType } from "@/lib/finance/accounts";
import type { FormState } from "@/lib/form";
import { createAccount, reconcileAccount, updateAccount } from "./actions";
import { ActionForm } from "@/components/action-form";

const VISIBILITY = [
  { value: "private" as const, label: "Privada" },
  { value: "shared" as const, label: "Compartida" },
];

function LiquidCheckbox({ defaultChecked, disabled }: { defaultChecked: boolean; disabled?: boolean }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm has-[:disabled]:opacity-50">
      <input type="checkbox" name="isLiquid" defaultChecked={defaultChecked} disabled={disabled} className="mt-0.5 size-4 accent-[var(--accent)]" />
      <span>
        <span className="font-medium">Disponible de inmediato</span>
        <span className="block text-muted-foreground">
          Cuenta para tu liquidez y Safe to Spend. Desmárcala para inversiones a plazo o dinero que no puedes usar hoy.
        </span>
      </span>
    </label>
  );
}

export function NewAccountForm({ today, hasPartner, defaultType }: { today: string; hasPartner: boolean; defaultType?: AccountType }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createAccount, {});
  const [type, setType] = useState<AccountType>((state.data?.type as AccountType) || defaultType || "checking");
  const [visibility, setVisibility] = useState<"private" | "shared">((state.data?.visibility as "private" | "shared") || "private");
  const liability = isLiability(type);

  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="type">Tipo</Label>
        <NativeSelect id="type" name="type" value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {ACCOUNT_TYPES.map((t) => (
            <option key={t} value={t}>
              {ACCOUNT_TYPE_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
      </div>
      <FormField name="name" label="Nombre" placeholder={liability ? "Ej. Amex Platinum" : "Ej. BBVA Nómina"} required defaultValue={state.data?.name} errors={state.fieldErrors?.name} />
      <FormField name="institution" label="Institución (opcional)" placeholder="Ej. BBVA, Nu, American Express" defaultValue={state.data?.institution} errors={state.fieldErrors?.institution} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          name="openingBalance"
          label={liability ? "Deuda actual" : "Saldo actual"}
          inputMode="decimal"
          placeholder="0.00"
          required
          defaultValue={state.data?.openingBalance}
          hint={liability ? "Lo que debes hoy, incluido el saldo a MSI." : "Tal como lo ves en tu banco."}
          errors={state.fieldErrors?.openingBalance}
        />
        <FormField
          name="openingDate"
          label="Saldo al día"
          type="date"
          required
          defaultValue={state.data?.openingDate || today}
          errors={state.fieldErrors?.openingDate}
        />
      </div>
      {(type === "savings" || type === "investment") && (
        <FormField name="annualYield" label="Rendimiento anual % (opcional)" inputMode="decimal" placeholder="Ej. 10.5" defaultValue={state.data?.annualYield} errors={state.fieldErrors?.annualYield} />
      )}
      {type !== "savings" && type !== "investment" && <input type="hidden" name="annualYield" value="" />}
      {!liability && <LiquidCheckbox key={type} defaultChecked={DEFAULT_LIQUID[type]} />}
      {hasPartner ? (
        <div className="grid gap-2">
          <Label>Visibilidad</Label>
          <Segmented name="visibility" label="Visibilidad" value={visibility} onChange={setVisibility} options={VISIBILITY} />
          <p className="text-sm text-muted-foreground">
            {visibility === "private"
              ? "Solo tú ves esta cuenta y sus movimientos."
              : "Tu pareja verá la cuenta y podrá registrar movimientos en ella."}
          </p>
        </div>
      ) : (
        <input type="hidden" name="visibility" value="private" />
      )}
      <FormMessage message={state.message} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar cuenta"}
        </Button>
        <Button type="submit" name="then" value="otra" variant="outline" disabled={pending}>
          Guardar y agregar otra
        </Button>
      </div>
    </ActionForm>
  );
}

export function EditAccountForm({
  account,
  hasPartner,
}: {
  account: { id: string; name: string; institution: string | null; visibility: "private" | "shared"; isLiquid: boolean; annualYieldBp: number | null; type: AccountType };
  hasPartner: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateAccount, {});
  const [visibility, setVisibility] = useState(account.visibility);
  const liability = isLiability(account.type);
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <input type="hidden" name="id" value={account.id} />
      <FormField name="name" label="Nombre" required defaultValue={account.name} errors={state.fieldErrors?.name} />
      <FormField name="institution" label="Institución" defaultValue={account.institution ?? ""} errors={state.fieldErrors?.institution} />
      <FormField
        name="annualYield"
        label="Rendimiento anual %"
        inputMode="decimal"
        defaultValue={account.annualYieldBp != null ? String(account.annualYieldBp / 100) : ""}
        errors={state.fieldErrors?.annualYield}
      />
      {!liability ? <LiquidCheckbox defaultChecked={account.isLiquid} /> : <input type="hidden" name="isLiquid" value="false" />}
      {hasPartner ? (
        <Segmented name="visibility" label="Visibilidad" value={visibility} onChange={setVisibility} options={VISIBILITY} />
      ) : (
        <input type="hidden" name="visibility" value={account.visibility} />
      )}
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        Guardar cambios
      </Button>
    </ActionForm>
  );
}

export function ReconcileForm({ accountId, today, liability }: { accountId: string; today: string; liability: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(reconcileAccount, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="accountId" value={accountId} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <FormField
          name="bankBalance"
          label={liability ? "Deuda según el banco" : "Saldo según el banco"}
          inputMode="decimal"
          placeholder="0.00"
          required
          defaultValue={state.data?.bankBalance}
          errors={state.fieldErrors?.bankBalance}
        />
        <FormField name="date" label="Al día" type="date" required defaultValue={state.data?.date || today} errors={state.fieldErrors?.date} />
        <Button type="submit" variant="outline" disabled={pending}>
          Conciliar
        </Button>
      </div>
      <FormMessage message={state.message} ok={state.ok} />
    </ActionForm>
  );
}
