"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { MOBILE_NAV, MORE_ITEM, NAV_ITEMS } from "./nav-items";

export function Sidebar({ householdName }: { householdName: string }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border/60 px-3 py-5 md:flex">
      <div className="mb-6 flex items-center gap-2 px-3 font-semibold tracking-tight">
        <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
          <Compass className="size-4" aria-hidden />
        </span>
        <span className="truncate">{householdName}</span>
      </div>
      <Link
        href="/movimientos/nuevo"
        className="mb-4 flex h-10 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        <Plus className="size-4" aria-hidden /> Registrar
      </Link>
      <nav aria-label="Principal" className="grid gap-0.5">
        {NAV_ITEMS.map((item) => {
          const active = pathname.startsWith(item.href);
          const Icon = item.icon;
          if (item.milestone) {
            return (
              <span
                key={item.href}
                aria-disabled
                className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground/60"
                title={`Disponible en ${item.milestone}`}
              >
                <Icon className="size-4" aria-hidden />
                {item.label}
                <span className="ml-auto text-[10px] font-medium uppercase tracking-wide">Pronto</span>
              </span>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors hover:bg-muted",
                active && "bg-muted font-medium",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const items = MOBILE_NAV.map((href) => [...NAV_ITEMS, MORE_ITEM].find((i) => i.href === href)!);
  const left = items.slice(0, 2);
  const right = items.slice(2);

  const render = (item: (typeof items)[number]) => {
    const Icon = item.icon;
    const active = pathname.startsWith(item.href);
    const content = (
      <>
        <Icon className="size-5" aria-hidden />
        <span className="text-[11px]">{item.label}</span>
      </>
    );
    return item.milestone ? (
      <span key={item.href} aria-disabled className="flex flex-1 flex-col items-center gap-0.5 py-2 text-muted-foreground/50">
        {content}
      </span>
    ) : (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn("flex flex-1 flex-col items-center gap-0.5 py-2 text-muted-foreground", active && "text-foreground")}
      >
        {content}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 flex items-center border-t border-border/60 bg-background/90 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {left.map(render)}
      <span className="flex flex-1 justify-center">
        <Link
          href="/movimientos/nuevo"
          className="-mt-6 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Plus className="size-6" aria-hidden />
          <span className="sr-only">Registrar movimiento</span>
        </Link>
      </span>
      {right.map(render)}
    </nav>
  );
}
