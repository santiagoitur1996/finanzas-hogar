-- Permisos explícitos de ejecución para usuarios con sesión.
-- En la nube, authenticated ejecutaba los auxiliares de RLS solo vía PUBLIC; al revocar PUBLIC en
-- 20261208000006 las políticas fallaban con "permission denied for function is_household_member".
-- En local no se notaba porque los privilegios por omisión ya concedían EXECUTE a authenticated.

-- Auxiliares que evalúan las políticas RLS con el rol del usuario.
grant execute on function
  public.current_household_id(),
  public.current_member_id(),
  public.is_household_member(uuid),
  public.is_household_owner(uuid),
  public.can_view_account(uuid),
  public.can_view_goal(uuid)
to authenticated;

-- RPC que usa la app (ya tenían GRANT explícito; se repite para que esta migración sea la referencia completa).
grant execute on function
  public.create_household(text, text),
  public.create_household_invite(text),
  public.accept_household_invite(text, text),
  public.create_transfer(uuid, uuid, numeric, date, text),
  public.create_msi_purchase(uuid, numeric, date, smallint, text, uuid, text, text),
  public.pay_trip_item(uuid, uuid, numeric, numeric, date, boolean, uuid),
  public.release_allocation_for_payment(uuid),
  public.import_transactions(uuid, text, jsonb, jsonb),
  public.undo_import_batch(uuid)
to authenticated;

grant execute on all functions in schema public to service_role;
