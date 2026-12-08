/**
 * Categorización automática por historial: el comercio se normaliza y se sugiere la categoría
 * usada con más frecuencia (desempate: la más reciente).
 */

export function normalizeMerchant(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(sa de cv|s\.a\. de c\.v\.|sapi|s de rl|mx|mex|mexico|cdmx)\b/g, " ")
    .replace(/\s*[*#].*$/, "") // "UBER *TRIP 1234" → "uber" (lo que sigue al * es detalle del cargo)
    .replace(/\d{3,}/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type CategorizedHistory = { merchant: string | null; categoryId: string | null; date: string };

export function suggestCategory(merchant: string, history: readonly CategorizedHistory[]): string | null {
  const key = normalizeMerchant(merchant);
  if (!key) return null;
  const usable = history.filter((h) => h.merchant && h.categoryId);
  // Coincidencia exacta primero; si no hay, prefijo ("walmart" ↔ "walmart express").
  const exact = usable.filter((h) => normalizeMerchant(h.merchant!) === key);
  const pool =
    exact.length > 0
      ? exact
      : usable.filter((h) => {
          const hk = normalizeMerchant(h.merchant!);
          return (hk.length >= 4 && key.startsWith(hk)) || (key.length >= 4 && hk.startsWith(key));
        });
  return mostFrequent(pool);
}

function mostFrequent(pool: readonly CategorizedHistory[]): string | null {
  const stats = new Map<string, { count: number; last: string }>();
  for (const h of pool) {
    const s = stats.get(h.categoryId!) ?? { count: 0, last: "" };
    s.count += 1;
    if (h.date > s.last) s.last = h.date;
    stats.set(h.categoryId!, s);
  }
  let best: string | null = null;
  let bestStat = { count: 0, last: "" };
  for (const [id, s] of stats) {
    if (s.count > bestStat.count || (s.count === bestStat.count && s.last > bestStat.last)) {
      best = id;
      bestStat = s;
    }
  }
  return best;
}

/** Categorías más usadas (para los chips de captura rápida). */
export function topCategories(history: readonly { categoryId: string | null }[], limit: number): string[] {
  const counts = new Map<string, number>();
  for (const h of history) if (h.categoryId) counts.set(h.categoryId, (counts.get(h.categoryId) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}
