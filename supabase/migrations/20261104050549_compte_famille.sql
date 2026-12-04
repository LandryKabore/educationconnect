-- Idea 33: family-first accounts for young pupils ("Compte famille").
-- Proposal prepared 3 Nov 2026. NOT applied to any live database.
--
-- School setting  ecoles.student_accounts_from : the first level at which a pupil gets their OWN login
--                 (cp1 ... terminale). Pupils in a lower level are "managed by the family": they exist for
--                 the school (class, grades, attendance) but have no usable login. The parent is the login.
--                 NULL (default) = today's behaviour: every pupil keeps a login. Nothing changes until a
--                 school admin picks a level.
-- Pupil flag      profils.family_managed : set ONLY by the edge functions (service role). The profile guard
--                 trigger forbids clients (even the pupil) from changing it.
-- Helpers         ef_class_grade_rank / ef_class_is_family_level : SQL is the single place that knows the
--                 level order (same order as src/lib/classCatalog.ts, plus the aliases 2nde / 1ère / Tle).
--                 The edge functions call ef_class_is_family_level when creating or importing pupils.
-- Reports         ef_family_overview : counters for Paramètres (managed pupils, pupils below the level who
--                 still have a login, managed pupils with NO parent linked).
-- Existing accounts are NEVER changed automatically when the setting is saved.

alter table public.ecoles
  add column if not exists student_accounts_from text;
alter table public.ecoles drop constraint if exists ecoles_student_accounts_from_check;
alter table public.ecoles
  add constraint ecoles_student_accounts_from_check
  check (student_accounts_from is null or student_accounts_from in
    ('cp1', 'cp2', 'ce1', 'ce2', 'cm1', 'cm2', '6eme', '5eme', '4eme', '3eme', 'seconde', 'premiere', 'terminale'));

alter table public.profils
  add column if not exists family_managed boolean not null default false;

-- Profile guard: the same body as before + family_managed can only be changed by the service role / super admin.
create or replace function public.ef_guard_profils_self_update()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  -- service role / SQL editor: auth.uid() is null -> unrestricted
  if auth.uid() is null or public.ef_is_super_admin() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.created_at is distinct from old.created_at
     or new.email is distinct from old.email
     or new.matricule is distinct from old.matricule
     or new.active is distinct from old.active
     or new.family_managed is distinct from old.family_managed then
    raise exception 'Modification non autorisée de ce champ du profil'
      using errcode = '42501';
  end if;

  -- The client only ever clears the flag (after a successful password
  -- change); setting it back to true is an admin action.
  if old.must_change_password is false and new.must_change_password is true then
    raise exception 'Modification non autorisée de ce champ du profil'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

-- Level order ---------------------------------------------------------------------------------
create or replace function public.ef_grade_key_rank(p_text text)
returns integer
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  with k as (select regexp_replace(public.ef_norm(coalesce(p_text, '')), '[^a-z0-9]', '', 'g') as v)
  select case
    when v like 'cp1%' then 0   when v like 'cp2%' then 1
    when v like 'ce1%' then 2   when v like 'ce2%' then 3
    when v like 'cm1%' then 4   when v like 'cm2%' then 5
    when v like '6eme%' then 6  when v like '5eme%' then 7
    when v like '4eme%' then 8  when v like '3eme%' then 9
    when v like 'seconde%' or v like '2nde%' then 10
    when v like 'premiere%' or v like '1ere%' then 11
    when v like 'terminale%' or v like 'tle%' then 12
    else null end
  from k
$$;

create or replace function public.ef_class_grade_rank(p_grade text, p_name text)
returns integer
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$ select coalesce(public.ef_grade_key_rank(p_grade), public.ef_grade_key_rank(p_name)) $$;

-- Setting key -> rank (cp1 = 0 ... terminale = 12)
create or replace function public.ef_setting_rank(p_key text)
returns integer
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select case p_key when 'cp1' then 0 when 'cp2' then 1 when 'ce1' then 2 when 'ce2' then 3 when 'cm1' then 4
    when 'cm2' then 5 when '6eme' then 6 when '5eme' then 7 when '4eme' then 8 when '3eme' then 9
    when 'seconde' then 10 when 'premiere' then 11 when 'terminale' then 12 else null end
$$;

-- SECURITY INVOKER on purpose: RLS decides what the caller may see. Service role sees everything.
create or replace function public.ef_class_is_family_level(p_class uuid)
returns boolean
language sql
stable
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(
    (select public.ef_class_grade_rank(c.grade_level, c.name) < public.ef_setting_rank(e.student_accounts_from)
       from public.classes c join public.ecoles e on e.id = c.school_id
      where c.id = p_class and e.student_accounts_from is not null),
    false)
$$;
revoke all on function public.ef_grade_key_rank(text), public.ef_class_grade_rank(text, text),
  public.ef_setting_rank(text), public.ef_class_is_family_level(uuid) from public, anon;
grant execute on function public.ef_grade_key_rank(text), public.ef_class_grade_rank(text, text),
  public.ef_setting_rank(text), public.ef_class_is_family_level(uuid) to authenticated, service_role;

-- Setting + audit -----------------------------------------------------------------------------
create or replace function public.ef_set_family_accounts_level(p_school uuid, p_level text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
begin
  if auth.uid() is null then raise exception 'Non authentifié' using errcode = '42501'; end if;
  if not (public.ef_is_super_admin() or p_school in (select public.ef_my_admin_school_ids())) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;
  if p_level is not null and public.ef_setting_rank(p_level) is null then
    raise exception 'Niveau invalide';
  end if;
  select student_accounts_from into v_old from public.ecoles where id = p_school for update;
  if not found then raise exception 'École introuvable'; end if;
  update public.ecoles set student_accounts_from = p_level where id = p_school;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'family_accounts_level', 'school', p_school::text,
          jsonb_build_object('school_id', p_school, 'from', v_old, 'to', p_level));
  return jsonb_build_object('ok', true, 'level', p_level);
end $$;
revoke all on function public.ef_set_family_accounts_level(uuid, text) from public, anon;
grant execute on function public.ef_set_family_accounts_level(uuid, text) to authenticated, service_role;

-- Overview ------------------------------------------------------------------------------------
create or replace function public.ef_family_overview(p_school uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_level text;
begin
  if not (public.ef_is_super_admin() or p_school in (select public.ef_my_admin_school_ids())) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;
  select student_accounts_from into v_level from public.ecoles where id = p_school;
  return (
    with s as (
      select p.id, p.first_name, p.last_name, p.family_managed, p.last_login_at,
             c.name as class_name,
             (v_level is not null and public.ef_class_grade_rank(c.grade_level, c.name) < public.ef_setting_rank(v_level)) as below,
             exists (select 1 from public.liens_parent_eleve l
                     join public.roles_utilisateurs rp on rp.user_id = l.parent_id and rp.role = 'parent' and rp.active
                     where l.student_id = p.id) as has_parent
      from public.roles_utilisateurs r
      join public.profils p on p.id = r.user_id
      join public.inscriptions i on i.student_id = p.id and i.status = 'active'
      join public.classes c on c.id = i.class_section_id and c.school_id = p_school
      where r.school_id = p_school and r.role = 'student' and r.active
    )
    select jsonb_build_object(
      'level', v_level,
      'managed', (select count(*) from s where family_managed),
      'belowLevelWithLogin', (select count(*) from s where below and not family_managed),
      'belowLevelNeverLoggedIn', (select count(*) from s where below and not family_managed and last_login_at is null),
      'managedWithoutParent', (select count(*) from s where family_managed and not has_parent),
      'withoutParentSample', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'name', btrim(x.first_name || ' ' || x.last_name), 'className', x.class_name)
                         order by public.ef_norm(x.first_name || ' ' || x.last_name), x.id)
        from (select * from s where family_managed and not has_parent
              order by public.ef_norm(first_name || ' ' || last_name), id limit 10) x), '[]'::jsonb)));
end $$;
revoke all on function public.ef_family_overview(uuid) from public, anon;
grant execute on function public.ef_family_overview(uuid) to authenticated, service_role;

-- Parent lookup for the import (edge function, service role only) ------------------------------
-- Siblings share one parent: the import looks the parent up by phone number (last 8 digits, so
-- "70 12 34 56", "+226 70123456" and "70123456" are the same person) among the parents of THIS school.
create or replace function public.ef_find_parent_by_phone(p_school uuid, p_phone text)
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id
  from public.roles_utilisateurs r
  join public.profils p on p.id = r.user_id
  where r.school_id = p_school and r.role = 'parent' and r.active
    and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 8
    and right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 8) = right(regexp_replace(p_phone, '\D', '', 'g'), 8)
  order by p.created_at, p.id
  limit 1
$$;
revoke all on function public.ef_find_parent_by_phone(uuid, text) from public, anon, authenticated;
grant execute on function public.ef_find_parent_by_phone(uuid, text) to service_role;
