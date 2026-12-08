-- H7 · Plan de quincena e ingresos esperados (comisiones).
-- Ver docs/BUSINESS_RULES.md §11 y §12.

-- ---------------------------------------------------------------------------
-- Plan de quincena: uno por miembro (cada quien su nómina y su tope de salidas).
-- El ahorro fijo por quincena son los planes de aportación (goal_contribution_plans) del miembro.
-- ---------------------------------------------------------------------------
create table public.pay_plans (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households(id) on delete cascade,
  member_id           uuid not null unique references public.household_members(id) on delete cascade,
  pay_day_1           smallint not null default 15 check (pay_day_1 between 1 and 31),
  pay_day_2           smallint not null default 31 check (pay_day_2 between 1 and 31), -- 31 = último día del mes
  discretionary_limit numeric(14,2) not null default 0 check (discretionary_limit >= 0),
  -- Categorías que cuentan como "salidas" (una principal incluye sus subcategorías).
  discretionary_category_ids uuid[] not null default '{}',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (pay_day_1 < pay_day_2)
);
create trigger pay_plans_updated_at before update on public.pay_plans
  for each row execute function public.set_updated_at();

alter table public.pay_plans enable row level security;
-- La pareja puede ver el plan del otro (mismo hogar); cada quien edita solo el suyo.
create policy pay_plans_select on public.pay_plans for select to authenticated
  using (public.is_household_member(household_id));
create policy pay_plans_write on public.pay_plans for all to authenticated
  using (member_id = public.current_member_id())
  with check (household_id = public.current_household_id() and member_id = public.current_member_id());

-- ---------------------------------------------------------------------------
-- Ingresos esperados (comisiones, bonos): se capturan antes de llegar y se confirman al entrar.
-- Estado derivado: cancelado si cancelled; recibido si transaction_id no es nulo; si no, esperado.
-- Si se borra el ingreso real, transaction_id queda nulo y vuelve a "esperado".
-- ---------------------------------------------------------------------------
create table public.expected_incomes (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households(id) on delete cascade,
  member_id      uuid not null references public.household_members(id) on delete cascade,
  account_id     uuid not null references public.accounts(id) on delete cascade,
  category_id    uuid references public.categories(id) on delete set null,
  description    text not null check (char_length(description) between 1 and 80),
  amount         numeric(14,2) not null check (amount > 0),
  expected_date  date not null,
  cancelled      boolean not null default false,
  transaction_id uuid unique references public.transactions(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index expected_incomes_household_date_idx on public.expected_incomes(household_id, expected_date);
create trigger expected_incomes_updated_at before update on public.expected_incomes
  for each row execute function public.set_updated_at();

alter table public.expected_incomes enable row level security;
create policy expected_incomes_select on public.expected_incomes for select to authenticated
  using (public.can_view_account(account_id));
-- La pareja ve los esperados de cuentas que puede ver; cada quien captura y administra solo los suyos.
create policy expected_incomes_write on public.expected_incomes for all to authenticated
  using (member_id = public.current_member_id())
  with check (household_id = public.current_household_id() and member_id = public.current_member_id()
              and public.can_view_account(account_id));

-- Confirmar: crea el ingreso real (con el monto y la fecha reales) y lo liga. Atómico. SECURITY INVOKER: aplica RLS.
create or replace function public.confirm_expected_income(p_id uuid, p_amount numeric, p_date date, p_account uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.expected_incomes;
  v_txn uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto recibido debe ser mayor a cero.' using errcode = 'P0001';
  end if;
  select * into v from public.expected_incomes where id = p_id for update;
  if not found then
    raise exception 'No encontramos ese ingreso esperado.' using errcode = 'P0001';
  end if;
  if v.transaction_id is not null then
    raise exception 'Este ingreso ya está marcado como recibido.' using errcode = 'P0001';
  end if;
  if v.cancelled then
    raise exception 'Este ingreso está cancelado; reactívalo primero.' using errcode = 'P0001';
  end if;

  insert into public.transactions (household_id, account_id, member_id, date, amount, type, category_id, description)
  values (v.household_id, coalesce(p_account, v.account_id), public.current_member_id(), p_date, p_amount, 'income',
          v.category_id, v.description)
  returning id into v_txn;

  update public.expected_incomes set transaction_id = v_txn, account_id = coalesce(p_account, v.account_id) where id = p_id;
  return v_txn;
end;
$$;

-- Deshacer la confirmación: borra el ingreso real; el registro vuelve a "esperado".
create or replace function public.undo_expected_income(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_txn uuid;
begin
  select transaction_id into v_txn from public.expected_incomes where id = p_id for update;
  if v_txn is null then
    raise exception 'Este ingreso no está marcado como recibido.' using errcode = 'P0001';
  end if;
  delete from public.transactions where id = v_txn; -- on delete set null limpia transaction_id
end;
$$;

-- Permisos explícitos (los proyectos en la nube no los conceden por omisión; ver 20261208000007).
revoke all on public.pay_plans, public.expected_incomes from anon;
grant select, insert, update, delete on public.pay_plans, public.expected_incomes to authenticated;
grant all on public.pay_plans, public.expected_incomes to service_role;
revoke execute on function public.confirm_expected_income(uuid, numeric, date, uuid), public.undo_expected_income(uuid) from public, anon;
grant execute on function public.confirm_expected_income(uuid, numeric, date, uuid), public.undo_expected_income(uuid) to authenticated, service_role;
