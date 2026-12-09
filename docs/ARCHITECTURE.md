# Arquitectura técnica

> Estado: BORRADOR PARA APROBACIÓN · 2026-12-08

## 1. Stack

| Capa | Tecnología | Motivo |
|---|---|---|
| Frontend + backend | Next.js 16 (App Router, Server Components, Server Actions), TypeScript estricto | Un solo proyecto, despliegue simple en Vercel |
| UI | Tailwind CSS + shadcn/ui + lucide-react; Recharts para gráficas | Estética premium y accesible sin diseño desde cero |
| Datos | Supabase: Postgres 16, Auth, RLS, Storage (archivos de importación) | RLS por hogar, auth incluido, plan gratuito suficiente |
| Validación | Zod (formularios, server actions, importación) | Un esquema para cliente y servidor |
| Motor financiero | TypeScript puro en `src/lib/finance`, sin dependencias de BD | Testeable al 100 %, reutilizable por la IA |
| Pruebas | Vitest (unitarias del motor) + Playwright (flujos críticos E2E) | |
| PWA | Manifest + service worker mínimo | Instalar en el celular para captura rápida |
| IA (fase 5) | Claude API vía herramientas que llaman al motor (decisión pendiente: API directa vs. AI Gateway) | |
| Tareas programadas (fase 5) | Vercel Schedules → route handler → correo/Telegram | Evita operar n8n mientras no haga falta |
| Tipos de cambio | API SIE de Banxico (FIX) + captura manual | Gratuita y oficial |

## 2. Estructura del repositorio

```
src/
  app/
    (auth)/login, registro, invitacion/[token]
    (app)/                      ← protegido por proxy + RLS
      inicio/                   dashboard (5 preguntas, salud, alertas, tendencia)
      primeros-pasos/           configuración inicial guiada
      movimientos/              lista, filtros, captura, recurrentes
      importar/                 CSV/XLSX: columnas → revisión → confirmar; historial con deshacer
      salud/, alertas/
      cuentas/                  cuentas, detalle, patrimonio
      tarjetas/                 tarjetas, estados de cuenta
      msi/                      planes, calendario, simulador
      metas/                    metas, detalle; luna-de-miel/
      calendario/
      ajustes/                  hogar, miembros, categorías, colchón, exportar
    exportar/route.ts           descarga JSON (respaldo) y CSV de movimientos
  components/ui                 shadcn
  components/<dominio>          tarjetas KPI, gráficas, formularios
  lib/
    finance/                    MOTOR PURO: money, dates, accounts, transactions, cards, msi, goals, trip,
                                sts, health, alerts, import  (+ *.test.ts)
    import/                     lectura de archivos (CSV, XLSX) y escritura de CSV; corre en el navegador
    db/                         clientes Supabase (server/browser), queries tipadas, mappers BD→motor
    validation/                 esquemas Zod
supabase/
  migrations/                   SQL versionado (tablas, RLS, funciones)
  seed.sql                      solo categorías por defecto (NUNCA datos personales)
docs/                           PRD, arquitectura, reglas, UX, roadmap, progreso
```

Flujo de datos: Server Component → `lib/db` (consulta con la sesión del usuario, RLS aplica) → mapper →
`lib/finance` (cálculo puro) → componentes. Las mutaciones van por Server Actions validadas con Zod.

## 3. Modelo de datos (resumen)

Todas las tablas llevan `id uuid`, `household_id`, `created_at`, `updated_at`. Montos `numeric(14,2)`.

| Tabla | Campos clave |
|---|---|
| `households` | name, base_currency (MXN), settings jsonb (colchón, horizonte StS, % contingencia) |
| `household_members` | user_id → auth.users, display_name, role (`owner`/`member`) |
| `household_invites` | email, token_hash, expires_at, accepted_at |
| ~~`institutions`~~ | No hace falta: la institución es texto libre en `accounts` y el mapeo de columnas se recuerda por cuenta (último `import_batches.mapping`) |
| `accounts` | owner_member_id, visibility (`shared`/`private`), name, institution_id, type (`checking`,`savings`,`cash`,`investment`,`credit_card`,`loan`,`asset`,`other_liability`), currency (solo MXN hasta H4), is_liquid, opening_balance, opening_date, annual_yield_bp, archived_at |
| `credit_card_details` | account_id (PK, 1:1 con cuenta `credit_card`), last4 (char(4), solo dígitos), credit_limit, statement_day, payment_due_days, annual_fee, annual_fee_month, interest_rate_bp, benefits. Solo el dueño de la cuenta escribe |
| `card_statements` | account_id, closing_date (único por tarjeta), due_date, statement_balance, no_interest_payment, minimum_payment (≤ PNGI) |
| `categories` | parent_id, name, kind (`income`/`expense`), nature (`essential`/`discretionary`/`extraordinary`), icon, color |
| ~~`merchant_rules`~~ | No hace falta: la categoría se sugiere a partir del historial de movimientos (`categorize.ts`) |
| `transactions` | account_id, member_id, date, amount (>0), type (`income`,`expense`,`transfer_out`,`transfer_in`,`adjustment`), category_id, merchant, description, transfer_id (liga las 2 patas), installment_plan_id, goal_id, is_refund, status (`posted`/`pending`), import_batch_id, dedup_hash (sha256 de cuenta·fecha·monto·descripción normalizada) |
| `installment_plans` | card_account_id, purchase_transaction_id (único; null = MSI previo al saldo inicial; borrar el gasto borra el plan), merchant, concept, original_amount, purchase_date, months (1–48), first_closing_date, closed_at (liquidación anticipada). Trigger valida tarjeta y que el gasto coincida; otro trigger protege el monto del gasto |
| `recurring_rules` | account_id, member_id, type (income/expense), amount, category_id, frequency (`weekly`,`biweekly`,`semimonthly`,`monthly`,`yearly`), anchor_day(s), start/end, certainty (`confirmed`/`expected`) |
| `planned_items` | eventos únicos: bono, aguinaldo, pago a proveedor; date, amount, type, certainty, goal_id |
| `goals` | name, type (`honeymoon`,`wedding`,`emergency`,`travel`,`purchase`,`investment`,`other`), target_amount, start_date, deadline, priority 1–5, is_shared (personal = solo quien la creó), created_by, archived_at |
| `goal_allocations` | goal_id, account_id, member_id, amount (± apartar/liberar, ≠ 0), date, note, trip_payment_id (liberación automática al pagar). Trigger: sin pasivos y Σ por meta+cuenta ≥ 0 |
| `goal_external_contributions` | goal_id, contributor_name, amount, date, status (`promised`/`received`) |
| `goal_contribution_plans` | goal_id, member_id, account_id, amount, frequency, start_date, active (alimenta StS y cobertura) |
| `trip_items` | goal_id, destination, category, supplier, currency, amount, fx_rate, status, payment_due_date, cancellation_policy, notes |
| `trip_payments` | trip_item_id, transaction_id (único; borrar el gasto borra el pago y su liberación), date, amount (moneda de la partida), amount_mxn. Se crean con `pay_trip_item` |
| `fx_rates` | household_id, currency, date (único), rate (MXN por unidad, 8 decimales), source. Capturados por el usuario |
| `budgets` | member_id, category_id, month, amount |
| `import_batches` | account_id, member_id, file_name, mapping jsonb, row_count, conversions jsonb (para deshacer). Solo lectura directa; se crean con `import_transactions` y se borran con `undo_import_batch`. Sin tabla de staging: la revisión vive en el navegador |
| `pay_plans` | member_id (único), pay_day_1 < pay_day_2 (31 = último día), discretionary_limit, discretionary_category_ids uuid[]. La pareja lo ve; solo su dueño lo edita |
| `expected_incomes` | member_id, account_id, category_id, goal_id (destino; al confirmar se aparta y se guarda allocation_id), description, amount (>0), expected_date, cancelled, transaction_id (único; se liga con `confirm_expected_income`, `undo_expected_income` lo borra). Visible si se ve la cuenta; cada quien escribe los suyos |
| ~~`net_worth_snapshots`~~ | No hace falta: el patrimonio a cualquier fecha se deriva de saldos iniciales + movimientos (`netWorthHistory`) |

### RLS
- Función `is_household_member(household_id)` (SECURITY DEFINER, `auth.uid()`).
- Política general: `using (is_household_member(household_id))`.
- Cuentas privadas y sus movimientos: además `visibility = 'shared' or owner_member_id = current_member_id()`.
- `goal_allocations` de metas compartidas visibles para ambos aunque la cuenta de origen sea privada
  (política por `can_view_goal`; la UI solo muestra el nombre de la cuenta).
- Sin acceso anónimo. `service_role` solo en jobs del servidor (fase 5).

## 4. Seguridad

- Nunca: número completo de tarjeta, CVV, NIP, contraseñas o tokens bancarios. Validación Zod rechaza > 4 dígitos en `last4`.
- Proxy de Next.js redirige a `/login` sin sesión; RLS es la defensa real.
- Secretos (`SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `BANXICO_TOKEN`) solo en variables de entorno del servidor.
- Archivos importados: se leen en el navegador; al servidor solo llegan filas normalizadas (no se guarda el archivo).
- Encabezados (`next.config.ts`): CSP sin terceros (`connect-src 'self'`; el navegador nunca llama a Supabase),
  `frame-ancestors 'none'`, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- PWA: el service worker solo guarda `offline.html`; ningún dato financiero se almacena en el dispositivo.
- Confirmación de correo en `/auth/confirmar` (`token_hash` u OTP PKCE), con `next` validado contra redirecciones abiertas.
- Exportación completa en JSON/CSV desde Ajustes. Backups diarios de Supabase (plan Pro: PITR opcional).

## 5. Entornos

- **Local**: Supabase CLI (Docker) + `next dev`. Migraciones con `supabase db reset`.
- **Producción**: proyecto Supabase (región `us-east-1` o la más cercana a México disponible) + Vercel. Pasos en `docs/DEPLOY.md`.

## 6. Costos operativos estimados

| Servicio | MVP | Notas |
|---|---|---|
| Vercel Hobby | $0 | Uso personal no comercial; Pro $20/mes si se requiere |
| Supabase Free | $0 | 500 MB BD; el proyecto se pausa tras 7 días sin uso → Pro $25/mes recomendado al usarlo a diario |
| Banxico SIE | $0 | Requiere token gratuito |
| Claude API (fase 5) | ~$1–5/mes | Resumen diario + consultas |
| Dominio (opcional) | ~$15/año | |
