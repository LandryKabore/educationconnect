-- Push notifications on Android (1 Dec 2026): the Android app registers its Firebase (FCM) token
-- like the iPhone registers its APNs token. NOT APPLIED to production yet.
--
--   * ef_push_tokens.platform accepts 'android' (FCM tokens are longer than APNs tokens);
--   * ef_register_push_token takes p_platform (default 'ios': the iPhone app keeps working unchanged);
--   * a release with notify reaches the phones of its own platform (android → Android phones).
-- The edge function « envoyer-notifications » sends Android tokens through FCM HTTP v1
-- (secret FCM_SERVICE_ACCOUNT = the Firebase service account JSON).

alter table public.ef_push_tokens drop constraint if exists ef_push_tokens_platform_check;
alter table public.ef_push_tokens
  add constraint ef_push_tokens_platform_check check (platform in ('ios', 'android'));

drop function if exists public.ef_register_push_token(text, text);
create or replace function public.ef_register_push_token(
  p_token text, p_environment text default 'production', p_platform text default 'ios')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(length(p_token), 0) not between 32 and 4096 then
    return;
  end if;
  -- a phone signed in to another account moves to this one
  insert into ef_push_tokens (token, user_id, platform, environment, updated_at)
  values (p_token, auth.uid(),
          case when p_platform = 'android' then 'android' else 'ios' end,
          case when p_environment = 'sandbox' then 'sandbox' else 'production' end, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform,
        environment = excluded.environment, updated_at = now();
end $$;

revoke all on function public.ef_register_push_token(text, text, text) from public, anon;
grant execute on function public.ef_register_push_token(text, text, text) to authenticated;

-- « Nouveautés »: a release reaches the phones of its platform (web: everybody with the app)
create or replace function public.ef_push_on_release()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.notify or new.platform not in ('ios', 'android', 'web') then return new; end if;
  insert into ef_push_queue (user_id, kind, title, body, screen, ref, send_after)
  select distinct t.user_id, 'nouveautes',
         'Nouveautés · EduFaso ' || new.version,
         left(coalesce(nullif(btrim(new.title), ''), 'Une nouvelle version est disponible'), 200),
         'dashboard', 'release:' || new.id, now()
    from ef_push_tokens t
   where (new.platform = 'web' or t.platform = new.platform)
     and coalesce((select enabled from ef_push_prefs p where p.user_id = t.user_id and p.kind = 'nouveautes'), true);
  return new;
end $$;
