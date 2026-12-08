-- H1 · Hogares, miembros e invitaciones con RLS.
-- Un usuario pertenece a un solo hogar (MVP). Las inserciones se hacen solo mediante funciones
-- SECURITY DEFINER para garantizar invariantes (dueño creado junto con el hogar, invitaciones válidas).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table public.households (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 80),
  base_currency char(3) not null default 'MXN',
  settings      jsonb not null default jsonb_build_object(
                  'buffer_cents', 300000,          -- colchón Safe to Spend: $3,000
                  'sts_horizon_days', 45,
                  'fx_contingency_bp', 800         -- 8 %
                ),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.household_members (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  user_id       uuid not null unique references auth.users(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 60),
  role          text not null default 'member' check (role in ('owner', 'member')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index household_members_household_idx on public.household_members(household_id);

create table public.household_invites (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households(id) on delete cascade,
  email         text not null check (email = lower(email) and position('@' in email) > 1),
  token_hash    text not null unique,
  invited_by    uuid not null references public.household_members(id) on delete cascade,
  expires_at    timestamptz not null default now() + interval '7 days',
  accepted_at   timestamptz,
  accepted_by   uuid references public.household_members(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index household_invites_household_idx on public.household_invites(household_id);

create trigger households_updated_at before update on public.households
  for each row execute function public.set_updated_at();
create trigger household_members_updated_at before update on public.household_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Funciones de autorización (usadas por las políticas RLS de todas las tablas)
-- ---------------------------------------------------------------------------
create or replace function public.current_member_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.household_members m where m.user_id = (select auth.uid());
$$;

create or replace function public.current_household_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.household_id from public.household_members m where m.user_id = (select auth.uid());
$$;

create or replace function public.is_household_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_household_owner(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

create policy households_select on public.households
  for select to authenticated using (public.is_household_member(id));
create policy households_update on public.households
  for update to authenticated using (public.is_household_owner(id)) with check (public.is_household_owner(id));

create policy members_select on public.household_members
  for select to authenticated using (public.is_household_member(household_id));
create policy members_update_self on public.household_members
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy invites_select on public.household_invites
  for select to authenticated using (public.is_household_owner(household_id));
create policy invites_delete on public.household_invites
  for delete to authenticated using (public.is_household_owner(household_id) and accepted_at is null);

-- El rol del miembro no puede autoasignarse: solo display_name es editable por el propio usuario.
revoke update on public.household_members from authenticated;
grant update (display_name) on public.household_members to authenticated;
revoke update on public.households from authenticated;
grant update (name, settings) on public.households to authenticated;

revoke all on public.households, public.household_members, public.household_invites from anon;

-- ---------------------------------------------------------------------------
-- Operaciones
-- ---------------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_household uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '28000';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'Ya perteneces a un hogar' using errcode = 'P0001';
  end if;

  insert into public.households (name) values (trim(p_name)) returning id into v_household;
  insert into public.household_members (household_id, user_id, display_name, role)
    values (v_household, v_uid, trim(p_display_name), 'owner');
  return v_household;
end;
$$;

-- Devuelve el token en claro UNA sola vez; en BD solo se guarda su hash SHA-256.
create or replace function public.create_household_invite(p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.household_members;
  v_token text;
  v_email text := lower(trim(p_email));
begin
  select * into v_member from public.household_members where user_id = auth.uid();
  if v_member.id is null or v_member.role <> 'owner' then
    raise exception 'Solo el dueño del hogar puede invitar' using errcode = '42501';
  end if;
  if (select count(*) from public.household_members where household_id = v_member.household_id) >= 2 then
    raise exception 'El hogar ya tiene dos miembros' using errcode = 'P0001';
  end if;

  -- Invalida invitaciones pendientes previas para el mismo correo.
  delete from public.household_invites
    where household_id = v_member.household_id and email = v_email and accepted_at is null;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.household_invites (household_id, email, token_hash, invited_by)
    values (v_member.household_id, v_email, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_member.id);
  return v_token;
end;
$$;

create or replace function public.accept_household_invite(p_token text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_invite public.household_invites;
  v_member uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado' using errcode = '28000';
  end if;
  select * into v_invite from public.household_invites
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    for update;
  if v_invite.id is null or v_invite.accepted_at is not null or v_invite.expires_at < now() then
    raise exception 'Invitación inválida o vencida' using errcode = 'P0001';
  end if;
  if v_invite.email <> v_email then
    raise exception 'La invitación es para otro correo' using errcode = '42501';
  end if;
  if exists (select 1 from public.household_members where user_id = v_uid) then
    raise exception 'Ya perteneces a un hogar' using errcode = 'P0001';
  end if;
  if (select count(*) from public.household_members where household_id = v_invite.household_id) >= 2 then
    raise exception 'El hogar ya tiene dos miembros' using errcode = 'P0001';
  end if;

  insert into public.household_members (household_id, user_id, display_name, role)
    values (v_invite.household_id, v_uid, trim(p_display_name), 'member')
    returning id into v_member;
  update public.household_invites set accepted_at = now(), accepted_by = v_member where id = v_invite.id;
  return v_invite.household_id;
end;
$$;

revoke execute on function public.create_household(text, text) from public, anon;
revoke execute on function public.create_household_invite(text) from public, anon;
revoke execute on function public.accept_household_invite(text, text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.create_household_invite(text) to authenticated;
grant execute on function public.accept_household_invite(text, text) to authenticated;
