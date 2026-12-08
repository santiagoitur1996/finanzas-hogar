"use client";

import { useActionState, useMemo, useState } from "react";
import { ActionForm } from "@/components/action-form";
import { Money } from "@/components/money";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { applyMapping, guessMapping, type ImportKind, type ImportMapping } from "@/lib/finance/import";
import { shortDate } from "@/lib/format";
import { MAX_ROWS, decodeText, parseCsv, parseXlsx, type Table } from "@/lib/import/table";
import { analyzeImportAction, confirmImportAction, type AnalyzeState, type ConfirmState, type PreviewRow } from "./actions";

export type ImportAccount = { id: string; name: string; isLiability: boolean };
export type ImportCategory = { id: string; label: string; kind: "income" | "expense" };

const KIND_LABELS: Record<ImportKind, string> = { expense: "Gasto", income: "Ingreso", transfer: "Traspaso" };
const colName = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `C${i + 1}`);

function isValidMapping(m: ImportMapping, width: number) {
  const cols = [m.date, m.description, m.amount, m.debit, m.credit].filter((c): c is number => c !== null);
  return cols.every((c) => c < width) && (m.amount !== null || (m.debit !== null && m.credit !== null));
}

export function ImportWizard({ accounts, categories, savedMappings }: { accounts: ImportAccount[]; categories: ImportCategory[]; savedMappings: Record<string, ImportMapping> }) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [fileName, setFileName] = useState("");
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [analysis, analyze, analyzing] = useActionState<AnalyzeState, FormData>(analyzeImportAction, {});

  const width = useMemo(() => (table ? Math.max(...table.slice(0, 50).map((r) => r.length)) : 0), [table]);
  const parsed = useMemo(() => (table && mapping ? applyMapping(table, mapping) : null), [table, mapping]);
  const account = accounts.find((a) => a.id === accountId);

  async function onFile(file: File | undefined) {
    setReadError(null);
    setTable(null);
    setMapping(null);
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const t = /\.xlsx$/i.test(file.name) ? parseXlsx(bytes) : parseCsv(decodeText(bytes));
      if (t.length === 0) throw new Error("vacío");
      if (t.length > MAX_ROWS + 50) {
        setReadError(`El archivo tiene más de ${MAX_ROWS.toLocaleString("es-MX")} filas. Divídelo por periodos.`);
        return;
      }
      const w = Math.max(...t.slice(0, 50).map((r) => r.length));
      const saved = savedMappings[accountId];
      setTable(t);
      setFileName(file.name);
      setMapping(saved && isValidMapping(saved, w) ? saved : guessMapping(t));
    } catch {
      setReadError(/\.xls$/i.test(file.name) ? "El formato .xls antiguo no se puede leer: ábrelo en Excel y guárdalo como .xlsx o CSV." : "No pudimos leer el archivo. Usa CSV o XLSX.");
    }
  }

  const set = (patch: Partial<ImportMapping>) => setMapping((m) => (m ? { ...m, ...patch } : m));
  const colSelect = (id: string, label: string, value: number | null, onChange: (v: number) => void) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))}>
        {value === null && <option value="">Elige…</option>}
        {Array.from({ length: width }, (_, i) => (
          <option key={i} value={i}>
            {colName(i)}
            {mapping?.headerRow != null && table?.[mapping.headerRow]?.[i] ? ` · ${table[mapping.headerRow][i].slice(0, 24)}` : ""}
          </option>
        ))}
      </NativeSelect>
    </div>
  );

  const reviewing = analysis.rows && analysis.accountId === accountId && parsed;

  return (
    <div className="grid gap-6">
      <section className="grid gap-4" aria-label="Archivo">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="import-account">Cuenta del estado de cuenta</Label>
            <NativeSelect
              id="import-account"
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setTable(null);
                setMapping(null);
                setFileName("");
              }}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="import-file">Archivo CSV o XLSX</Label>
            <input
              key={accountId}
              id="import-file"
              type="file"
              accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => onFile(e.target.files?.[0])}
              className="h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-1 file:text-sm"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">El archivo se lee en tu navegador; solo se guardan los movimientos que confirmes. No subas estados de cuenta en PDF (fase posterior).</p>
        {readError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {readError}
          </p>
        )}
      </section>

      {table && mapping && parsed && (
        <section className="grid gap-4" aria-label="Columnas">
          <h2 className="font-medium">Columnas</h2>
          {savedMappings[accountId] && <p className="text-xs text-muted-foreground">Usamos el mapeo de tu importación anterior de esta cuenta; revísalo.</p>}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="map-header">Fila de encabezados</Label>
              <NativeSelect id="map-header" value={mapping.headerRow ?? -1} onChange={(e) => set({ headerRow: Number(e.target.value) < 0 ? null : Number(e.target.value) })}>
                <option value={-1}>Sin encabezados</option>
                {table.slice(0, 15).map((r, i) => (
                  <option key={i} value={i}>
                    Fila {i + 1}: {r.filter(Boolean).slice(0, 3).join(" · ").slice(0, 40)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            {colSelect("map-date", "Fecha", mapping.date, (v) => set({ date: v }))}
            {colSelect("map-description", "Descripción", mapping.description, (v) => set({ description: v }))}
            <div className="grid gap-1.5">
              <Label htmlFor="map-mode">Montos</Label>
              <NativeSelect
                id="map-mode"
                value={mapping.amount !== null ? "one" : "two"}
                onChange={(e) =>
                  e.target.value === "one"
                    ? set({ amount: mapping.debit ?? Math.min(2, width - 1), debit: null, credit: null })
                    : set({ amount: null, debit: mapping.amount ?? 2, credit: Math.min((mapping.amount ?? 2) + 1, width - 1) })
                }
              >
                <option value="one">Una columna con signo</option>
                <option value="two">Cargos y abonos separados</option>
              </NativeSelect>
            </div>
            {mapping.amount !== null ? (
              colSelect("map-amount", "Monto", mapping.amount, (v) => set({ amount: v }))
            ) : (
              <>
                {colSelect("map-debit", "Cargos (salidas)", mapping.debit, (v) => set({ debit: v }))}
                {colSelect("map-credit", "Abonos (entradas)", mapping.credit, (v) => set({ credit: v }))}
              </>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="map-date-order">Formato de fecha</Label>
              <NativeSelect id="map-date-order" value={mapping.dateOrder} onChange={(e) => set({ dateOrder: e.target.value as ImportMapping["dateOrder"] })}>
                <option value="dmy">Día/mes/año</option>
                <option value="mdy">Mes/día/año</option>
                <option value="ymd">Año-mes-día</option>
              </NativeSelect>
            </div>
          </div>
          {mapping.amount !== null && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4" checked={mapping.invertSign} onChange={(e) => set({ invertSign: e.target.checked })} />
              Los cargos vienen en positivo (invertir signo)
              {account?.isLiability && <span className="text-xs text-muted-foreground">· común en tarjetas</span>}
            </label>
          )}

          <div className="overflow-x-auto rounded-xl border border-border/60">
            <table className="w-full text-sm">
              <caption className="sr-only">Vista previa de las primeras filas</caption>
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Fila</th>
                  <th className="px-3 py-2 font-medium">Fecha</th>
                  <th className="px-3 py-2 font-medium">Descripción</th>
                  <th className="px-3 py-2 text-right font-medium">Monto</th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.slice(0, 6).map((r) => (
                  <tr key={r.line} className="border-t border-border/60">
                    <td className="px-3 py-2 text-muted-foreground">{r.line}</td>
                    <td className="whitespace-nowrap px-3 py-2">{shortDate(r.date)} {r.date.slice(0, 4)}</td>
                    <td className="max-w-[9rem] truncate px-3 py-2 sm:max-w-64">{r.description}</td>
                    <td className="px-3 py-2 text-right">
                      <Money cents={r.amount} tone="flow" signed />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted-foreground">
            {parsed.rows.length} movimientos reconocidos{parsed.skipped.length > 0 && ` · ${parsed.skipped.length} filas omitidas`}. Las salidas deben verse en negativo y las entradas en
            positivo{account?.isLiability ? " (en la tarjeta: compras negativas, pagos positivos)" : ""}.
          </p>
          {parsed.skipped.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Ver filas omitidas</summary>
              <ul className="mt-2 grid gap-0.5 text-xs text-muted-foreground">
                {parsed.skipped.slice(0, 30).map((s) => (
                  <li key={s.line}>
                    Fila {s.line}: {s.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <ActionForm action={analyze}>
            <input type="hidden" name="accountId" value={accountId} />
            <input type="hidden" name="rows" value={JSON.stringify(parsed.rows)} />
            {analysis.message && (
              <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-400">
                {analysis.message}
              </p>
            )}
            <Button type="submit" disabled={analyzing || parsed.rows.length === 0 || !isValidMapping(mapping, width)} className="w-full sm:w-auto">
              {analyzing ? "Revisando…" : "Revisar movimientos"}
            </Button>
          </ActionForm>
        </section>
      )}

      {reviewing && account && mapping && (
        <Review key={analysis.at} rows={analysis.rows!} account={account} accounts={accounts} categories={categories} fileName={fileName} mapping={mapping} />
      )}
    </div>
  );
}

type Decision = { include: boolean; kind: ImportKind; categoryId: string | null; counterpartAccountId: string | null; counterpartTxnId: string | null };

function Review({ rows, account, accounts, categories, fileName, mapping }: { rows: PreviewRow[]; account: ImportAccount; accounts: ImportAccount[]; categories: ImportCategory[]; fileName: string; mapping: ImportMapping }) {
  const [decisions, setDecisions] = useState<Record<number, Decision>>(() =>
    Object.fromEntries(
      rows.map((r) => [r.line, { include: r.status === "new", kind: r.kind, categoryId: r.categoryId, counterpartAccountId: r.counterpartAccountId, counterpartTxnId: r.counterpartTxnId }]),
    ),
  );
  const [state, confirm, pending] = useActionState<ConfirmState, FormData>(confirmImportAction, {});
  const others = accounts.filter((a) => a.id !== account.id);
  const update = (line: number, patch: Partial<Decision>) => setDecisions((d) => ({ ...d, [line]: { ...d[line], ...patch } }));

  const chosen = rows.filter((r) => decisions[r.line].include);
  const inflow = chosen.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const outflow = chosen.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0);
  const counts = { early: rows.filter((r) => r.status === "before_opening").length, duplicate: rows.filter((r) => r.status === "duplicate").length, possible: rows.filter((r) => r.status === "possible_duplicate").length, transfers: rows.filter((r) => r.counterpartTxnId).length };
  const payload = JSON.stringify({
    accountId: account.id,
    fileName: fileName || "archivo",
    mapping,
    rows: chosen.map((r) => {
      const d = decisions[r.line];
      return { line: r.line, date: r.date, amount: r.amount, description: r.description, hash: r.hash, kind: d.kind, categoryId: d.kind === "transfer" ? null : d.categoryId, counterpartAccountId: d.kind === "transfer" ? d.counterpartAccountId : null, counterpartTxnId: d.kind === "transfer" ? d.counterpartTxnId : null };
    }),
  });

  return (
    <section className="grid gap-4" aria-label="Revisión">
      <h2 className="font-medium">Revisión</h2>
      <p className="text-sm text-muted-foreground">
        {rows.length} movimientos · {counts.duplicate} ya registrados · {counts.possible} posibles duplicados · {counts.transfers} traspasos detectados
        {counts.early > 0 && ` · ${counts.early} anteriores al saldo inicial`}. Los duplicados vienen sin marcar; revisa los posibles antes de incluirlos.
      </p>
      <ul className="grid gap-2">
        {rows.map((r) => {
          const d = decisions[r.line];
          const cats = categories.filter((c) => c.kind === (d.kind === "income" ? "income" : "expense"));
          const id = `row-${r.line}`;
          return (
            <li key={r.line} data-line={r.line} className={`grid gap-2 rounded-xl border border-border/60 p-3 ${d.include ? "bg-card" : "bg-muted/40"}`}>
              <div className="flex items-start gap-3">
                <input id={`${id}-include`} type="checkbox" className="mt-1 size-4" checked={d.include} disabled={r.status === "before_opening"} onChange={(e) => update(r.line, { include: e.target.checked })} aria-label={`Importar ${r.description}`} />
                <label htmlFor={`${id}-include`} className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{r.description}</span>
                    <Money cents={r.amount} tone="flow" signed className="text-sm" />
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {shortDate(r.date)} · fila {r.line}
                  </span>
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-7">
                {r.status === "before_opening" && <Badge variant="secondary">Anterior al saldo inicial: ya está incluido en él</Badge>}
                {r.status === "duplicate" && <Badge variant="secondary">Ya registrado{r.match ? `: ${r.match.description || "sin descripción"}` : ""}</Badge>}
                {r.status === "possible_duplicate" && r.match && (
                  <Badge variant="warning">
                    ¿Duplicado? Parecido a “{r.match.description || "sin descripción"}” del {shortDate(r.match.date)}
                  </Badge>
                )}
                {r.counterpartTxnId && d.kind === "transfer" && d.counterpartTxnId && <Badge variant="default">Traspaso detectado con {accounts.find((a) => a.id === r.counterpartAccountId)?.name}</Badge>}
              </div>
              {d.include && (
                <div className="grid gap-2 pl-7 sm:grid-cols-2">
                  <NativeSelect aria-label="Tipo" value={d.kind} onChange={(e) => update(r.line, { kind: e.target.value as ImportKind })}>
                    {(["expense", "income", "transfer"] as const).map((k) => (
                      <option key={k} value={k}>
                        {KIND_LABELS[k]}
                        {k === "expense" && r.amount > 0 ? " (reembolso)" : ""}
                      </option>
                    ))}
                  </NativeSelect>
                  {d.kind === "transfer" ? (
                    <NativeSelect
                      aria-label={r.amount < 0 ? "Hacia la cuenta" : "Desde la cuenta"}
                      value={d.counterpartAccountId ?? ""}
                      onChange={(e) => update(r.line, { counterpartAccountId: e.target.value || null, counterpartTxnId: e.target.value === r.counterpartAccountId ? r.counterpartTxnId : null })}
                    >
                      <option value="">{r.amount < 0 ? "¿Hacia qué cuenta?" : "¿Desde qué cuenta?"}</option>
                      {others.map((a) => (
                        <option key={a.id} value={a.id}>
                          {r.amount < 0 ? "Hacia" : "Desde"} {a.name}
                        </option>
                      ))}
                    </NativeSelect>
                  ) : (
                    <NativeSelect aria-label="Categoría" value={d.categoryId ?? ""} onChange={(e) => update(r.line, { categoryId: e.target.value || null })}>
                      <option value="">Sin categoría</option>
                      {cats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ActionForm action={confirm} className="sticky bottom-20 grid gap-2 rounded-2xl border border-border/60 bg-card p-4 shadow-lg md:bottom-4">
        <input type="hidden" name="payload" value={payload} />
        <p className="text-sm">
          <span className="font-medium">{chosen.length} por importar</span> · entradas <Money cents={inflow} /> · salidas <Money cents={-outflow} />
        </p>
        {state.message && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {state.message}
          </p>
        )}
        <Button type="submit" disabled={pending || chosen.length === 0}>
          {pending ? "Importando…" : `Importar ${chosen.length} movimientos`}
        </Button>
      </ActionForm>
    </section>
  );
}
