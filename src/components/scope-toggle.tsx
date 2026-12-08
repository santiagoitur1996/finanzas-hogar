import Link from "next/link";
import { cn } from "@/lib/utils";
import type { Scope } from "@/lib/db/finance";

/** Selector Yo / Hogar mediante el parámetro ?vista= (se conserva al navegar). */
export function ScopeToggle({ scope, basePath, hasPartner }: { scope: Scope; basePath: string; hasPartner: boolean }) {
  if (!hasPartner) return null;
  const item = (value: Scope, label: string) => (
    <Link
      href={value === "yo" ? basePath : `${basePath}?vista=hogar`}
      aria-current={scope === value ? "page" : undefined}
      className={cn(
        "flex h-8 items-center rounded-lg px-3 text-sm font-medium text-muted-foreground",
        scope === value && "bg-background text-foreground shadow-sm",
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Alcance" className="inline-flex gap-1 rounded-xl bg-muted p-1">
      {item("yo", "Yo")}
      {item("hogar", "Hogar")}
    </nav>
  );
}
