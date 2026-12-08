import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertList } from "@/components/alert-list";
import { Money, formatCentsInput } from "@/components/money";
import { PageHeader } from "@/components/page-header";
import { UtilizationMeter } from "@/components/utilization-meter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCardViews } from "@/lib/db/cards";
import { upcomingCardOutflows } from "@/lib/finance/cards";
import { addMonths, todayIso } from "@/lib/finance/dates";
import { unbilledAt } from "@/lib/finance/msi";
import { daysLeftLabel, longDate, percentFromBp, shortDate } from "@/lib/format";
import { deleteStatement } from "../actions";
import { CardDetailsForm, ExistingMsiForm, StatementForm } from "../card-forms";
import { PlanItem } from "../plan-item";

export const metadata: Metadata = { title: "Tarjeta" };

const SOURCE_LABEL = { statement: "Estado de cuenta", estimate: "Estimado", before_tracking: "Antes de tu registro" } as const;

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function Row({ label, children, strong }: { label: React.ReactNode; children: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-semibold" : undefined}>{children}</span>
    </div>
  );
}

export default async function CardPage({ params }: PageProps<"/tarjetas/[id]">) {
  const { id } = await params;
  const view = (await getCardViews()).find((v) => v.account.id === id);
  if (!view) notFound();
  const { account, details, status, info } = view;
  const today = todayIso();
  const canEdit = account.isMine;

  const payHref = `/movimientos/nuevo?tipo=transferencia&hacia=${account.id}${
    status && status.current.remaining > 0 ? `&monto=${formatCentsInput(status.current.remaining)}` : ""
  }`;

  return (
    <div className="grid gap-6">
      <PageHeader
        title={account.name}
        subtitle={
          <Link href="/tarjetas" className="hover:underline">
            Tarjetas{details?.last4 ? ` · terminación ${details.last4}` : ""}
            {!account.isMine ? ` · de ${account.ownerName}` : ""}
          </Link>
        }
        actions={
          <>
            <Button asChild size="sm" variant="outline">
              <Link href={`/movimientos/nuevo?cuenta=${account.id}`}>Registrar compra</Link>
            </Button>
            <Button asChild size="sm">
              <Link href={payHref}>Registrar pago</Link>
            </Button>
          </>
        }
      />

      {!details || !status || !info ? (
        <Card>
          <CardHeader>
            <CardTitle>Configura la tarjeta</CardTitle>
            <p className="text-sm text-muted-foreground">
              Deuda registrada: <Money cents={view.debt} />. Con el día de corte y el límite calculamos tu pago para no generar intereses, fechas
              límite y el calendario de tus MSI.
            </p>
          </CardHeader>
          <CardContent>
            {canEdit ? (
              <CardDetailsForm accountId={account.id} initial={null} />
            ) : (
              <p className="text-sm text-muted-foreground">Solo {account.ownerName} puede configurar esta tarjeta.</p>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <AlertList alerts={view.alerts} />

          <section className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Pago del corte del {shortDate(status.current.closingDate)}
                  <Badge variant={status.current.source === "statement" ? "success" : "secondary"}>
                    {SOURCE_LABEL[status.current.source]}
                  </Badge>
                </CardTitle>
                <Money cents={status.current.remaining} className="text-3xl font-semibold" />
                <p className="text-sm text-muted-foreground">
                  {status.current.remaining > 0
                    ? `Para no generar intereses · límite ${longDate(status.current.dueDate)} (${daysLeftLabel(status.current.daysLeft)})`
                    : "Cubierto: no generará intereses."}
                </p>
              </CardHeader>
              <CardContent className="divide-y divide-border/60">
                <Row label="Pago para no generar intereses">
                  <Money cents={status.current.noInterest} />
                </Row>
                <Row label="Pagado desde el corte">
                  <Money cents={status.current.paidSince} />
                </Row>
                <Row label="Pago mínimo restante">
                  <Money cents={status.current.minimum} />
                </Row>
                {status.current.source === "before_tracking" && (
                  <p className="pt-2 text-xs text-muted-foreground">
                    Este corte venció antes de que registraras la tarjeta, así que lo damos por pagado y tu saldo inicial cuenta para el ciclo
                    abierto. Si quedó pendiente, captura su estado de cuenta (fecha de corte {shortDate(status.current.closingDate)}).
                  </p>
                )}
                {status.current.lowConfidence && (
                  <p className="pt-2 text-xs text-amber-700 dark:text-amber-400">
                    Tu saldo inicial es posterior a este corte, así que la cifra puede incluir compras del ciclo nuevo. Captura el estado de cuenta para
                    precisarla.
                  </p>
                )}
                <p className="pt-2 text-xs text-muted-foreground">
                  Pagar solo el mínimo genera intereses sobre el resto{details.interestRateBp ? ` (tasa ${percentFromBp(details.interestRateBp, 1)} anual)` : ""}.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Deuda total</CardTitle>
                <Money cents={status.debt} className="text-3xl font-semibold" />
                <UtilizationMeter bp={status.utilizationBp} className="mt-1" />
                <p className="text-sm text-muted-foreground">
                  {percentFromBp(status.utilizationBp)} de <Money cents={details.creditLimit} /> · disponible <Money cents={status.available} />
                </p>
              </CardHeader>
              <CardContent className="divide-y divide-border/60">
                <Row label="Del corte cerrado, sin pagar">
                  <Money cents={status.current.remaining} />
                </Row>
                <Row label={`Ciclo abierto (corte ${shortDate(status.nextClosing)}, pago ${shortDate(status.nextDueDate)})${status.nextSource === "statement" ? " · estado de cuenta" : ""}`}>
                  <Money cents={status.nextProjected} />
                </Row>
                <Row label="Mensualidades MSI por facturar">
                  <Money cents={unbilledAt(view.installments, status.nextClosing)} />
                </Row>
              </CardContent>
            </Card>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Próximos pagos</CardTitle>
            </CardHeader>
            <CardContent>
              {(() => {
                const flows = upcomingCardOutflows(info, status, view.installments, addMonths(today, 6), today);
                const byDate = new Map<string, number>();
                for (const f of flows) byDate.set(f.date, (byDate.get(f.date) ?? 0) + f.amount);
                return byDate.size === 0 ? (
                  <p className="text-sm text-muted-foreground">Nada pendiente en los próximos 6 meses.</p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {[...byDate].map(([date, amount]) => (
                      <li key={date}>
                        <Row label={longDate(date)}>
                          <Money cents={amount} />
                        </Row>
                      </li>
                    ))}
                  </ul>
                );
              })()}
              <p className="mt-2 text-xs text-muted-foreground">
                Incluye lo acumulado en el ciclo abierto y las mensualidades MSI; las compras futuras se sumarán al registrarlas.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Meses sin intereses</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              {view.plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin MSI. Las compras nuevas a meses se registran desde «Registrar compra» activando «A meses sin intereses».
                </p>
              ) : (
                <ul className="-mx-4 divide-y divide-border/60">
                  {view.plans.map((p) => (
                    <PlanItem key={p.plan.id} status={p} today={today} canEdit />
                  ))}
                </ul>
              )}
              <details className="rounded-xl border border-border p-4">
                <summary className="cursor-pointer text-sm font-medium">Agregar un MSI que ya tenías</summary>
                <p className="mt-2 text-sm text-muted-foreground">
                  Para compras hechas antes del {longDate(account.openingDate)}: su saldo ya está en la deuda inicial, solo registramos el calendario.
                </p>
                <div className="mt-3">
                  <ExistingMsiForm cards={[{ id: account.id, name: account.name }]} />
                </div>
              </details>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Estados de cuenta</CardTitle>
              <p className="text-sm text-muted-foreground">Captura las cifras de tu estado de cuenta: sustituyen la estimación de ese corte.</p>
            </CardHeader>
            <CardContent className="grid gap-4">
              {view.statements.length > 0 && (
                <ul className="divide-y divide-border/60">
                  {view.statements.slice(0, 12).map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span>
                        Corte {shortDate(s.closingDate)} · límite {shortDate(s.dueDate)}
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="text-muted-foreground">
                          Saldo <Money cents={s.statementBalance} /> · sin intereses <Money cents={s.noInterestPayment} />
                        </span>
                        <form action={deleteStatement}>
                          <input type="hidden" name="id" value={s.id} />
                          <Button type="submit" size="sm" variant="ghost" aria-label={`Eliminar estado de cuenta del ${s.closingDate}`}>
                            Eliminar
                          </Button>
                        </form>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {/* Si el corte cerrado ya está resuelto (capturado o anterior al registro), se propone el siguiente. */}
              {status.current.source === "estimate" ? (
                <StatementForm accountId={account.id} closingDate={status.lastClosing} dueDate={status.current.dueDate} />
              ) : (
                <StatementForm accountId={account.id} closingDate={status.nextClosing} dueDate={status.nextDueDate} />
              )}
            </CardContent>
          </Card>

          {(details.annualFee || details.benefits) && (
            <Card>
              <CardHeader>
                <CardTitle>Costo y beneficios</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-1 text-sm">
                {details.annualFee != null && details.annualFeeMonth && (
                  <p>
                    Anualidad <Money cents={details.annualFee} /> en {MONTHS[details.annualFeeMonth - 1]}
                    {status.nextAnnualFee && <span className="text-muted-foreground"> · próxima {longDate(status.nextAnnualFee.date)}</span>}
                  </p>
                )}
                {details.benefits && <p className="text-muted-foreground">{details.benefits}</p>}
              </CardContent>
            </Card>
          )}

          {canEdit && (
            <Card>
              <CardHeader>
                <CardTitle>Datos de la tarjeta</CardTitle>
              </CardHeader>
              <CardContent>
                <details>
                  <summary className="cursor-pointer text-sm text-muted-foreground">
                    Corte día {details.statementDay} · {details.paymentDueDays} días para pagar · límite <Money cents={details.creditLimit} /> — editar
                  </summary>
                  <div className="mt-4">
                    <CardDetailsForm accountId={account.id} initial={details} />
                  </div>
                </details>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <p className="text-xs text-muted-foreground">
        <Link href={`/cuentas/${account.id}`} className="underline underline-offset-4">
          Ver movimientos y conciliar con el banco
        </Link>
      </p>
    </div>
  );
}
