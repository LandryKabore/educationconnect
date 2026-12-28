-- The super admin « Paramètres » page edits platform_settings, but only super admins can read that
-- table, so nothing else could use it.  This shares the three public fields (no invitation URL)
-- with everyone, including the sign-in page before anyone is signed in.

create or replace function public.ef_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'app_name', s.app_name,
    'support_email', s.support_email,
    'default_year_label', s.default_year_label
  )
  from public.platform_settings s
  where s.id = 1
$$;

revoke all on function public.ef_public_settings() from public;
grant execute on function public.ef_public_settings() to anon, authenticated;
