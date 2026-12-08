/**
 * Fechas de calendario como strings ISO "YYYY-MM-DD" (sin hora ni zona) para evitar
 * errores de huso horario. "Hoy" se calcula en America/Mexico_City.
 */

export type IsoDate = string;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDate(date: IsoDate): { y: number; m: number; d: number } {
  const match = ISO_RE.exec(date);
  if (!match) throw new RangeError(`Fecha inválida: ${date}`);
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) throw new RangeError(`Fecha inválida: ${date}`);
  return { y, m, d };
}

export function toIsoDate(y: number, m: number, d: number): IsoDate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toUtcMs(date: IsoDate): number {
  const { y, m, d } = parseIsoDate(date);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): IsoDate {
  const dt = new Date(ms);
  return toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

const DAY_MS = 86_400_000;

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS);
}

/** Días de `from` a `to` (positivo si `to` es posterior). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);
}

/**
 * Suma meses conservando el día; si el mes destino es más corto, usa su último día
 * (31-ene + 1 mes = 28/29-feb).
 */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const { y, m, d } = parseIsoDate(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toIsoDate(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** Fecha con día `day` en el mes de `date`, acotado al último día del mes. */
export function withDayOfMonth(date: IsoDate, day: number): IsoDate {
  const { y, m } = parseIsoDate(date);
  return toIsoDate(y, m, Math.min(day, daysInMonth(y, m)));
}

export function compareDates(a: IsoDate, b: IsoDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function monthKey(date: IsoDate): string {
  return date.slice(0, 7);
}

export const APP_TIME_ZONE = "America/Mexico_City";

/** Fecha de hoy en la zona horaria de la app. */
export function todayIso(now: Date = new Date(), timeZone: string = APP_TIME_ZONE): IsoDate {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
