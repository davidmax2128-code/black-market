-- The initial Super Admin bootstrap must only be run manually by a trusted
-- database administrator from the Supabase SQL Editor.
REVOKE EXECUTE ON FUNCTION public.bootstrap_initial_super_admin(UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
