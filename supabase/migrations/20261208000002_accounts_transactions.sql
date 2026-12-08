-- H2 · Cuentas, categorías, movimientos, transferencias y recurrentes.
--
-- Convención de signo (docs/BUSINESS_RULES.md §2): `amount` es el efecto del movimiento sobre la cuenta,
-- visto como flujo de dinero ENTRANTE. Gasto = negativo, ingreso = positivo, en cualquier tipo de cuenta.
--   · Cuenta de activo:  saldo = saldo_inicial + Σ amount
--   · Cuenta de pasivo:  deuda = deuda_inicial − Σ amount   (una compra con tarjeta, −500, sube la deuda 500)
-- Una transferencia son dos filas ligadas por transfer_id (−X en origen, +X en destino) y nunca es gasto ni ingreso.

-- ---------------------------------------------------------------------------
-- Cuentas
-- ---------------------------------------------------------------------------
create table public.accounts (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  owner_member_id  uuid not null references public.household_members(id) on delete cascade,
  visibility       text not null default 'private' check (visibility in ('shared', 'private')),
  name             text not null check (char_length(name) between 1 and 60),
  institution      text check (char_length(institution) <= 60),
  type             text not null check (type in (
                     'checking', 'savings', 'cash', 'investment', 'asset',
                     'credit_card', 'loan', 'other_liability')),
  currency         char(3) not null default 'MXN' check (currency = 'MXN'), -- multimoneda llega con tipos de cambio (H4)
  is_liquid        boolean not null,
  opening_balance  numeric(14,2) not null default 0, -- para pasivos: deuda inicial (positiva)
  opening_date     date not null,
  annual_yield_bp  integer check (annual_yield_bp between 0 and 10000), -- 1050 = 10.50 %
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index accounts_household_idx on public.accounts(household_id);

create trigger accounts_updated_at before update on public.accounts
  for each row execute function public.set_updated_at();

-- El dueño y el hogar de la cuenta deben coincidir.
create or replace function public.accounts_check_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.household_members
    where id = new.owner_member_id and household_id = new.household_id
  ) then
    raise exception 'El dueño de la cuenta no pertenece al hogar' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger accounts_check_owner before insert or update of owner_member_id, household_id on public.accounts
  for each row execute function public.accounts_check_owner();

-- ¿Puede el usuario actual ver la cuenta? (miembro del hogar y cuenta compartida o propia)
create or replace function public.can_view_account(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.accounts a
    join public.household_members m on m.household_id = a.household_id and m.user_id = (select auth.uid())
    where a.id = p_account_id and (a.visibility = 'shared' or a.owner_member_id = m.id)
  );
$$;

alter table public.accounts enable row level security;

create policy accounts_select on public.accounts for select to authenticated
  using (public.is_household_member(household_id)
         and (visibility = 'shared' or owner_member_id = public.current_member_id()));
-- Solo el dueño crea, edita y borra sus cuentas (incluidas las compartidas).
create policy accounts_insert on public.accounts for insert to authenticated
  with check (household_id = public.current_household_id() and owner_member_id = public.current_member_id());
create policy accounts_update on public.accounts for update to authenticated
  using (owner_member_id = public.current_member_id())
  with check (household_id = public.current_household_id() and owner_member_id = public.current_member_id());
create policy accounts_delete on public.accounts for delete to authenticated
  using (owner_member_id = public.current_member_id());

-- ---------------------------------------------------------------------------
-- Categorías
-- ---------------------------------------------------------------------------
create table public.categories (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  parent_id     uuid references public.categories(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  kind          text not null check (kind in ('income', 'expense')),
  nature        text check (nature in ('essential', 'discretionary', 'extraordinary')),
  icon          text,
  sort_order    integer not null default 0,
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  check (kind = 'income' or nature is not null)
);
create index categories_household_idx on public.categories(household_id);
create unique index categories_unique_name on public.categories(household_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

alter table public.categories enable row level security;
create policy categories_all on public.categories for all to authenticated
  using (public.is_household_member(household_id))
  with check (household_id = public.current_household_id());

-- Catálogo por defecto (solo nombres, ningún dato personal).
create or replace function public.seed_default_categories(p_household_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_parent uuid;
  v_order int := 0;
begin
  for r in
    select * from (values
      ('expense', 'Vivienda',        'essential',     'home',          array['Renta o hipoteca', 'Mantenimiento', 'Predial']),
      ('expense', 'Servicios',       'essential',     'plug',          array['Luz', 'Agua', 'Gas', 'Internet', 'Celular']),
      ('expense', 'Supermercado',    'essential',     'shopping-cart', array[]::text[]),
      ('expense', 'Restaurantes',    'discretionary', 'utensils',      array['Restaurantes', 'Café', 'Delivery']),
      ('expense', 'Transporte',      'essential',     'car',           array['Gasolina', 'Uber y taxis', 'Casetas y estacionamiento', 'Mantenimiento auto']),
      ('expense', 'Salud',           'essential',     'heart-pulse',   array['Consultas', 'Medicinas', 'Seguro médico']),
      ('expense', 'Suscripciones',   'discretionary', 'repeat',        array['Streaming', 'Apps y software', 'Gimnasio']),
      ('expense', 'Entretenimiento', 'discretionary', 'ticket',        array[]::text[]),
      ('expense', 'Compras',         'discretionary', 'shopping-bag',  array['Ropa', 'Hogar', 'Tecnología']),
      ('expense', 'Cuidado personal','discretionary', 'sparkles',      array[]::text[]),
      ('expense', 'Educación',       'essential',     'graduation-cap',array[]::text[]),
      ('expense', 'Regalos',         'discretionary', 'gift',          array[]::text[]),
      ('expense', 'Viajes',          'discretionary', 'plane',         array[]::text[]),
      ('expense', 'Boda',            'extraordinary', 'gem',           array['Proveedores', 'Vestimenta', 'Anillos']),
      ('expense', 'Luna de miel',    'extraordinary', 'palmtree',      array['Vuelos', 'Hoteles', 'Safaris y actividades', 'Seguros y visas']),
      ('expense', 'Costos financieros','essential',   'percent',       array['Intereses', 'Comisiones', 'Anualidades']),
      ('expense', 'Impuestos',       'essential',     'landmark',      array[]::text[]),
      ('expense', 'Otros gastos',    'discretionary', 'circle',        array[]::text[]),
      ('income',  'Nómina',          null,            'briefcase',     array[]::text[]),
      ('income',  'Bonos y aguinaldo', null,          'award',         array[]::text[]),
      ('income',  'Ingresos extra',  null,            'coins',         array[]::text[]),
      ('income',  'Rendimientos',    null,            'trending-up',   array[]::text[]),
      ('income',  'Reembolsos',      null,            'undo-2',        array[]::text[]),
      ('income',  'Otros ingresos',  null,            'circle',        array[]::text[])
    ) as t(kind, name, nature, icon, children)
  loop
    v_order := v_order + 1;
    insert into public.categories (household_id, name, kind, nature, icon, sort_order)
      values (p_household_id, r.name, r.kind, r.nature, r.icon, v_order)
      returning id into v_parent;
    insert into public.categories (household_id, parent_id, name, kind, nature, icon, sort_order)
      select p_household_id, v_parent, c, r.kind, r.nature, r.icon, ord
      from unnest(r.children) with ordinality as u(c, ord);
  end loop;
end;
$$;
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;

create or replace function public.households_seed_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_default_categories(new.id);
  return new;
end;
$$;
create trigger households_seed_categories after insert on public.households
  for each row execute function public.households_seed_categories();

-- Hogares creados antes de esta migración.
select public.seed_default_categories(h.id)
from public.households h
where not exists (select 1 from public.categories c where c.household_id = h.id);

-- ---------------------------------------------------------------------------
-- Movimientos
-- ---------------------------------------------------------------------------
create table public.transactions (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  member_id        uuid not null references public.household_members(id) on delete cascade,
  date             date not null,
  amount           numeric(14,2) not null check (amount <> 0),
  type             text not null check (type in ('income', 'expense', 'transfer_out', 'transfer_in', 'adjustment')),
  category_id      uuid references public.categories(id) on delete set null,
  merchant         text check (char_length(merchant) <= 80),
  description      text check (char_length(description) <= 200),
  transfer_id      uuid,
  recurring_rule_id uuid,
  status           text not null default 'posted' check (status in ('posted', 'pending')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((type in ('transfer_out', 'transfer_in')) = (transfer_id is not null)),
  check (type <> 'transfer_out' or amount < 0),
  check (type <> 'transfer_in' or amount > 0),
  check (type not in ('transfer_out', 'transfer_in', 'adjustment') or category_id is null)
);
create index transactions_account_date_idx on public.transactions(account_id, date desc);
create index transactions_household_date_idx on public.transactions(household_id, date desc);
create index transactions_transfer_idx on public.transactions(transfer_id) where transfer_id is not null;

create trigger transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();

-- Coherencia: la cuenta y la categoría pertenecen al hogar; la categoría corresponde al tipo.
create or replace function public.transactions_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  if not exists (select 1 from public.accounts where id = new.account_id and household_id = new.household_id) then
    raise exception 'La cuenta no pertenece al hogar' using errcode = 'P0001';
  end if;
  if new.category_id is not null then
    select kind into v_kind from public.categories where id = new.category_id and household_id = new.household_id;
    if v_kind is null then
      raise exception 'La categoría no pertenece al hogar' using errcode = 'P0001';
    end if;
    if v_kind <> new.type then
      raise exception 'La categoría no corresponde al tipo de movimiento' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
create trigger transactions_validate before insert or update on public.transactions
  for each row execute function public.transactions_validate();

-- Borrar una pata de una transferencia borra la otra.
create or replace function public.transactions_delete_transfer_pair()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.transfer_id is not null then
    delete from public.transactions where transfer_id = old.transfer_id and id <> old.id;
  end if;
  return old;
end;
$$;
create trigger transactions_delete_transfer_pair after delete on public.transactions
  for each row execute function public.transactions_delete_transfer_pair();

alter table public.transactions enable row level security;

-- Ver: movimientos de cuentas visibles. Escribir: en cuentas propias o compartidas del hogar.
create policy transactions_select on public.transactions for select to authenticated
  using (public.can_view_account(account_id));
create policy transactions_insert on public.transactions for insert to authenticated
  with check (household_id = public.current_household_id()
              and member_id = public.current_member_id()
              and public.can_view_account(account_id)
              and type not in ('transfer_out', 'transfer_in'));  -- transferencias solo vía create_transfer
create policy transactions_update on public.transactions for update to authenticated
  using (public.can_view_account(account_id) and transfer_id is null)
  with check (household_id = public.current_household_id()
              and public.can_view_account(account_id)
              and type not in ('transfer_out', 'transfer_in'));
create policy transactions_delete on public.transactions for delete to authenticated
  using (public.can_view_account(account_id));

-- Transferencia atómica entre dos cuentas visibles del hogar.
create or replace function public.create_transfer(
  p_from uuid, p_to uuid, p_amount numeric, p_date date, p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := public.current_member_id();
  v_household uuid := public.current_household_id();
  v_transfer uuid := gen_random_uuid();
begin
  if v_member is null then
    raise exception 'No autenticado' using errcode = '28000';
  end if;
  if p_from = p_to then
    raise exception 'Elige dos cuentas distintas' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto debe ser mayor a cero' using errcode = 'P0001';
  end if;
  if not public.can_view_account(p_from) or not public.can_view_account(p_to) then
    raise exception 'Cuenta no encontrada' using errcode = '42501';
  end if;

  insert into public.transactions (household_id, account_id, member_id, date, amount, type, description, transfer_id)
  values
    (v_household, p_from, v_member, p_date, -p_amount, 'transfer_out', p_description, v_transfer),
    (v_household, p_to,   v_member, p_date,  p_amount, 'transfer_in',  p_description, v_transfer);
  return v_transfer;
end;
$$;
revoke execute on function public.create_transfer(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.create_transfer(uuid, uuid, numeric, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reglas recurrentes (ingresos y gastos fijos)
-- ---------------------------------------------------------------------------
create table public.recurring_rules (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  member_id     uuid not null references public.household_members(id) on delete cascade,
  type          text not null check (type in ('income', 'expense')),
  amount        numeric(14,2) not null check (amount > 0), -- magnitud; el signo lo da `type`
  category_id   uuid references public.categories(id) on delete set null,
  description   text not null check (char_length(description) between 1 and 80),
  frequency     text not null check (frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly', 'yearly')),
  start_date    date not null,
  end_date      date,
  day_of_month  smallint check (day_of_month between 1 and 31),       -- monthly / yearly
  second_day    smallint check (second_day between 1 and 31),         -- semimonthly (ej. 15 y 31 = último)
  certainty     text not null default 'confirmed' check (certainty in ('confirmed', 'expected')),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (frequency <> 'semimonthly' or (day_of_month is not null and second_day is not null and day_of_month < second_day))
);
create index recurring_rules_household_idx on public.recurring_rules(household_id);

alter table public.transactions
  add constraint transactions_recurring_rule_fk foreign key (recurring_rule_id)
  references public.recurring_rules(id) on delete set null;

create trigger recurring_rules_updated_at before update on public.recurring_rules
  for each row execute function public.set_updated_at();

alter table public.recurring_rules enable row level security;
create policy recurring_select on public.recurring_rules for select to authenticated
  using (public.can_view_account(account_id));
create policy recurring_write on public.recurring_rules for all to authenticated
  using (public.can_view_account(account_id))
  with check (household_id = public.current_household_id() and public.can_view_account(account_id));

revoke all on public.accounts, public.categories, public.transactions, public.recurring_rules from anon;
