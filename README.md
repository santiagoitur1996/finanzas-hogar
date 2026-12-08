# Brújula — finanzas personales del hogar (nombre provisional)

Centro de control financiero y asesor de ahorro para una pareja: liquidez real, tarjetas, meses sin intereses,
Safe to Spend y metas (luna de miel 2027). Diseño y reglas en [`docs/`](docs/).

**Estado:** H1 (cimientos), H2 (cuentas y movimientos), H3 (tarjetas y MSI), H4 (metas, luna de miel y Safe to Spend) y H5 (dashboard, salud, alertas, importación y exportación) terminados. Ver [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Requisitos
Node.js 22+, Docker (para Supabase local).

## Puesta en marcha local
```bash
npm install
npm run db:start            # Supabase local; imprime URL y PUBLISHABLE_KEY
cp .env.example .env.local  # pega la PUBLISHABLE_KEY
npm run dev                 # http://localhost:3000
```

## Pruebas
```bash
npm test          # motor financiero + RLS (RLS requiere Supabase local)
npm run lint && npm run typecheck && npm run build
```
Flujos en navegador: ver [`e2e/README.md`](e2e/README.md).

## Stack
Next.js 16 · TypeScript · Tailwind CSS 4 · componentes estilo shadcn/ui · Supabase (Postgres + Auth + RLS) · Vitest.
