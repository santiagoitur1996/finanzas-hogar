# CLAUDE.md

@AGENTS.md

Plataforma de finanzas personales para una pareja (hogar de 2 usuarios). Meta prioritaria: luna de miel
(tope $450,000 MXN, boda 2027-09-25). Comunicación con el usuario: **español**, tono profesional y analítico, MXN.

## Lee antes de trabajar
- `docs/PRD.md` — alcance y requisitos (MVP vertical).
- `docs/BUSINESS_RULES.md` — **fuente de verdad** de cálculos (doble conteo, MSI, StS, metas, salud).
- `docs/ARCHITECTURE.md` — stack, estructura, modelo de datos, RLS.
- `docs/ROADMAP.md` y `docs/PROGRESS.md` — dónde vamos y decisiones tomadas/pendientes.

## Comandos
- `npm run db:start` — Supabase local (Docker) con los servicios mínimos. `npm run db:reset` reaplica migraciones.
- `npm run dev` — app en http://localhost:3000 (requiere `.env.local`, ver `.env.example`).
- `npm test` — Vitest: motor financiero + pruebas RLS (estas se omiten si Supabase local no está arriba).
- `npm run lint` · `npm run typecheck` · `npm run build`.

## Convenciones
- Next.js 16: `proxy.ts` (no middleware), `PageProps`/`LayoutProps` globales, `cacheComponents` desactivado
  a propósito. Consulta `node_modules/next/dist/docs/` antes de usar APIs de Next.
- UI con convenciones de shadcn/ui escritas a mano en `src/components/ui` (el registro de shadcn no es accesible
  desde el entorno de nube). Textos de UI en español de México.
- Mutaciones: Server Actions + Zod + `useActionState`. Errores de funciones SQL con `raise ... errcode 'P0001'`
  y mensaje en español (se muestran al usuario tal cual).
- Inserciones con invariantes (hogar, invitaciones) solo mediante funciones `SECURITY DEFINER`.

## Reglas no negociables
- Montos: centavos enteros en TS, `numeric(14,2)` en BD. Nunca `float` para dinero.
- Todo cálculo financiero vive en `src/lib/finance` (puro, sin BD) y tiene pruebas Vitest.
- Pago de tarjeta y traspasos = transferencias, nunca gastos. Sin doble contabilización.
- RLS en cada tabla nueva, con prueba en `tests/`. Nunca guardar número completo de tarjeta, CVV, NIP ni credenciales bancarias.
- Nunca inventar datos financieros del usuario ni poner datos personales en el repo (seed solo con catálogos).
- La IA interpreta resultados del motor; no calcula ni ejecuta movimientos de dinero.
- Al terminar un hito: correr pruebas, actualizar `docs/PROGRESS.md` y dar instrucciones de prueba.
