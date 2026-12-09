-- Verificación posterior a `supabase db push` (SOLO LECTURA: no modifica nada).
-- Uso: pégalo en Supabase → SQL Editor, o `psql "$DB_URL" -f supabase/verify.sql`.
-- Cada fila debe decir ok = true. Al final, una fila "TOTAL".

with
expected_tables(name) as (values
  ('households'),('household_members'),('household_invites'),('categories'),('accounts'),('transactions'),
  ('recurring_rules'),('credit_card_details'),('card_statements'),('installment_plans'),('fx_rates'),('goals'),
  ('goal_allocations'),('goal_contribution_plans'),('goal_external_contributions'),('trip_items'),('trip_payments'),
  ('import_batches'),('pay_plans'),('expected_incomes')
),
expected_functions(name) as (values
  ('accept_household_invite'),('accounts_check_owner'),('can_view_account'),('can_view_goal'),('create_household'),
  ('create_household_invite'),('create_msi_purchase'),('create_transfer'),('credit_card_details_validate'),
  ('current_household_id'),('current_member_id'),('goal_allocations_validate'),('households_seed_categories'),
  ('import_transactions'),('installment_plans_validate'),('is_household_member'),('is_household_owner'),
  ('pay_trip_item'),('release_allocation_for_payment'),('seed_default_categories'),('set_updated_at'),
  ('transactions_delete_transfer_pair'),('transactions_protect_msi'),('transactions_protect_trip'),
  ('transactions_validate'),('undo_import_batch'),('confirm_expected_income'),('undo_expected_income')
),
public_tables as (
  select c.relname as name, c.relrowsecurity as rls
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
),
checks(check_name, ok, detail) as (
  -- 1. Tablas esperadas
  select 'tabla: ' || e.name, t.name is not null, coalesce('existe', 'FALTA')
  from expected_tables e left join public_tables t using (name)
  union all
  -- 2. RLS activo en TODAS las tablas públicas
  select 'RLS: ' || t.name, t.rls, case when t.rls then 'activo' else 'DESACTIVADO' end
  from public_tables t
  union all
  -- 3. Cada tabla pública tiene al menos una política
  select 'políticas: ' || t.name, count(p.policyname) > 0, count(p.policyname) || ' política(s)'
  from public_tables t left join pg_policies p on p.schemaname = 'public' and p.tablename = t.name
  group by t.name
  union all
  -- 3b. La Data API puede leer cada tabla con sesión (sin GRANT, RLS ni siquiera se evalúa: 403)
  select 'permiso authenticated: ' || t.name, has_table_privilege('authenticated', 'public.' || quote_ident(t.name), 'select'),
         case when has_table_privilege('authenticated', 'public.' || quote_ident(t.name), 'select') then 'select' else 'SIN SELECT' end
  from public_tables t
  union all
  -- 3c. Sin sesión no se lee ninguna tabla
  select 'sin acceso anon: ' || t.name, not has_table_privilege('anon', 'public.' || quote_ident(t.name), 'select'),
         case when has_table_privilege('anon', 'public.' || quote_ident(t.name), 'select') then 'ANON PUEDE LEER' else 'cerrado' end
  from public_tables t
  union all
  -- 3d. Ninguna función ejecutable sin sesión
  select 'función sin anon: ' || p.proname, not has_function_privilege('anon', p.oid, 'execute'),
         case when has_function_privilege('anon', p.oid, 'execute') then 'ANON PUEDE EJECUTAR' else 'cerrado' end
  from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all
  -- 3e. Los auxiliares de RLS y las RPC sí se ejecutan con sesión (sin EXECUTE, cada política falla)
  select 'función con sesión: ' || e.name, coalesce(bool_and(has_function_privilege('authenticated', p.oid, 'execute')), false),
         case when coalesce(bool_and(has_function_privilege('authenticated', p.oid, 'execute')), false) then 'ejecutable' else 'SIN EXECUTE' end
  from (values ('current_household_id'),('current_member_id'),('is_household_member'),('is_household_owner'),
               ('can_view_account'),('can_view_goal'),('create_household'),('create_household_invite'),
               ('accept_household_invite'),('create_transfer'),('create_msi_purchase'),('pay_trip_item'),
               ('release_allocation_for_payment'),('import_transactions'),('undo_import_batch'),
               ('confirm_expected_income'),('undo_expected_income')) e(name)
  left join pg_proc p on p.proname = e.name and p.pronamespace = 'public'::regnamespace
  group by e.name
  union all
  -- 4. Funciones esperadas
  select 'función: ' || e.name, count(p.oid) > 0, coalesce(nullif(count(p.oid), 0)::text, 'FALTA')
  from expected_functions e
  left join pg_proc p on p.proname = e.name and p.pronamespace = 'public'::regnamespace
  group by e.name
  union all
  -- 5. Funciones SECURITY DEFINER con search_path fijo (evita secuestro de search_path)
  select 'search_path: ' || p.proname, p.proconfig is not null and exists (
           select 1 from unnest(p.proconfig) c where c like 'search_path=%'),
         coalesce(array_to_string(p.proconfig, ','), 'SIN search_path')
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
  union all
  -- 6. Catálogo de categorías: se siembra al crear cada hogar (disparador), no hay filas globales.
  select 'catálogo: disparador de categorías', exists (
           select 1 from pg_trigger where tgfoid = 'public.households_seed_categories'::regproc and not tgisinternal),
         'households → seed_default_categories'
  union all
  -- 7. Historial de migraciones aplicado
  select 'migraciones aplicadas', count(*) >= 10, string_agg(version, ', ' order by version)
  from supabase_migrations.schema_migrations
  union all
  -- 8. Sin datos personales sembrados: la base recién creada no debe tener hogares
  select 'sin datos sembrados', (select count(*) from public.households) = 0,
         (select count(*) from public.households) || ' hogar(es) (0 antes del primer registro)'
)
select check_name, ok, detail from checks
union all
select 'TOTAL', bool_and(ok), count(*) filter (where not ok) || ' fallas de ' || count(*) from checks
order by 1;
