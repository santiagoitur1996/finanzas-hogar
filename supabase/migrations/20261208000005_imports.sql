-- H5 · Importación de estados de cuenta (CSV/XLSX) con deduplicación y traspasos detectados.
-- El archivo se lee en el navegador; aquí solo llegan las filas que el usuario confirmó.

create table public.import_batches (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  member_id     uuid not null references public.household_members(id) on delete cascade,
  file_name     text not null check (char_length(file_name) between 1 and 120),
  -- Mapeo de columnas usado (se propone en la siguiente importación de la misma cuenta).
  mapping       jsonb not null default '{}'::jsonb,
  row_count     integer not null default 0 check (row_count >= 0),
  -- Movimientos existentes convertidos en pata de traspaso: [{id, type, category_id}] para poder deshacer.
  conversions   jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now()
);
create index import_batches_account_idx on public.import_batches(account_id, created_at desc);

alter table public.transactions
  add column import_batch_id uuid references public.import_batches(id) on delete set null,
  add column dedup_hash text check (dedup_hash ~ '^[0-9a-f]{64}$');
create index transactions_dedup_idx on public.transactions(account_id, dedup_hash) where dedup_hash is not null;
create index transactions_import_idx on public.transactions(import_batch_id) where import_batch_id is not null;

alter table public.import_batches enable row level security;
-- Solo lectura directa; se crean y deshacen únicamente con las funciones de abajo.
create policy import_batches_select on public.import_batches for select to authenticated
  using (public.can_view_account(account_id));

revoke all on public.import_batches from anon;
grant select on public.import_batches to authenticated;

-- ---------------------------------------------------------------------------
-- Importación atómica. p_rows: [{date, amount, description, kind: income|expense|transfer,
--   category_id?, counterpart_account_id?, counterpart_txn_id?, dedup_hash}]
-- SECURITY DEFINER porque crea traspasos (las patas no se insertan directo, igual que create_transfer);
-- por eso valida explícitamente cada cuenta, categoría y contrapartida.
-- ---------------------------------------------------------------------------
create or replace function public.import_transactions(p_account uuid, p_file_name text, p_mapping jsonb, p_rows jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member uuid := public.current_member_id();
  v_household uuid := public.current_household_id();
  v_batch uuid;
  v_row jsonb;
  v_amount numeric(14,2);
  v_date date;
  v_kind text;
  v_desc text;
  v_category uuid;
  v_other uuid;
  v_counter uuid;
  v_counter_row public.transactions%rowtype;
  v_transfer uuid;
  v_conversions jsonb := '[]'::jsonb;
  v_count integer := 0;
begin
  if v_member is null then
    raise exception 'No autenticado' using errcode = '28000';
  end if;
  if not public.can_view_account(p_account) then
    raise exception 'Cuenta no encontrada' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'No hay movimientos para importar' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Máximo 5,000 movimientos por importación' using errcode = 'P0001';
  end if;

  insert into public.import_batches (household_id, account_id, member_id, file_name, mapping)
  values (v_household, p_account, v_member, left(coalesce(nullif(trim(p_file_name), ''), 'archivo'), 120), coalesce(p_mapping, '{}'::jsonb))
  returning id into v_batch;

  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_amount := (v_row->>'amount')::numeric(14,2);
    v_date := (v_row->>'date')::date;
    v_kind := v_row->>'kind';
    v_desc := nullif(left(trim(coalesce(v_row->>'description', '')), 200), '');
    v_category := nullif(v_row->>'category_id', '')::uuid;
    if v_amount is null or v_amount = 0 or v_date is null then
      raise exception 'Fila inválida: fecha o monto' using errcode = 'P0001';
    end if;

    if v_kind in ('income', 'expense') then
      insert into public.transactions (household_id, account_id, member_id, date, amount, type, category_id, merchant, description, import_batch_id, dedup_hash)
      values (v_household, p_account, v_member, v_date, v_amount, v_kind, v_category, left(v_desc, 80), v_desc, v_batch, v_row->>'dedup_hash');
    elsif v_kind = 'transfer' then
      v_other := nullif(v_row->>'counterpart_account_id', '')::uuid;
      v_counter := nullif(v_row->>'counterpart_txn_id', '')::uuid;
      if v_other is null or v_other = p_account or not public.can_view_account(v_other) then
        raise exception 'Elige la otra cuenta del traspaso (%).', coalesce(v_desc, v_date::text) using errcode = 'P0001';
      end if;
      v_transfer := gen_random_uuid();
      insert into public.transactions (household_id, account_id, member_id, date, amount, type, description, transfer_id, import_batch_id, dedup_hash)
      values (v_household, p_account, v_member, v_date, v_amount, case when v_amount < 0 then 'transfer_out' else 'transfer_in' end,
              v_desc, v_transfer, v_batch, v_row->>'dedup_hash');
      if v_counter is not null then
        select * into v_counter_row from public.transactions
        where id = v_counter and account_id = v_other and amount = -v_amount and transfer_id is null and type in ('income', 'expense')
        for update;
        if not found then
          raise exception 'El movimiento de contrapartida de "%" ya no está disponible; vuelve a revisar el archivo.', coalesce(v_desc, v_date::text) using errcode = 'P0001';
        end if;
        v_conversions := v_conversions || jsonb_build_object('id', v_counter_row.id, 'type', v_counter_row.type, 'category_id', v_counter_row.category_id);
        -- Los triggers de MSI y luna de miel impiden convertir esas compras/pagos.
        update public.transactions
        set type = case when v_amount < 0 then 'transfer_in' else 'transfer_out' end, transfer_id = v_transfer, category_id = null
        where id = v_counter;
      else
        insert into public.transactions (household_id, account_id, member_id, date, amount, type, description, transfer_id)
        values (v_household, v_other, v_member, v_date, -v_amount, case when v_amount < 0 then 'transfer_in' else 'transfer_out' end, v_desc, v_transfer);
      end if;
    else
      raise exception 'Tipo de movimiento inválido' using errcode = 'P0001';
    end if;
    v_count := v_count + 1;
  end loop;

  update public.import_batches set row_count = v_count, conversions = v_conversions where id = v_batch;
  return v_batch;
end;
$$;
revoke execute on function public.import_transactions(uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.import_transactions(uuid, text, jsonb, jsonb) to authenticated;

-- Deshacer una importación (solo quien la hizo): regresa a su estado original los movimientos que se
-- convirtieron en traspaso y borra lo importado (incluidas las patas creadas en otras cuentas).
create or replace function public.undo_import_batch(p_batch uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.import_batches%rowtype;
  v_conv jsonb;
begin
  select * into v_batch from public.import_batches where id = p_batch;
  if not found or v_batch.member_id is distinct from public.current_member_id() then
    raise exception 'Importación no encontrada' using errcode = '42501';
  end if;
  for v_conv in select * from jsonb_array_elements(v_batch.conversions) loop
    update public.transactions
    set type = v_conv->>'type', transfer_id = null,
        -- La categoría original pudo borrarse después: solo se restaura si aún existe.
        category_id = (select c.id from public.categories c where c.id = nullif(v_conv->>'category_id', '')::uuid)
    where id = (v_conv->>'id')::uuid and transfer_id is not null;
  end loop;
  -- El trigger de pares borra la otra pata de los traspasos creados.
  delete from public.transactions where import_batch_id = p_batch;
  delete from public.import_batches where id = p_batch;
end;
$$;
revoke execute on function public.undo_import_batch(uuid) from public, anon;
grant execute on function public.undo_import_batch(uuid) to authenticated;
