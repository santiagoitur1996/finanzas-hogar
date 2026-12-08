import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireHousehold } from "@/lib/auth";

export const metadata: Metadata = { title: "Inicio" };

const QUESTIONS = [
  { q: "¿Cuánto puedo gastar?", need: "Se calcula con tus cuentas, ingresos y obligaciones." },
  { q: "¿Voy a llegar a mi meta?", need: "Se calcula al configurar la meta de luna de miel." },
  { q: "¿Cuánto dinero tengo?", need: "Registra tus cuentas y saldos." },
  { q: "¿Cuánto debo?", need: "Registra tus tarjetas y compras a MSI." },
  { q: "¿Cuánto estoy ahorrando?", need: "Se calcula con tus ingresos y gastos del mes." },
];

export default async function HomePage() {
  const ctx = await requireHousehold();
  const hasPartner = ctx.members.length >= 2;
  const steps = [
    { label: "Crear tu hogar", done: true },
    { label: "Invitar a tu pareja", done: hasPartner, href: hasPartner ? undefined : "/ajustes" },
    { label: "Registrar cuentas y saldos", done: false, milestone: "H2" },
    { label: "Registrar tarjetas y MSI", done: false, milestone: "H3" },
    { label: "Configurar la meta de luna de miel", done: false, milestone: "H4" },
  ];

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-sm text-muted-foreground">{ctx.household.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight">Hola, {ctx.member.displayName}</h1>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Configura tu centro financiero</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-3 text-sm">
                {s.done ? (
                  <CheckCircle2 className="size-5 text-accent" aria-label="Completado" />
                ) : (
                  <Circle className="size-5 text-muted-foreground" aria-label="Pendiente" />
                )}
                {s.href ? (
                  <Link href={s.href} className="font-medium underline-offset-4 hover:underline">
                    {s.label}
                  </Link>
                ) : (
                  <span className={s.done ? "text-muted-foreground line-through" : ""}>{s.label}</span>
                )}
                {s.milestone && <span className="ml-auto text-xs text-muted-foreground">Pronto</span>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <section aria-label="Las cinco preguntas" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {QUESTIONS.map((item) => (
          <Card key={item.q} className="border-dashed bg-transparent shadow-none">
            <CardHeader>
              <CardTitle>{item.q}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold text-muted-foreground/50 tabular">—</p>
              <p className="mt-1 text-sm text-muted-foreground">{item.need}</p>
            </CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
