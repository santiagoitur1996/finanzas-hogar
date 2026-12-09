-- Ingresos esperados con destino: una comisión puede ir a una meta (p. ej. la luna de miel).
-- Al confirmar ("Ya entró") se crea el ingreso real y se aparta su monto real para la meta en la cuenta de depósito.
-- Ver docs/BUSINESS_RULES.md §12.

alter table public.expected_incomes
  add column goal_id uuid references public.goals(id) on delete set null,
  -- Apartado creado al confirmar (se borra al deshacer).
  add column allocation_id uuid unique references public.goal_allocations(id) on delete set null;

create or replace function public.confirm_expected_income(p_id uuid, p_amount numeric, p_date date, p_account uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.expected_incomes;
  v_txn uuid;
  v_alloc uuid;
  v_account uuid;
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
  v_account := coalesce(p_account, v.account_id);

  insert into public.transactions (household_id, account_id, member_id, date, amount, type, category_id, description)
  values (v.household_id, v_account, public.current_member_id(), p_date, p_amount, 'income', v.category_id, v.description)
  returning id into v_txn;

  -- Con destino: apartar el monto real para la meta (si la meta sigue visible para quien confirma).
  if v.goal_id is not null and public.can_view_goal(v.goal_id) then
    insert into public.goal_allocations (household_id, goal_id, member_id, account_id, amount, date, note)
    values (v.household_id, v.goal_id, public.current_member_id(), v_account, p_amount, p_date, left(v.description, 120))
    returning id into v_alloc;
  end if;

  update public.expected_incomes set transaction_id = v_txn, allocation_id = v_alloc, account_id = v_account where id = p_id;
  return v_txn;
end;
$$;

-- Deshacer: borra el apartado (si lo hubo) y el ingreso real; el registro vuelve a "esperado".
create or replace function public.undo_expected_income(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_txn uuid;
  v_alloc uuid;
begin
  select transaction_id, allocation_id into v_txn, v_alloc from public.expected_incomes where id = p_id for update;
  if v_txn is null then
    raise exception 'Este ingreso no está marcado como recibido.' using errcode = 'P0001';
  end if;
  if v_alloc is not null then
    delete from public.goal_allocations where id = v_alloc;
  end if;
  delete from public.transactions where id = v_txn; -- on delete set null limpia transaction_id
end;
$$;

-- create or replace conserva los permisos; se reafirman por claridad (proyecto en la nube sin permisos por omisión).
revoke execute on function public.confirm_expected_income(uuid, numeric, date, uuid), public.undo_expected_income(uuid) from public, anon;
grant execute on function public.confirm_expected_income(uuid, numeric, date, uuid), public.undo_expected_income(uuid) to authenticated, service_role;
