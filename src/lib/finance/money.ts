/**
 * Dinero en centavos enteros. Nunca usar float para montos.
 * Ver docs/BUSINESS_RULES.md §1.
 */

export const CURRENCIES = ["MXN", "USD", "EUR", "ZAR", "NAD", "SAR", "TRY", "MUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Centavos enteros (puede ser negativo). */
export type Cents = number;

const MAX_SAFE_CENTS = Number.MAX_SAFE_INTEGER;

function assertCents(value: number): Cents {
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_SAFE_CENTS) {
    throw new RangeError(`Monto inválido en centavos: ${value}`);
  }
  return value;
}

/**
 * Convierte texto capturado por el usuario o un `numeric` de Postgres a centavos.
 * Acepta "1,234.56", "$1,234.5", "-20", "1234.567" (redondeo half-even a 2 decimales).
 * Se parsea como texto para no pasar por binario flotante.
 */
export function parseCents(input: string | number): Cents {
  let text: string;
  if (typeof input === "number") {
    if (!Number.isFinite(input)) throw new RangeError("Monto no finito");
    // Números de PostgREST para numeric(14,2): toFixed(6) evita notación exponencial
    // y conserva suficientes decimales para redondear correctamente.
    text = input.toFixed(6);
  } else {
    text = input.trim().replace(/[\s$,]/g, "").replace(/^MXN/i, "");
  }
  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[2] === "" && (match[3] ?? "") === "")) {
    throw new RangeError(`No es un monto válido: "${String(input)}"`);
  }
  const sign = match[1] === "-" ? -1n : 1n;
  const intPart = BigInt(match[2] || "0");
  const frac = (match[3] ?? "").padEnd(3, "0");
  const firstTwo = BigInt(frac.slice(0, 2));
  const rest = frac.slice(2);
  let cents = intPart * 100n + firstTwo;
  // Half-even sobre los dígitos restantes.
  const restDigits = rest.replace(/0+$/, "");
  if (restDigits.length > 0) {
    const firstRest = Number(rest[0]);
    const tailNonZero = /[1-9]/.test(rest.slice(1));
    if (firstRest > 5 || (firstRest === 5 && tailNonZero) || (firstRest === 5 && !tailNonZero && cents % 2n === 1n)) {
      cents += 1n;
    }
  }
  return assertCents(Number(sign * cents));
}

/** Centavos → string decimal para enviar a Postgres `numeric`. */
export function centsToDecimalString(cents: Cents): string {
  assertCents(cents);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function sum(values: readonly Cents[]): Cents {
  let total = 0;
  for (const v of values) total += v;
  return assertCents(total);
}

/** División entera con redondeo half-even (bancario). */
function divRoundHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError("División entre cero");
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let q = n / d;
  const r = n % d;
  const twice = r * 2n;
  if (twice > d || (twice === d && q % 2n === 1n)) q += 1n;
  return negative ? -q : q;
}

const RATE_SCALE = 100_000_000n; // 8 decimales, igual que numeric(18,8)

/** Convierte una tasa decimal ("17.85432100" o 17.854321) a entero escalado 1e8. */
export function parseRate(rate: string | number): bigint {
  const text = typeof rate === "number" ? rate.toFixed(8) : rate.trim();
  const match = /^(\d+)(?:\.(\d{0,8})\d*)?$/.exec(text);
  if (!match) throw new RangeError(`Tipo de cambio inválido: ${String(rate)}`);
  const scaled = BigInt(match[1]) * RATE_SCALE + BigInt((match[2] ?? "").padEnd(8, "0"));
  if (scaled <= 0n) throw new RangeError("El tipo de cambio debe ser mayor a cero");
  return scaled;
}

/** Convierte centavos de una divisa a otra con el tipo de cambio dado (1 unidad origen = rate unidades destino). */
export function convert(cents: Cents, rate: string | number): Cents {
  const scaled = parseRate(rate);
  return assertCents(Number(divRoundHalfEven(BigInt(cents) * scaled, RATE_SCALE)));
}

/** Multiplica por un porcentaje expresado en puntos base (800 = 8 %). Half-even. */
export function applyBasisPoints(cents: Cents, basisPoints: number): Cents {
  if (!Number.isInteger(basisPoints)) throw new RangeError("Los puntos base deben ser enteros");
  return assertCents(Number(divRoundHalfEven(BigInt(cents) * BigInt(basisPoints), 10_000n)));
}

/** Divide `cents` entre `numerator/denominator` con half-even (p. ej. requerido diario). */
export function ratio(cents: Cents, numerator: number, denominator: number): Cents {
  return assertCents(Number(divRoundHalfEven(BigInt(cents) * BigInt(numerator), BigInt(denominator))));
}

/**
 * Reparte un total en `parts` pagos. Los centavos sobrantes se cargan a los primeros pagos,
 * como lo hacen los bancos con los MSI: 10,000 / 3 = 3,333.34 + 3,333.33 + 3,333.33.
 */
export function allocateEvenly(total: Cents, parts: number): Cents[] {
  if (!Number.isInteger(parts) || parts <= 0) throw new RangeError("Número de partes inválido");
  assertCents(total);
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / parts);
  const remainder = abs - base * parts;
  return Array.from({ length: parts }, (_, i) => sign * (base + (i < remainder ? 1 : 0)));
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: Currency, compact: boolean): Intl.NumberFormat {
  const key = `${currency}|${compact}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency,
      currencyDisplay: currency === "MXN" ? "narrowSymbol" : "code",
      ...(compact
        ? { notation: "compact", maximumFractionDigits: 1 }
        : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
    formatters.set(key, f);
  }
  return f;
}

/** "$12,345.67" (MXN) o "USD 1,200.00". */
export function formatMoney(cents: Cents, currency: Currency = "MXN", opts: { compact?: boolean } = {}): string {
  return formatter(currency, opts.compact ?? false).format(cents / 100).replace(/ /g, " ");
}
