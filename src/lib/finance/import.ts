/**
 * Importación de estados de cuenta (docs/BUSINESS_RULES.md §10): mapeo de columnas, montos y fechas en formatos
 * mexicanos, deduplicación contra lo ya registrado y detección de traspasos entre cuentas propias.
 * Puro: sin BD ni red. El hash criptográfico se inyecta (`hash`) para poder probarlo.
 */
import { addDays, daysBetween, daysInMonth, toIsoDate, type IsoDate } from "./dates";
import { parseCents, type Cents } from "./money";
import type { TxnType } from "./transactions";

export type DateOrder = "dmy" | "mdy" | "ymd";

export type ImportMapping = {
  /** Índice (base 0) de la fila de encabezados; null si el archivo no tiene. */
  headerRow: number | null;
  date: number;
  description: number;
  /** Una sola columna con signo… */
  amount: number | null;
  /** …o dos columnas: cargos (salidas) y abonos (entradas). */
  debit: number | null;
  credit: number | null;
  dateOrder: DateOrder;
  /** Solo con `amount`: los cargos vienen positivos (común en estados de cuenta de tarjeta). */
  invertSign: boolean;
};

const MINUS = /^[-−–]/;

/**
 * "$1,234.56", "-1,234.56", "(1,234.56)", "1,234.56-", "1.234,56", "MXN 500", "+20".
 * Devuelve centavos con signo, o null si no es un monto.
 */
export function parseAmount(raw: string): Cents | null {
  let s = raw.replace(/[\s ]/g, "");
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (MINUS.test(s)) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) s = s.slice(1);
  if (/[-−–]$/.test(s)) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  s = s.replace(/^(MXN|MN|M\.N\.|USD)/i, "").replace(/(MXN|MN|M\.N\.|USD)$/i, "").replace(/^\$/, "");
  if (MINUS.test(s)) {
    negative = !negative;
    s = s.slice(1);
  }
  if (!/^[\d.,']+$/.test(s) || !/\d/.test(s)) return null;
  s = s.replace(/'/g, "");

  const lastSep = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  let normalized: string;
  if (lastSep === -1) normalized = s;
  else {
    const sepChar = s[lastSep];
    const decimals = s.slice(lastSep + 1);
    const before = s.slice(0, lastSep);
    const sameCount = s.split(sepChar).length - 1;
    const otherSep = sepChar === "." ? "," : ".";
    const isDecimal =
      sameCount === 1 &&
      (decimals.length <= 2 || before.includes(otherSep) || (sepChar === "." && decimals.length >= 4)); // 4+: artefacto de flotante de Excel
    if (isDecimal) {
      if (!/^\d+$/.test(decimals)) return null;
      normalized = `${before.replace(/[.,]/g, "")}.${decimals}`;
    } else {
      // Separador de miles: grupos de 3 dígitos.
      if (!/^\d{1,3}([.,]\d{3})*$/.test(s)) return null;
      normalized = s.replace(/[.,]/g, "");
    }
  }
  if (!/^\d*(\.\d*)?$/.test(normalized)) return null;
  try {
    const cents = parseCents(normalized);
    return negative ? -cents : cents;
  } catch {
    return null;
  }
}

const MONTHS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
  sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

function valid(y: number, m: number, d: number): IsoDate | null {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return toIsoDate(y, m, d);
}

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

/** "08/12/2026", "8-dic-26", "2026-12-08", "08.12.2026 14:30", número de serie de Excel ("46364"). */
export function parseDate(raw: string, order: DateOrder): IsoDate | null {
  const s = raw.trim().replace(/[T\s]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?Z?$/i, "").trim();
  if (!s) return null;

  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial < 20000 || serial > 80000) return null;
    return addDays("1899-12-30", serial); // época de Excel (con su bisiesto ficticio de 1900 ya compensado)
  }

  const named = /^(\d{1,2})[\s\-/.]*(?:de\s+)?([a-záéíóú]{3,})\.?[\s\-/.]*(?:de\s+|del\s+)?(\d{2}|\d{4})$/i.exec(s);
  if (named) {
    const month = MONTHS[named[2].toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 3)];
    return month ? valid(fullYear(named[3]), month, Number(named[1])) : null;
  }

  const parts = /^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})$/.exec(s);
  if (!parts) {
    const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(s); // 20261208
    return compact ? valid(Number(compact[1]), Number(compact[2]), Number(compact[3])) : null;
  }
  const [, a, b, c] = parts;
  if (a.length === 4) return valid(Number(a), Number(b), Number(c));
  if (c.length !== 2 && c.length !== 4) return null;
  if (order === "mdy") return valid(fullYear(c), Number(a), Number(b));
  return valid(fullYear(c), Number(b), Number(a));
}

/** Día/mes/año salvo que los datos demuestren mes/día/año (un "día" > 12 en la segunda posición). */
export function detectDateOrder(values: readonly string[]): DateOrder {
  let dmy = 0;
  let mdy = 0;
  let ymd = 0;
  for (const v of values) {
    const p = /^(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{1,4})/.exec(v.trim());
    if (!p) continue;
    if (p[1].length === 4) ymd++;
    else if (Number(p[1]) > 12) dmy++;
    else if (Number(p[2]) > 12) mdy++;
  }
  if (ymd > 0 && dmy === 0 && mdy === 0) return "ymd";
  return mdy > 0 && dmy === 0 ? "mdy" : "dmy";
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const HEADER = {
  date: /^(fecha|date|dia)\b|fecha.*(operacion|movimiento|transaccion|compra)/,
  description: /descrip|concepto|detalle|movimiento|referencia|establecimiento|comercio|description|narrativa/,
  amount: /^(importe|monto|amount|cantidad|valor)\b/,
  debit: /cargo|retiro|debito|debit|salida|egreso/,
  credit: /abono|deposito|credito|credit|entrada|ingreso/,
  balance: /saldo|balance/,
};

/** Propone el mapeo a partir de los encabezados (las primeras 15 filas). El usuario siempre lo revisa. */
export function guessMapping(table: readonly string[][]): ImportMapping {
  const fallback: ImportMapping = { headerRow: null, date: 0, description: 1, amount: 2, debit: null, credit: null, dateOrder: "dmy", invertSign: false };
  for (let r = 0; r < Math.min(15, table.length); r++) {
    const cells = table[r].map(norm);
    const find = (re: RegExp, skip: number[] = []) => cells.findIndex((c, i) => c !== "" && !skip.includes(i) && re.test(c) && !HEADER.balance.test(c));
    const date = cells.findIndex((c) => HEADER.date.test(c));
    if (date === -1) continue;
    const description = find(HEADER.description, [date]);
    if (description === -1) continue;
    const amount = find(HEADER.amount, [date, description]);
    const debit = find(HEADER.debit, [date, description, amount]);
    const credit = find(HEADER.credit, [date, description, amount, debit]);
    const twoColumns = amount === -1 && debit !== -1 && credit !== -1;
    const dates = table.slice(r + 1, r + 60).map((row) => row[date] ?? "");
    return {
      headerRow: r,
      date,
      description,
      amount: twoColumns ? null : amount === -1 ? (debit !== -1 ? debit : null) : amount,
      debit: twoColumns ? debit : null,
      credit: twoColumns ? credit : null,
      dateOrder: detectDateOrder(dates),
      invertSign: false,
    };
  }
  return { ...fallback, dateOrder: detectDateOrder(table.slice(0, 60).map((row) => row[0] ?? "")) };
}

export type ParsedRow = { line: number; date: IsoDate; amount: Cents; description: string };
export type SkippedRow = { line: number; reason: string };

/** Aplica el mapeo. `line` es el número de fila en el archivo (base 1), para que el usuario lo ubique. */
export function applyMapping(table: readonly string[][], m: ImportMapping): { rows: ParsedRow[]; skipped: SkippedRow[] } {
  const rows: ParsedRow[] = [];
  const skipped: SkippedRow[] = [];
  const start = m.headerRow === null ? 0 : m.headerRow + 1;
  for (let i = start; i < table.length; i++) {
    const row = table[i];
    const line = i + 1;
    const rawDate = row[m.date] ?? "";
    let amount: Cents | null;
    if (m.amount !== null) {
      const a = parseAmount(row[m.amount] ?? "");
      amount = a === null ? null : m.invertSign ? -a : a;
    } else {
      const d = m.debit === null ? null : parseAmount(row[m.debit] ?? "");
      const c = m.credit === null ? null : parseAmount(row[m.credit] ?? "");
      amount = d === null && c === null ? null : Math.abs(c ?? 0) - Math.abs(d ?? 0);
    }
    const date = parseDate(rawDate, m.dateOrder);
    if (!date) {
      skipped.push({ line, reason: rawDate ? `Fecha no reconocida: "${rawDate.slice(0, 30)}"` : "Sin fecha (encabezado, total o nota)" });
      continue;
    }
    if (amount === null) {
      skipped.push({ line, reason: "Sin monto reconocible" });
      continue;
    }
    if (amount === 0) {
      skipped.push({ line, reason: "Monto en cero" });
      continue;
    }
    const description = (row[m.description] ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "(sin descripción)";
    rows.push({ line, date, amount, description });
  }
  return { rows, skipped };
}

export function normalizeDescription(s: string): string {
  return norm(s).replace(/\s+/g, " ");
}

/** Clave de deduplicación (se guarda su sha256): cuenta | fecha | monto | descripción normalizada. */
export function dedupKey(accountId: string, date: IsoDate, amount: Cents, description: string): string {
  return `${accountId}|${date}|${amount}|${normalizeDescription(description)}`;
}

export type ExistingTxn = {
  id: string;
  accountId: string;
  date: IsoDate;
  amount: Cents;
  type: TxnType;
  description: string | null;
  merchant: string | null;
  transferId: string | null;
  dedupHash: string | null;
  /** Compra a MSI o pago de la luna de miel: no puede convertirse en traspaso. */
  locked?: boolean;
};

export type ImportKind = "income" | "expense" | "transfer";
/** before_opening: anterior al saldo inicial de la cuenta (ya está incluido en él; no se importa). */
export type RowStatus = "new" | "duplicate" | "possible_duplicate" | "before_opening";

export type AnalyzedRow = ParsedRow & {
  hash: string;
  status: RowStatus;
  /** Movimiento ya registrado con el que coincide (duplicado o posible duplicado). */
  match: { id: string; date: IsoDate; amount: Cents; description: string } | null;
  kind: ImportKind;
  counterpartAccountId: string | null;
  /** Movimiento de la otra cuenta que se convertirá en la otra pata del traspaso. */
  counterpartTxnId: string | null;
};

const label = (t: ExistingTxn) => t.description || t.merchant || "";

/**
 * Clasifica cada fila: duplicado exacto (mismo hash, o misma fecha + monto + descripción), posible duplicado
 * (±$0.01 y ±3 días) o nuevo; y propone traspaso si en otra cuenta propia hay un movimiento de monto opuesto
 * en ±2 días que aún no es traspaso. Cada movimiento existente empareja con una sola fila.
 */
export function analyzeImport(args: {
  accountId: string;
  accountIsLiability: boolean;
  /** Fecha del saldo inicial: lo anterior ya está incluido en él. */
  openingDate: IsoDate;
  rows: readonly ParsedRow[];
  existing: readonly ExistingTxn[];
  hash: (key: string) => string;
}): AnalyzedRow[] {
  const { accountId, rows, existing, hash } = args;
  const same = existing.filter((e) => e.accountId === accountId && e.type !== "adjustment");
  const used = new Set<string>();
  const out: AnalyzedRow[] = rows.map((r) => ({
    ...r,
    hash: hash(dedupKey(accountId, r.date, r.amount, r.description)),
    status: r.date < args.openingDate ? "before_opening" : "new",
    match: null,
    kind: r.amount > 0 ? (args.accountIsLiability ? "transfer" : "income") : "expense",
    counterpartAccountId: null,
    counterpartTxnId: null,
  }));
  const matchOf = (e: ExistingTxn) => ({ id: e.id, date: e.date, amount: e.amount, description: label(e) });

  // 1) Duplicados exactos.
  for (const r of out) {
    if (r.status === "before_opening") continue;
    const key = normalizeDescription(r.description);
    const e = same.find((x) => !used.has(x.id) && ((x.dedupHash !== null && x.dedupHash === r.hash) || (x.date === r.date && x.amount === r.amount && normalizeDescription(label(x)) === key)));
    if (e) {
      used.add(e.id);
      r.status = "duplicate";
      r.match = matchOf(e);
    }
  }
  // 2) Posibles duplicados: el más cercano en fecha.
  for (const r of out) {
    if (r.status !== "new") continue;
    const e = closest(same.filter((x) => !used.has(x.id) && Math.abs(x.amount - r.amount) <= 1), r.date, 3);
    if (e) {
      used.add(e.id);
      r.status = "possible_duplicate";
      r.match = matchOf(e);
    }
  }
  // 3) Traspasos con otra cuenta propia.
  const others = existing.filter((e) => e.accountId !== accountId && e.transferId === null && !e.locked && (e.type === "income" || e.type === "expense"));
  for (const r of out) {
    if (r.status === "duplicate" || r.status === "before_opening") continue;
    const e = closest(others.filter((x) => !used.has(x.id) && x.amount === -r.amount), r.date, 2);
    if (e) {
      used.add(e.id);
      r.kind = "transfer";
      r.counterpartAccountId = e.accountId;
      r.counterpartTxnId = e.id;
    }
  }
  return out;
}

function closest(candidates: readonly ExistingTxn[], date: IsoDate, maxDays: number): ExistingTxn | null {
  let best: ExistingTxn | null = null;
  let bestDays = Infinity;
  for (const c of candidates) {
    const d = Math.abs(daysBetween(date, c.date));
    if (d <= maxDays && d < bestDays) {
      best = c;
      bestDays = d;
    }
  }
  return best;
}
