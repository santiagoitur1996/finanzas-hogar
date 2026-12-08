import Link from "next/link";
import { ArrowLeftRight, Repeat, Scale } from "lucide-react";
import { Money } from "@/components/money";
import { Card } from "@/components/ui/card";
import type { Member } from "@/lib/auth";
import type { Account, Category, Transaction } from "@/lib/db/finance";

const dayFmt = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function dayLabel(date: string) {
  const s = dayFmt.format(new Date(`${date}T00:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Lista agrupada por día. Las transferencias se muestran como una sola línea (pata de salida). */
export function TransactionList({
  txns,
  accounts,
  categories,
  members,
  hideAccount = false,
}: {
  txns: Transaction[];
  accounts: Account[];
  categories: Category[];
  members: Member[];
  hideAccount?: boolean;
}) {
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const catById = new Map(categories.map((c) => [c.id, c]));
  const memberName = new Map(members.map((m) => [m.id, m.displayName]));
  const showMember = members.length > 1;

  // En listas multi-cuenta, una transferencia = 1 fila; en el detalle de una cuenta se ve su propia pata.
  const legsByTransfer = new Map<string, Transaction[]>();
  for (const t of txns) if (t.transferId) legsByTransfer.set(t.transferId, [...(legsByTransfer.get(t.transferId) ?? []), t]);
  const rows = hideAccount ? txns : txns.filter((t) => !(t.transferId && t.type === "transfer_in" && (legsByTransfer.get(t.transferId)?.length ?? 0) > 1));

  const groups = new Map<string, Transaction[]>();
  for (const t of rows) groups.set(t.date, [...(groups.get(t.date) ?? []), t]);

  return (
    <div className="grid gap-4">
      {[...groups.entries()].map(([date, items]) => (
        <section key={date} className="grid gap-1.5">
          <h3 className="px-1 text-xs font-medium text-muted-foreground">{dayLabel(date)}</h3>
          <Card>
            <ul className="divide-y divide-border/60">
              {items.map((t) => {
                const cat = t.categoryId ? catById.get(t.categoryId) : undefined;
                const parent = cat?.parentId ? catById.get(cat.parentId) : undefined;
                let title = t.merchant || t.description || cat?.name || "Sin descripción";
                let detail: string[] = [];
                let icon = null;
                if (t.transferId) {
                  const other = legsByTransfer.get(t.transferId)?.find((x) => x.id !== t.id);
                  const from = t.type === "transfer_out" ? t.accountId : other?.accountId;
                  const to = t.type === "transfer_out" ? other?.accountId : t.accountId;
                  title = t.description || "Transferencia";
                  detail = [`${accountName.get(from ?? "") ?? "Otra cuenta"} → ${accountName.get(to ?? "") ?? "otra cuenta"}`];
                  icon = <ArrowLeftRight className="size-4" aria-label="Transferencia" />;
                } else if (t.type === "adjustment") {
                  title = t.description || "Ajuste de saldo";
                  icon = <Scale className="size-4" aria-label="Ajuste" />;
                  if (!hideAccount) detail.push(accountName.get(t.accountId) ?? "");
                } else {
                  detail = [parent ? `${parent.name} › ${cat?.name}` : (cat?.name ?? "Sin categoría")];
                  if (!hideAccount) detail.push(accountName.get(t.accountId) ?? "");
                  if (t.recurringRuleId) icon = <Repeat className="size-4" aria-label="Recurrente" />;
                }
                if (showMember) detail.push(memberName.get(t.memberId) ?? "");
                // En listas generales la transferencia se muestra sin signo (no es ingreso ni gasto).
                const shownAmount = t.transferId && !hideAccount ? Math.abs(t.amount) : t.amount;
                return (
                  <li key={t.id}>
                    <Link href={`/movimientos/${t.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                        {icon ?? <span className="text-sm font-medium">{(cat?.name ?? title).slice(0, 1).toUpperCase()}</span>}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{title}</p>
                        <p className="truncate text-xs text-muted-foreground">{detail.filter(Boolean).join(" · ")}</p>
                      </div>
                      <Money cents={shownAmount} signed={!(t.transferId && !hideAccount)} tone={t.transferId && !hideAccount ? "plain" : "flow"} className="text-sm font-medium" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}
