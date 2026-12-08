import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { MOBILE_NAV, NAV_ITEMS } from "@/components/shell/nav-items";

export const metadata: Metadata = { title: "Más" };

/** Menú completo para móvil (la barra inferior solo tiene 4 accesos). */
export default function MorePage() {
  const items = NAV_ITEMS.filter((i) => !MOBILE_NAV.includes(i.href));
  return (
    <div className="grid gap-6">
      <PageHeader title="Más" />
      <Card className="divide-y divide-border/60">
        {items.map((item) => {
          const Icon = item.icon;
          return item.milestone ? (
            <div key={item.href} aria-disabled className="flex items-center gap-3 px-5 py-4 text-muted-foreground/60">
              <Icon className="size-5" aria-hidden />
              <span className="flex-1">{item.label}</span>
              <span className="text-xs">Pronto</span>
            </div>
          ) : (
            <Link key={item.href} href={item.href} className="flex items-center gap-3 px-5 py-4 hover:bg-muted/50">
              <Icon className="size-5 text-muted-foreground" aria-hidden />
              <span className="flex-1">{item.label}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </Link>
          );
        })}
      </Card>
    </div>
  );
}
