"use client";

import { useActionState, useMemo, useState } from "react";
import { FormField, FormMessage } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Segmented } from "@/components/ui/segmented";
import { suggestCategory, type CategorizedHistory } from "@/lib/finance/categorize";
import type { FormState } from "@/lib/form";
import { cn } from "@/lib/utils";
import { MSI_MONTHS } from "@/lib/validation/finance";
import { saveCapture } from "./actions";
import { ActionForm } from "@/components/action-form";

export type CaptureAccount = { id: string; name: string; isLiability: boolean; isCard: boolean };
export type CapturePrefill = { kind?: "transfer"; toAccountId?: string; amount?: string };
export type CaptureCategory = { id: string; name: string; parentId: string | null; kind: "income" | "expense" };

type Kind = "expense" | "income" | "transfer";

export type CaptureInitial = {
  id: string;
  kind: "expense" | "income";
  amount: string;
  accountId: string;
  categoryId: string | null;
  date: string;
  merchant: string | null;
  description: string | null;
  isRefund: boolean;
};

function CategoryPicker({
  categories,
  topIds,
  value,
  onChange,
  kind,
}: {
  categories: CaptureCategory[];
  topIds: string[];
  value: string;
  onChange: (id: string) => void;
  kind: "expense" | "income";
}) {
  const ofKind = categories.filter((c) => c.kind === kind);
  const byId = new Map(ofKind.map((c) => [c.id, c]));
  const chips = topIds.filter((id) => byId.has(id)).slice(0, 8);
  if (chips.length < 8) {
    for (const c of ofKind) if (!c.parentId && !chips.includes(c.id) && chips.length < 8) chips.push(c.id);
  }
  if (value && byId.has(value) && !chips.includes(value)) chips.unshift(value);
  const roots = ofKind.filter((c) => !c.parentId);

  return (
    <div className="grid gap-2">
      <Label id="cat-label">Categoría</Label>
      <div role="radiogroup" aria-labelledby="cat-label" className="flex flex-wrap gap-2">
        {chips.map((id) => (
          <button
            type="button"
            role="radio"
            aria-checked={value === id}
            key={id}
            onClick={() => onChange(value === id ? "" : id)}
            className={cn(
              "h-9 rounded-full border border-border px-3 text-sm transition-colors",
              value === id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {byId.get(id)?.name}
          </button>
        ))}
      </div>
      <NativeSelect aria-label="Todas las categorías" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Sin categoría</option>
        {roots.map((r) => {
          const children = ofKind.filter((c) => c.parentId === r.id);
          return children.length === 0 ? (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ) : (
            <optgroup key={r.id} label={r.name}>
              <option value={r.id}>{r.name} (general)</option>
              {children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </NativeSelect>
    </div>
  );
}

export function CaptureForm({
  accounts,
  categories,
  topCategoryIds,
  history,
  defaultAccountId,
  today,
  initial,
  saved,
  prefill,
}: {
  accounts: CaptureAccount[];
  categories: CaptureCategory[];
  topCategoryIds: string[];
  history: CategorizedHistory[];
  defaultAccountId: string;
  today: string;
  initial?: CaptureInitial;
  saved?: boolean;
  prefill?: CapturePrefill;
}) {
  const editing = Boolean(initial);
  const [kind, setKind] = useState<Kind>(initial?.kind ?? prefill?.kind ?? "expense");
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveCapture, {});
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? state.data?.categoryId ?? "");
  const [categoryTouched, setCategoryTouched] = useState(editing);
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [accountId, setAccountId] = useState(initial?.accountId ?? state.data?.accountId ?? defaultAccountId);
  const [msi, setMsi] = useState(state.data?.msi === "on");
  const isCard = accounts.find((a) => a.id === accountId)?.isCard ?? false;
  const msiOn = !editing && kind === "expense" && isCard && msi;

  const suggestion = useMemo(() => (merchant.length >= 3 ? suggestCategory(merchant, history) : null), [merchant, history]);
  const effectiveCategory = !categoryTouched && suggestion ? suggestion : categoryId;

  const kindOptions = editing
    ? [
        { value: "expense" as const, label: "Gasto" },
        { value: "income" as const, label: "Ingreso" },
      ]
    : [
        { value: "expense" as const, label: "Gasto" },
        { value: "income" as const, label: "Ingreso" },
        { value: "transfer" as const, label: "Transferencia" },
      ];

  return (
    <ActionForm action={formAction} state={state} className="grid gap-5">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <input type="hidden" name="kind" value={kind} />
      {saved && <FormMessage ok message="Movimiento guardado." />}

      <Segmented
        name="kindSelector"
        label="Tipo de movimiento"
        value={kind}
        onChange={(k) => {
          setKind(k);
          setCategoryId("");
          setCategoryTouched(false);
        }}
        options={kindOptions}
      />

      <div className="grid gap-1 text-center">
        <Label htmlFor="amount" className="sr-only">
          Monto
        </Label>
        <div className="flex items-baseline justify-center gap-1">
          <span className="text-3xl font-semibold text-muted-foreground">$</span>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            autoFocus={!editing}
            required
            defaultValue={initial?.amount ?? state.data?.amount ?? prefill?.amount}
            aria-invalid={state.fieldErrors?.amount ? true : undefined}
            className="h-16 w-full max-w-64 border-0 bg-transparent text-center text-5xl font-semibold tabular shadow-none focus-visible:ring-0"
          />
        </div>
        {state.fieldErrors?.amount && <p className="text-sm text-destructive">{state.fieldErrors.amount[0]}</p>}
      </div>

      {kind === "transfer" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="fromAccountId">Desde</Label>
            <NativeSelect id="fromAccountId" name="fromAccountId" defaultValue={state.data?.fromAccountId ?? defaultAccountId} required>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="toAccountId">Hacia</Label>
            <NativeSelect id="toAccountId" name="toAccountId" defaultValue={state.data?.toAccountId ?? prefill?.toAccountId ?? ""} required>
              <option value="" disabled>
                Elige la cuenta destino
              </option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.isLiability ? " (pago de tarjeta/deuda)" : ""}
                </option>
              ))}
            </NativeSelect>
            {state.fieldErrors?.toAccountId && <p className="text-sm text-destructive">{state.fieldErrors.toAccountId[0]}</p>}
          </div>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Pagar tu tarjeta es una transferencia: no es un gasto nuevo, porque las compras ya se registraron al hacerlas.
          </p>
        </div>
      ) : (
        <>
          <CategoryPicker
            categories={categories}
            topIds={topCategoryIds}
            kind={kind}
            value={effectiveCategory}
            onChange={(id) => {
              setCategoryId(id);
              setCategoryTouched(true);
            }}
          />
          <input type="hidden" name="categoryId" value={effectiveCategory} />
          {!categoryTouched && suggestion && <p className="-mt-3 text-xs text-muted-foreground">Categoría sugerida por tu historial con este comercio.</p>}
          <div className="grid gap-2">
            <Label htmlFor="accountId">{kind === "expense" ? "Pagado con" : "Depositado en"}</Label>
            <NativeSelect id="accountId" name="accountId" value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          {!editing && kind === "expense" && isCard && (
            <div className="grid gap-3 rounded-xl border border-border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" name="msi" checked={msi} onChange={(e) => setMsi(e.target.checked)} className="size-4" />
                A meses sin intereses
              </label>
              {msiOn && (
                <>
                  <div className="grid gap-2">
                    <Label htmlFor="months">Plazo</Label>
                    <NativeSelect id="months" name="months" defaultValue={state.data?.months || "12"}>
                      {MSI_MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {m} meses
                        </option>
                      ))}
                    </NativeSelect>
                    {state.fieldErrors?.months && <p className="text-sm text-destructive">{state.fieldErrors.months[0]}</p>}
                  </div>
                  <FormField name="concept" label="¿Qué compraste?" placeholder="Ej. Pantalla" maxLength={80} defaultValue={state.data?.concept} errors={state.fieldErrors?.concept} />
                  <p className="text-xs text-muted-foreground">
                    Se registra el gasto por el total hoy (así cuenta en tu presupuesto una sola vez) y calculamos cuándo se cobra cada mensualidad.
                  </p>
                </>
              )}
            </div>
          )}
        </>
      )}

      <details className="group grid gap-3" open={editing || Boolean(state.fieldErrors)}>
        <summary className="cursor-pointer text-sm font-medium text-muted-foreground">Más detalles</summary>
        <div className="mt-3 grid gap-3">
          <FormField name="date" label="Fecha" type="date" required defaultValue={initial?.date ?? state.data?.date ?? today} errors={state.fieldErrors?.date} />
          {kind !== "transfer" && (
            <div className="grid gap-2">
              <Label htmlFor="merchant">{kind === "expense" ? "Comercio" : "Origen"}</Label>
              <Input id="merchant" name="merchant" value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={80} autoComplete="off" />
            </div>
          )}
          <FormField name="description" label="Nota" defaultValue={initial?.description ?? state.data?.description ?? ""} maxLength={200} errors={state.fieldErrors?.description} />
          {kind !== "transfer" && !msiOn && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="isRefund" defaultChecked={initial?.isRefund} className="size-4" />
              {kind === "expense" ? "Es un reembolso o devolución (resta del gasto)" : "Es una reversa de ingreso"}
            </label>
          )}
        </div>
      </details>

      <FormMessage message={state.message} />
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Guardando…" : editing ? "Guardar cambios" : "Guardar"}
        </Button>
        {!editing && (
          <Button type="submit" name="then" value="otro" variant="outline" size="lg" disabled={pending}>
            Guardar y registrar otro
          </Button>
        )}
      </div>
    </ActionForm>
  );
}
