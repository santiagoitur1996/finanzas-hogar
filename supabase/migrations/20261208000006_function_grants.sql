-- Endurecimiento de permisos de funciones (advertencias del Security Advisor de Supabase).
-- No modifica datos ni la lógica de ninguna función.

-- 1. Nadie sin sesión (anon) ejecuta funciones del esquema público.
--    Las RPC ya estaban cerradas; faltaban los auxiliares de RLS y las funciones de disparador.
revoke execute on all functions in schema public from public, anon;

-- 2. Las funciones de disparador no son RPC: Postgres no revisa EXECUTE al disparar, solo al crear el disparador.
revoke execute on function
  public.accounts_check_owner(),
  public.credit_card_details_validate(),
  public.goal_allocations_validate(),
  public.households_seed_categories(),
  public.installment_plans_validate(),
  public.set_updated_at(),
  public.transactions_delete_transfer_pair(),
  public.transactions_protect_msi(),
  public.transactions_protect_trip(),
  public.transactions_validate()
from authenticated;

-- 3. search_path fijo también en la única función SECURITY INVOKER (now() vive en pg_catalog).
alter function public.set_updated_at() set search_path = '';

-- 4. Funciones futuras: sin EXECUTE para public/anon por omisión; cada migración concede lo necesario.
alter default privileges in schema public revoke execute on functions from public, anon;

-- Siguen disponibles para usuarios con sesión (por diseño):
--   auxiliares de RLS: current_household_id, current_member_id, is_household_member, is_household_owner,
--                      can_view_account, can_view_goal (las políticas se evalúan con el rol del usuario);
--   RPC con invariantes: create_household, create_household_invite, accept_household_invite, create_transfer,
--                        create_msi_purchase, pay_trip_item, release_allocation_for_payment,
--                        import_transactions, undo_import_batch (cada una valida pertenencia al hogar).
