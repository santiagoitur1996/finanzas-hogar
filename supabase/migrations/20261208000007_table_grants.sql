-- Permisos explícitos de tablas para la Data API.
-- Los proyectos de Supabase en la nube pueden crearse sin exponer automáticamente las tablas nuevas
-- (sin GRANT por omisión a anon/authenticated/service_role). Las migraciones anteriores dependían de esos
-- permisos por omisión, que sí existen en el stack local. Aquí se declaran de forma explícita e idempotente.
-- RLS sigue siendo la defensa real: estos permisos solo permiten que las políticas se evalúen.
-- anon no recibe nada (las migraciones anteriores ya le revocaron todo).

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.accounts, public.categories, public.transactions, public.recurring_rules,
  public.credit_card_details, public.card_statements, public.installment_plans,
  public.goals, public.goal_allocations, public.goal_contribution_plans, public.goal_external_contributions,
  public.trip_items, public.trip_payments, public.fx_rates,
  public.household_invites
to authenticated;

-- Hogar y miembros: altas y bajas por funciones/políticas; edición solo de columnas permitidas.
grant select, insert, delete on public.households, public.household_members to authenticated;
revoke update on public.households, public.household_members from authenticated;
grant update (name, settings) on public.households to authenticated;
grant update (display_name) on public.household_members to authenticated;

-- Lotes de importación: solo lectura directa; se crean y deshacen con import_transactions / undo_import_batch.
revoke insert, update, delete on public.import_batches from authenticated;
grant select on public.import_batches to authenticated;

-- service_role (administración y pruebas; nunca se usa en la app).
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Tablas futuras: mismo comportamiento que el stack local para authenticated y service_role
-- (cada migración sigue revocando lo que no corresponda y activando RLS).
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
