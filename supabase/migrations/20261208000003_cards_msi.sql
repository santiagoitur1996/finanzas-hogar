-- H3 · Tarjetas de crédito, estados de cuenta y meses sin intereses.
-- Nunca se guarda el número completo de la tarjeta, CVV ni NIP: solo los últimos 4 dígitos (opcional).

-- ---------------------------------------------------------------------------
-- Datos de la tarjeta (1:1 con una cuenta tipo credit_card)
-- ---------------------------------------------------------------------------
create table public.credit_card_details (
  account_id          uuid primary key references public.accounts(id) on delete cascade,
  household_id        uuid not null references public.households(id) on delete cascade,
  last4               char(4) check (last4 ~ '^[0-9]{4}$'),
  credit_limit        numeric(14,2) not null check (credit_limit >= 0),
  statement_day       smallint not null check (statement_day between 1 and 31),
  payment_due_days    smallint not null default 20 check (payment_due_days between 1 and 60),
  annual_fee          numeric(14,2) check (annual_fee >= 0),
  annual_fee_month    smallint check (annual_fee_month between 1 and 12),
  interest_rate_bp    integer check (interest_rate_bp between 0 and 50000), -- tasa anual, 6500 = 65 %
  benefits            text check (char_length(benefits) <= 500),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create trigger credit_card_details_updated_at before update on public.credit_card_details
  for each row execute function public.set_updated_at();

create or replace function public.credit_card_details_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.accounts
    where id = new.account_id and household_id = new.household_id and type = 'credit_card'
  ) then
    raise exception 'La cuenta no es una tarjeta de crédito del hogar' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger credit_card_details_validate before insert or update on public.credit_card_details
  for each row execute function public.credit_card_details_validate();

alter table public.credit_card_details enable row level security;
create policy card_details_select on public.credit_card_details for select to authenticated
  using (public.can_view_account(account_id));
-- Como la cuenta: solo su dueño configura la tarjeta.
create policy card_details_write on public.credit_card_details for all to authenticated
  using (exists (select 1 from public.accounts a where a.id = account_id and a.owner_member_id = public.current_member_id()))
  with check (household_id = public.current_household_id()
              and exists (select 1 from public.accounts a where a.id = account_id and a.owner_member_id = public.current_member_id()));

-- ---------------------------------------------------------------------------
-- Estados de cuenta capturados (prevalecen sobre la estimación)
-- ---------------------------------------------------------------------------
create table public.card_statements (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households(id) on delete cascade,
  account_id          uuid not null references public.accounts(id) on delete cascade,
  closing_date        date not null,
  due_date            date not null,
  statement_balance   numeric(14,2) not null,
  no_interest_payment numeric(14,2) not null check (no_interest_payment >= 0),
  minimum_payment     numeric(14,2) check (minimum_payment >= 0),
  created_at          timestamptz not null default now(),
  unique (account_id, closing_date),
  check (due_date > closing_date),
  check (minimum_payment is null or minimum_payment <= no_interest_payment)
);

alter table public.card_statements enable row level security;
create policy statements_select on public.card_statements for select to authenticated
  using (public.can_view_account(account_id));
create policy statements_write on public.card_statements for all to authenticated
  using (public.can_view_account(account_id))
  with check (household_id = public.current_household_id() and public.can_view_account(account_id));

-- ---------------------------------------------------------------------------
-- Planes de meses sin intereses
-- ---------------------------------------------------------------------------
create table public.installment_plans (
  id                        uuid primary key default gen_random_uuid(),
  household_id              uuid not null references public.households(id) on delete cascade,
  card_account_id           uuid not null references public.accounts(id) on delete cascade,
  -- Compra registrada como gasto (null si el MSI es anterior al saldo inicial de la tarjeta).
  purchase_transaction_id   uuid unique references public.transactions(id) on delete cascade,
  merchant                  text check (char_length(merchant) <= 80),
  concept                   text not null check (char_length(concept) between 1 and 80),
  original_amount           numeric(14,2) not null check (original_amount > 0),
  purchase_date             date not null,
  months                    smallint not null check (months between 1 and 48),
  first_closing_date        date,
  closed_at                 date,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create index installment_plans_card_idx on public.installment_plans(card_account_id);

create trigger installment_plans_updated_at before update on public.installment_plans
  for each row execute function public.set_updated_at();

create or replace function public.installment_plans_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.accounts
    where id = new.card_account_id and household_id = new.household_id and type = 'credit_card'
  ) then
    raise exception 'Los meses sin intereses deben estar en una tarjeta de crédito del hogar' using errcode = 'P0001';
  end if;
  if new.purchase_transaction_id is not null and not exists (
    select 1 from public.transactions
    where id = new.purchase_transaction_id and account_id = new.card_account_id
      and type = 'expense' and amount = -new.original_amount
  ) then
    raise exception 'La compra a MSI no coincide con el gasto registrado' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger installment_plans_validate before insert or update on public.installment_plans
  for each row execute function public.installment_plans_validate();

alter table public.installment_plans enable row level security;
create policy plans_select on public.installment_plans for select to authenticated
  using (public.can_view_account(card_account_id));
create policy plans_write on public.installment_plans for all to authenticated
  using (public.can_view_account(card_account_id))
  with check (household_id = public.current_household_id() and public.can_view_account(card_account_id));

-- Evita desalinear gasto y plan: el monto o la tarjeta de una compra a MSI no se editan (se borra y se registra de nuevo).
create or replace function public.transactions_protect_msi()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.amount <> old.amount or new.account_id <> old.account_id or new.type <> old.type)
     and exists (select 1 from public.installment_plans where purchase_transaction_id = old.id) then
    raise exception 'Es una compra a meses sin intereses: para cambiar monto o tarjeta, elimínala y regístrala de nuevo' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger transactions_protect_msi before update on public.transactions
  for each row execute function public.transactions_protect_msi();

-- Compra a MSI atómica: gasto por el total en la tarjeta + plan. SECURITY INVOKER: aplica RLS del usuario.
create or replace function public.create_msi_purchase(
  p_card uuid, p_amount numeric, p_date date, p_months smallint, p_concept text,
  p_category uuid default null, p_merchant text default null, p_description text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_txn uuid;
  v_plan uuid;
begin
  if p_months < 2 then
    raise exception 'Elige al menos 2 meses' using errcode = 'P0001';
  end if;
  insert into public.transactions (household_id, account_id, member_id, date, amount, type, category_id, merchant, description)
  values (public.current_household_id(), p_card, public.current_member_id(), p_date, -p_amount, 'expense', p_category, p_merchant, p_description)
  returning id into v_txn;

  insert into public.installment_plans (household_id, card_account_id, purchase_transaction_id, merchant, concept, original_amount, purchase_date, months)
  values (public.current_household_id(), p_card, v_txn, p_merchant, p_concept, p_amount, p_date, p_months)
  returning id into v_plan;
  return v_plan;
end;
$$;
revoke execute on function public.create_msi_purchase(uuid, numeric, date, smallint, text, uuid, text, text) from public, anon;
grant execute on function public.create_msi_purchase(uuid, numeric, date, smallint, text, uuid, text, text) to authenticated;

revoke all on public.credit_card_details, public.card_statements, public.installment_plans from anon;
