const shortFmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
const longFmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthFmt = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });

const asDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/** "25 dic" */
export const shortDate = (iso: string) => shortFmt.format(asDate(iso)).replace(".", "");
/** "25 de diciembre de 2026" */
export const longDate = (iso: string) => longFmt.format(asDate(iso));
/** "Marzo de 2027" (YYYY-MM) */
export function monthLabel(month: string) {
  const s = monthFmt.format(asDate(`${month}-01`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function daysLeftLabel(days: number) {
  if (days < 0) return `vencido hace ${-days} día${days === -1 ? "" : "s"}`;
  if (days === 0) return "vence hoy";
  return `en ${days} día${days === 1 ? "" : "s"}`;
}

export const percentFromBp = (bp: number, digits = 0) => `${(bp / 100).toFixed(digits)} %`;
