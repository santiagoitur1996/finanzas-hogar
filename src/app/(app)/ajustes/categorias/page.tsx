import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCategories, type Category } from "@/lib/db/finance";
import { setCategoryArchived, setCategoryNature } from "./actions";
import { CategoryForm } from "./category-form";

export const metadata: Metadata = { title: "Categorías" };

const NATURE_LABEL = { essential: "Esencial", discretionary: "Discrecional", extraordinary: "Extraordinario" } as const;

function Row({ c, child = false }: { c: Category; child?: boolean }) {
  return (
    <li className={`flex flex-wrap items-center gap-2 py-2 text-sm ${child ? "pl-6" : ""} ${c.archived ? "opacity-50" : ""}`}>
      <span className={child ? "" : "font-medium"}>{c.name}</span>
      {c.kind === "expense" && !child && (
        <form action={setCategoryNature} className="ml-auto">
          <input type="hidden" name="id" value={c.id} />
          <select
            name="nature"
            defaultValue={c.nature ?? "discretionary"}
            aria-label={`Naturaleza de ${c.name}`}
            className="h-8 rounded-lg border border-input bg-background px-2 text-xs"
          >
            {Object.entries(NATURE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <Button type="submit" size="sm" variant="ghost">Aplicar</Button>
        </form>
      )}
      <form action={setCategoryArchived} className={c.kind === "expense" && !child ? "" : "ml-auto"}>
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="archive" value={c.archived ? "0" : "1"} />
        <Button type="submit" size="sm" variant="ghost">{c.archived ? "Restaurar" : "Ocultar"}</Button>
      </form>
    </li>
  );
}

export default async function CategoriesPage() {
  const categories = await getCategories();
  const roots = categories.filter((c) => !c.parentId);
  const section = (kind: "expense" | "income", title: string) => (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardContent>
        <ul className="divide-y divide-border/60">
          {roots.filter((r) => r.kind === kind).map((r) => (
            <li key={r.id}>
              <ul>
                <Row c={r} />
                {categories.filter((c) => c.parentId === r.id).map((c) => <Row key={c.id} c={c} child />)}
              </ul>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
  return (
    <div className="grid gap-6">
      <PageHeader title="Categorías" subtitle="Ajustes" />
      <p className="text-sm text-muted-foreground">
        Ocultar una categoría la quita de la captura sin perder el historial. La naturaleza (esencial, discrecional, extraordinario)
        define cómo se calcula tu presupuesto y tu Safe to Spend.
      </p>
      <Card>
        <CardHeader><CardTitle>Nueva categoría</CardTitle></CardHeader>
        <CardContent><CategoryForm roots={roots.filter((r) => !r.archived).map((r) => ({ id: r.id, name: r.name, kind: r.kind }))} /></CardContent>
      </Card>
      {section("expense", "Gastos")}
      {section("income", "Ingresos")}
    </div>
  );
}
