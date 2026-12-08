-- H4 · Metas, apartados, aportaciones, luna de miel (partidas multimoneda) y tipos de cambio de referencia.
-- Modelo sin doble conteo: progreso = apartado + pagado con cargo a la meta + aportaciones de terceros recibidas.
-- Pagar una partida desde el apartado libera ese monto (apartado ↓, pagado ↑): el progreso no cambia.

-- ---------------------------------------------------------------------------
-- Metas
-- ---------------------------------------------------------------------------
create table public.goals (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  created_by       uuid not null references public.household_members(id) on delete cascade,
  -- Compartida: la ven y aportan ambos. Personal: solo quien la creó.
  is_shared        boolean not null default true,
  name             text not null check (char_length(name) between 1 and 60),
  type             text not null check (type in ('honeymoon', 'wedding', 'emergency', 'travel', 'purchase', 'investment', 'other')),
  target_amount    numeric(14,2) not null check (target_amount > 0),
  start_date       date not null,
  deadline         date not null,
  priority         smallint not null default 3 check (priority between 1 and 5), -- 1 = la más importante
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (deadline > start_date)
);
create index goals_household_idx on public.goals(household_id);
create trigger goals_updated_at before update on public.goals
  for each row execute function public.set_updated_at();

create or replace function public.can_view_goal(p_goal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.goals g
    join public.household_members m on m.household_id = g.household_id and m.user_id = (select auth.uid())
    where g.id = p_goal_id and (g.is_shared or g.created_by = m.id)
  );
$$;

alter table public.goals enable row level security;
create policy goals_select on public.goals for select to authenticated
  using (public.is_household_member(household_id) and (is_shared or created_by = public.current_member_id()));
create policy goals_insert on public.goals for insert to authenticated
  with check (household_id = public.current_household_id() and created_by = public.current_member_id());
create policy goals_update on public.goals for update to authenticated
  using (public.can_view_goal(id))
  with check (household_id = public.current_household_id() and (is_shared or created_by = public.current_member_id()));
create policy goals_delete on public.goals for delete to authenticated
  using (public.can_view_goal(id));

-- ---------------------------------------------------------------------------
-- Partidas del viaje y sus pagos (antes que los apartados: un apartado puede ser la liberación de un pago)
-- ---------------------------------------------------------------------------
create table public.trip_items (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null references public.households(id) on delete cascade,
  goal_id              uuid not null references public.goals(id) on delete cascade,
  destination          text not null check (char_length(destination) between 1 and 60),
  category             text not null check (category in ('flight', 'hotel', 'safari', 'activity', 'transport', 'food', 'insurance', 'visa', 'other')),
  supplier             text check (char_length(supplier) <= 80),
  currency             char(3) not null check (currency in ('MXN', 'USD', 'EUR', 'ZAR', 'NAD', 'SAR', 'TRY', 'MUR')),
  amount               numeric(14,2) not null check (amount > 0),          -- en la moneda de la partida
  fx_rate              numeric(18,8) not null check (fx_rate > 0),         -- MXN por unidad, el usado al cotizar
  status               text not null default 'estimated' check (status in ('estimated', 'quoted', 'booked', 'paid')),
  payment_due_date     date,
  cancellation_policy  text check (char_length(cancellation_policy) <= 300),
  notes                text check (char_length(notes) <= 300),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (currency <> 'MXN' or fx_rate = 1)
);
create index trip_items_goal_idx on public.trip_items(goal_id);
create trigger trip_items_updated_at before update on public.trip_items
  for each row execute function public.set_updated_at();

alter table public.trip_items enable row level security;
create policy trip_items_select on public.trip_items for select to authenticated using (public.can_view_goal(goal_id));
create policy trip_items_write on public.trip_items for all to authenticated
  using (public.can_view_goal(goal_id))
  with check (household_id = public.current_household_id() and public.can_view_goal(goal_id));

create table public.trip_payments (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  trip_item_id     uuid not null references public.trip_items(id) on delete cascade,
  -- Gasto real en la cuenta con que se pagó. Borrar el gasto borra el pago (y su liberación del apartado).
  transaction_id   uuid not null unique references public.transactions(id) on delete cascade,
  date             date not null,
  amount           numeric(14,2) not null check (amount > 0),   -- en la moneda de la partida
  amount_mxn       numeric(14,2) not null check (amount_mxn > 0),
  created_at       timestamptz not null default now()
);
create index trip_payments_item_idx on public.trip_payments(trip_item_id);

alter table public.trip_payments enable row level security;
-- La pareja ve el monto pagado de una meta compartida aunque la cuenta sea privada (sin detalles de la cuenta).
create policy trip_payments_select on public.trip_payments for select to authenticated
  using (exists (select 1 from public.trip_items i where i.id = trip_item_id and public.can_view_goal(i.goal_id)));
create policy trip_payments_delete on public.trip_payments for delete to authenticated
  using (exists (select 1 from public.transactions t where t.id = transaction_id));  -- solo quien ve el gasto

-- ---------------------------------------------------------------------------
-- Apartados (asignación de saldo de una cuenta a una meta; no mueven dinero)
-- ---------------------------------------------------------------------------
create table public.goal_allocations (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  goal_id          uuid not null references public.goals(id) on delete cascade,
  member_id        uuid not null references public.household_members(id) on delete cascade,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  amount           numeric(14,2) not null check (amount <> 0),  -- + apartar, − liberar
  date             date not null,
  note             text check (char_length(note) <= 120),
  -- Liberación automática al pagar una partida desde el apartado.
  trip_payment_id  uuid unique references public.trip_payments(id) on delete cascade,
  created_at       timestamptz not null default now()
);
create index goal_allocations_goal_idx on public.goal_allocations(goal_id);
create index goal_allocations_account_idx on public.goal_allocations(account_id);

create or replace function public.goal_allocations_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_goal uuid := coalesce(new.goal_id, old.goal_id);
  v_account uuid := coalesce(new.account_id, old.account_id);
  v_total numeric;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.accounts a where a.id = new.account_id and a.household_id = new.household_id
                   and a.type not in ('credit_card', 'loan', 'other_liability')) then
      raise exception 'Solo puedes apartar dinero de cuentas de ahorro, débito, efectivo o inversión' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.goals g where g.id = new.goal_id and g.household_id = new.household_id) then
      raise exception 'La meta no pertenece al hogar' using errcode = 'P0001';
    end if;
  end if;
  select coalesce(sum(amount), 0) into v_total from public.goal_allocations where goal_id = v_goal and account_id = v_account;
  if v_total < 0 then
    raise exception 'No puedes liberar más de lo apartado para esta meta en esa cuenta' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create constraint trigger goal_allocations_validate after insert or delete on public.goal_allocations
  deferrable initially immediate
  for each row execute function public.goal_allocations_validate();

alter table public.goal_allocations enable row level security;
-- Visibles para quien ve la meta (monto y fecha; los datos de la cuenta siguen protegidos por RLS de accounts).
create policy allocations_select on public.goal_allocations for select to authenticated using (public.can_view_goal(goal_id));
create policy allocations_insert on public.goal_allocations for insert to authenticated
  with check (household_id = public.current_household_id() and member_id = public.current_member_id()
              and public.can_view_goal(goal_id) and public.can_view_account(account_id) and trip_payment_id is null);
create policy allocations_delete on public.goal_allocations for delete to authenticated
  using (member_id = public.current_member_id() and trip_payment_id is null);
-- Sin update: un apartado se corrige borrándolo o con un movimiento contrario.

-- ---------------------------------------------------------------------------
-- Plan de aportación periódica (alimenta Safe to Spend y la proyección)
-- ---------------------------------------------------------------------------
create table public.goal_contribution_plans (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households(id) on delete cascade,
  goal_id          uuid not null references public.goals(id) on delete cascade,
  member_id        uuid not null references public.household_members(id) on delete cascade,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  amount           numeric(14,2) not null check (amount > 0),
  frequency        text not null check (frequency in ('weekly', 'biweekly', 'semimonthly', 'monthly', 'yearly')),
  start_date       date not null,
  day_of_month     smallint check (day_of_month between 1 and 31),
  second_day       smallint check (second_day between 1 and 31),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create trigger goal_contribution_plans_updated_at before update on public.goal_contribution_plans
  for each row execute function public.set_updated_at();

alter table public.goal_contribution_plans enable row level security;
create policy contribution_plans_select on public.goal_contribution_plans for select to authenticated using (public.can_view_goal(goal_id));
create policy contribution_plans_write on public.goal_contribution_plans for all to authenticated
  using (member_id = public.current_member_id())
  with check (household_id = public.current_household_id() and member_id = public.current_member_id()
              and public.can_view_goal(goal_id) and public.can_view_account(account_id));

-- ---------------------------------------------------------------------------
-- Aportaciones de terceros (familia, regalos de boda)
-- ---------------------------------------------------------------------------
create table public.goal_external_contributions (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references public.households(id) on delete cascade,
  goal_id           uuid not null references public.goals(id) on delete cascade,
  contributor_name  text not null check (char_length(contributor_name) between 1 and 60),
  amount            numeric(14,2) not null check (amount > 0),
  date              date not null,
  -- promised: aún no llega (no cuenta como progreso). received: pagado directo a un proveedor o entregado en efectivo
  -- que no pasó por tus cuentas. Si el dinero entró a tu cuenta, regístralo como ingreso y apártalo.
  status            text not null default 'promised' check (status in ('promised', 'received')),
  note              text check (char_length(note) <= 120),
  created_at        timestamptz not null default now()
);
alter table public.goal_external_contributions enable row level security;
create policy external_select on public.goal_external_contributions for select to authenticated using (public.can_view_goal(goal_id));
create policy external_write on public.goal_external_contributions for all to authenticated
  using (public.can_view_goal(goal_id))
  with check (household_id = public.current_household_id() and public.can_view_goal(goal_id));

-- ---------------------------------------------------------------------------
-- Tipos de cambio de referencia (capturados por el usuario; sin servicios externos)
-- ---------------------------------------------------------------------------
create table public.fx_rates (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  currency      char(3) not null check (currency in ('USD', 'EUR', 'ZAR', 'NAD', 'SAR', 'TRY', 'MUR')),
  rate          numeric(18,8) not null check (rate > 0),  -- MXN por unidad
  date          date not null,
  source        text check (char_length(source) <= 60),
  created_at    timestamptz not null default now(),
  unique (household_id, currency, date)
);
alter table public.fx_rates enable row level security;
create policy fx_select on public.fx_rates for select to authenticated using (public.is_household_member(household_id));
create policy fx_write on public.fx_rates for all to authenticated
  using (public.is_household_member(household_id))
  with check (household_id = public.current_household_id());

-- ---------------------------------------------------------------------------
-- Pago de una partida: gasto real + pago + (opcional) liberación del apartado. Atómico. SECURITY INVOKER.
-- ---------------------------------------------------------------------------
create or replace function public.pay_trip_item(
  p_item uuid, p_account uuid, p_amount numeric, p_amount_mxn numeric, p_date date,
  p_from_goal boolean, p_category uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item public.trip_items;
  v_txn uuid;
  v_payment uuid;
  v_paid numeric;
begin
  select * into v_item from public.trip_items where id = p_item;
  if v_item.id is null then
    raise exception 'Partida no encontrada' using errcode = 'P0001';
  end if;
  if p_amount <= 0 or p_amount_mxn <= 0 then
    raise exception 'El monto debe ser mayor a cero' using errcode = 'P0001';
  end if;
  if v_item.currency = 'MXN' and p_amount <> p_amount_mxn then
    raise exception 'En una partida en pesos el monto en MXN debe ser igual' using errcode = 'P0001';
  end if;

  insert into public.transactions (household_id, account_id, member_id, date, amount, type, category_id, merchant, description)
  values (v_item.household_id, p_account, public.current_member_id(), p_date, -p_amount_mxn, 'expense', p_category,
          v_item.supplier, left('Luna de miel · ' || v_item.destination, 200))
  returning id into v_txn;

  insert into public.trip_payments (household_id, trip_item_id, transaction_id, date, amount, amount_mxn)
  values (v_item.household_id, p_item, v_txn, p_date, p_amount, p_amount_mxn)
  returning id into v_payment;

  if p_from_goal then
    -- La política de inserción prohíbe trip_payment_id: la liberación la hace una función que la deriva del pago.
    perform public.release_allocation_for_payment(v_payment);
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.trip_payments where trip_item_id = p_item;
  if v_paid >= v_item.amount then
    update public.trip_items set status = 'paid' where id = p_item;
  end if;
  return v_payment;
end;
$$;

create or replace function public.release_allocation_for_payment(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  -- Todo se deriva del pago (meta, cuenta, monto, fecha) y el pago debe ser del usuario: no se puede liberar otra cosa.
  select p.amount_mxn, p.date, t.account_id, i.goal_id, i.household_id into v
  from public.trip_payments p
  join public.transactions t on t.id = p.transaction_id
  join public.trip_items i on i.id = p.trip_item_id
  where p.id = p_payment and t.member_id = public.current_member_id();
  if v.goal_id is null or not public.can_view_goal(v.goal_id) then
    raise exception 'No autorizado' using errcode = 'P0001';
  end if;
  insert into public.goal_allocations (household_id, goal_id, member_id, account_id, amount, date, note, trip_payment_id)
  values (v.household_id, v.goal_id, public.current_member_id(), v.account_id, -v.amount_mxn, v.date,
          'Pago de partida con cargo al apartado', p_payment);
end;
$$;
revoke execute on function public.release_allocation_for_payment(uuid) from public, anon;
grant execute on function public.release_allocation_for_payment(uuid) to authenticated;

-- Ligar un pago exige que el gasto sea del usuario, en pesos por el mismo monto (pay_trip_item lo crea así).
create policy trip_payments_insert on public.trip_payments for insert to authenticated
  with check (household_id = public.current_household_id()
              and exists (select 1 from public.trip_items i where i.id = trip_item_id and public.can_view_goal(i.goal_id))
              and exists (select 1 from public.transactions t where t.id = transaction_id and t.member_id = public.current_member_id()
                          and t.type = 'expense' and t.amount = -amount_mxn));

revoke execute on function public.pay_trip_item(uuid, uuid, numeric, numeric, date, boolean, uuid) from public, anon;
grant execute on function public.pay_trip_item(uuid, uuid, numeric, numeric, date, boolean, uuid) to authenticated;

-- El monto/cuenta del gasto de un pago a proveedor no se edita (se borra y se registra de nuevo).
create or replace function public.transactions_protect_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.amount <> old.amount or new.account_id <> old.account_id or new.type <> old.type)
     and exists (select 1 from public.trip_payments where transaction_id = old.id) then
    raise exception 'Es un pago de una partida de la luna de miel: para cambiar monto o cuenta, elimínalo y regístralo de nuevo' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger transactions_protect_trip before update on public.transactions
  for each row execute function public.transactions_protect_trip();

revoke all on public.goals, public.goal_allocations, public.goal_contribution_plans, public.goal_external_contributions,
  public.trip_items, public.trip_payments, public.fx_rates from anon;
