"use client";

import { useActionState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { FormState } from "@/lib/form";
import { MSI_MONTHS } from "@/lib/validation/finance";
import { createExistingMsi, payoffPlan, saveCardDetails, saveStatement } from "./actions";
import { ActionForm } from "@/components/action-form";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const centsText = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));

export type CardDetailsInitial = {
  last4: string | null;
  creditLimit: number;
  statementDay: number;
  paymentDueDays: number;
  annualFee: number | null;
  annualFeeMonth: number | null;
  interestRateBp: number | null;
  benefits: string | null;
} | null;

export function CardDetailsForm({ accountId, initial }: { accountId: string; initial: CardDetailsInitial }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveCardDetails, {});
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-4">
      <input type="hidden" name="accountId" value={accountId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField name="creditLimit" label="Límite de crédito" inputMode="decimal" placeholder="0.00" required defaultValue={d?.creditLimit ?? centsText(initial?.creditLimit)} errors={e?.creditLimit} />
        <FormField name="statementDay" label="Día de corte" inputMode="numeric" placeholder="Ej. 5" required defaultValue={d?.statementDay ?? initial?.statementDay?.toString()} errors={e?.statementDay} hint="Viene en tu estado de cuenta." />
        <FormField name="paymentDueDays" label="Días para pagar" inputMode="numeric" required defaultValue={d?.paymentDueDays ?? String(initial?.paymentDueDays ?? 20)} errors={e?.paymentDueDays} hint="Del corte a la fecha límite (suele ser 20)." />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField name="annualFee" label="Anualidad (opcional)" inputMode="decimal" placeholder="0.00" defaultValue={d?.annualFee ?? centsText(initial?.annualFee)} errors={e?.annualFee} />
        <div className="grid gap-2">
          <Label htmlFor="annualFeeMonth">Mes de la anualidad</Label>
          <NativeSelect id="annualFeeMonth" name="annualFeeMonth" defaultValue={d?.annualFeeMonth ?? initial?.annualFeeMonth?.toString() ?? ""}>
            <option value="">—</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </NativeSelect>
          {e?.annualFeeMonth && <p className="text-sm text-destructive">{e.annualFeeMonth[0]}</p>}
        </div>
        <FormField name="interestRate" label="Tasa anual % (opcional)" inputMode="decimal" placeholder="Ej. 65" defaultValue={d?.interestRate ?? (initial?.interestRateBp != null ? String(initial.interestRateBp / 100) : "")} errors={e?.interestRate} />
      </div>
      <FormField
        name="last4"
        label="Últimos 4 dígitos (opcional)"
        inputMode="numeric"
        maxLength={4}
        autoComplete="off"
        defaultValue={d?.last4 ?? initial?.last4 ?? ""}
        errors={e?.last4}
        hint="Solo para distinguirla. Nunca pedimos el número completo, CVV ni NIP."
      />
      <FormField name="benefits" label="Beneficios (opcional)" placeholder="Ej. 3 % cashback en súper, salas VIP" maxLength={500} defaultValue={d?.benefits ?? initial?.benefits ?? ""} errors={e?.benefits} />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" disabled={pending} variant={initial ? "outline" : "default"}>
        {pending ? "Guardando…" : "Guardar datos de la tarjeta"}
      </Button>
    </ActionForm>
  );
}

export function StatementForm({ accountId, closingDate, dueDate }: { accountId: string; closingDate: string; dueDate: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveStatement, {});
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      <input type="hidden" name="accountId" value={accountId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField name="closingDate" label="Fecha de corte" type="date" required defaultValue={d?.closingDate ?? closingDate} errors={e?.closingDate} />
        <FormField name="dueDate" label="Fecha límite de pago" type="date" required defaultValue={d?.dueDate ?? dueDate} errors={e?.dueDate} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField name="statementBalance" label="Saldo al corte" inputMode="decimal" placeholder="0.00" required defaultValue={d?.statementBalance} errors={e?.statementBalance} />
        <FormField name="noInterestPayment" label="Pago para no generar intereses" inputMode="decimal" placeholder="0.00" required defaultValue={d?.noInterestPayment} errors={e?.noInterestPayment} />
        <FormField name="minimumPayment" label="Pago mínimo (opcional)" inputMode="decimal" placeholder="0.00" defaultValue={d?.minimumPayment} errors={e?.minimumPayment} />
      </div>
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Guardando…" : "Guardar estado de cuenta"}
      </Button>
    </ActionForm>
  );
}

export function ExistingMsiForm({ cards, defaultCardId }: { cards: { id: string; name: string }[]; defaultCardId?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createExistingMsi, {});
  const d = state.data;
  const e = state.fieldErrors;
  return (
    <ActionForm action={action} state={state} className="grid gap-3">
      {cards.length === 1 ? (
        <input type="hidden" name="cardId" value={cards[0].id} />
      ) : (
        <div className="grid gap-2">
          <Label htmlFor="cardId">Tarjeta</Label>
          <NativeSelect id="cardId" name="cardId" defaultValue={d?.cardId ?? defaultCardId ?? cards[0]?.id}>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField name="concept" label="¿Qué compraste?" placeholder="Ej. Refrigerador" required maxLength={80} defaultValue={d?.concept} errors={e?.concept} />
        <FormField name="merchant" label="Comercio (opcional)" placeholder="Ej. Liverpool" maxLength={80} defaultValue={d?.merchant} errors={e?.merchant} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField name="originalAmount" label="Monto total de la compra" inputMode="decimal" placeholder="0.00" required defaultValue={d?.originalAmount} errors={e?.originalAmount} />
        <div className="grid gap-2">
          <Label htmlFor="months">Plazo</Label>
          <NativeSelect id="months" name="months" defaultValue={d?.months ?? "12"}>
            {MSI_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m} meses
              </option>
            ))}
          </NativeSelect>
        </div>
        <FormField
          name="paidCount"
          label="Mensualidades ya pagadas"
          inputMode="numeric"
          placeholder="Ej. 4"
          required
          defaultValue={d?.paidCount}
          errors={e?.paidCount}
          hint="Las que ya cubriste con pagos anteriores."
        />
      </div>
      <FormField name="purchaseDate" label="Fecha de compra (opcional)" type="date" defaultValue={d?.purchaseDate} errors={e?.purchaseDate} />
      <FormMessage message={state.message} ok={state.ok} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Guardando…" : "Agregar MSI existente"}
      </Button>
    </ActionForm>
  );
}

export function PayoffForm({ planId, today }: { planId: string; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(payoffPlan, {});
  return (
    <ActionForm action={action} state={state} className="grid gap-2">
      <input type="hidden" name="planId" value={planId} />
      <div className="flex flex-wrap items-end gap-2">
        <FormField id={`payoff-${planId}`} name="date" label="Liquidar anticipadamente el" type="date" required defaultValue={state.data?.date ?? today} errors={state.fieldErrors?.date} />
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Liquidar
        </Button>
      </div>
      <FormMessage message={state.message} ok={state.ok} />
    </ActionForm>
  );
}
