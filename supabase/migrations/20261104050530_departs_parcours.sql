-- Idea 30: student departures, transfers and class history ("Départs et transferts").
-- Proposal prepared 3 Nov 2026. NOT applied to any live database.
--
--  * inscriptions  : new columns left_at / exit_reason / exit_note. status can now also be 'sorti'
--                    (it was always 'active'; no check on status values is added). A student who left keeps ALL data (grades, attendance...).
--  * parcours_eleve: one row per "stay in a class" (class, year, from/to). Filled ONLY by a trigger on
--                    inscriptions, so a class change keeps both lines instead of erasing the old one.
--                    RLS: read-only for the student, their parents, the school admin and the super admin.
--  * ef_student_exit / ef_student_reinstate : the only supported way to record a departure / a return.
--  * ef_students_page      : new filter '__former__' (anciens élèves); the normal list and the
--                            "sans classe" counters no longer include students who left.
--  * ef_departures_summary : small counter for the school home page.
-- Existing readers keep working: about 20 queries and RPCs already filter on status = 'active', so a
-- student who left disappears from class lists, grade grids and attendance rolls without touching them.

------------------------------------------------------------------------------------------------
-- 1. inscriptions: departure columns
------------------------------------------------------------------------------------------------
alter table public.inscriptions
  add column if not exists left_at     date,
  add column if not exists exit_reason text,
  add column if not exists exit_note   text;

-- status is free text today (live only has 'active'); we do NOT add a check on its values so that no existing
-- row can ever block an update. Only the new departure rules are checked:
alter table public.inscriptions drop constraint if exists inscriptions_exit_reason_check;
alter table public.inscriptions
  add constraint inscriptions_exit_reason_check
  check (exit_reason is null or exit_reason in ('transfert', 'abandon', 'demenagement', 'exclusion', 'deces', 'autre'));

alter table public.inscriptions drop constraint if exists inscriptions_exit_note_check;
alter table public.inscriptions
  add constraint inscriptions_exit_note_check check (exit_note is null or char_length(exit_note) <= 500);

alter table public.inscriptions drop constraint if exists inscriptions_exit_consistency_check;
alter table public.inscriptions
  add constraint inscriptions_exit_consistency_check
  check (status <> 'sorti' or (left_at is not null and exit_reason is not null)) not valid;

create index if not exists inscriptions_status_year_idx
  on public.inscriptions (academic_year_id, status, class_section_id);

------------------------------------------------------------------------------------------------
-- 2. parcours_eleve: history of classes
------------------------------------------------------------------------------------------------
create table if not exists public.parcours_eleve (
  id               uuid primary key default gen_random_uuid(),
  inscription_id   uuid references public.inscriptions(id) on delete set null,
  student_id       uuid not null references public.profils(id) on delete cascade,
  school_id        uuid not null references public.ecoles(id) on delete cascade,
  class_section_id uuid references public.classes(id) on delete set null,
  class_name       text,                 -- snapshots: the history survives if the class is renamed/deleted
  academic_year_id uuid references public.annees_scolaires(id) on delete set null,
  year_label       text,
  from_date        date not null,
  to_date          date,                 -- null = still in this class
  entry_kind       text not null check (entry_kind in ('inscription', 'changement_classe', 'reintegration')),
  end_kind         text check (end_kind is null or end_kind in ('changement_classe', 'sortie')),
  exit_reason      text,
  created_at       timestamptz not null default now(),
  check (to_date is null or to_date >= from_date)
);
create index if not exists parcours_eleve_student_idx on public.parcours_eleve (student_id, from_date desc);
create index if not exists parcours_eleve_school_idx  on public.parcours_eleve (school_id, from_date desc);
create index if not exists parcours_eleve_open_idx    on public.parcours_eleve (inscription_id) where to_date is null;

alter table public.parcours_eleve enable row level security;
revoke all on public.parcours_eleve from anon, authenticated;
grant select on public.parcours_eleve to authenticated;   -- nobody writes from the app: the trigger does

drop policy if exists ef_parcours_select on public.parcours_eleve;
create policy ef_parcours_select on public.parcours_eleve for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select public.ef_is_super_admin())
    or school_id in (select public.ef_my_admin_school_ids())
    or student_id in (select public.ef_my_child_ids())
  );

------------------------------------------------------------------------------------------------
-- 3. trigger: keep the history up to date
------------------------------------------------------------------------------------------------
create or replace function public.ef_inscriptions_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid; v_cname text; v_ylabel text;
begin
  select c.school_id, c.name into v_school, v_cname from public.classes c where c.id = new.class_section_id;
  select a.label into v_ylabel from public.annees_scolaires a where a.id = new.academic_year_id;
  if v_school is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'active' then
      insert into public.parcours_eleve(inscription_id, student_id, school_id, class_section_id, class_name,
                                        academic_year_id, year_label, from_date, entry_kind)
      values (new.id, new.student_id, v_school, new.class_section_id, v_cname,
              new.academic_year_id, v_ylabel, current_date, 'inscription');
    end if;
    return new;
  end if;

  -- UPDATE
  if old.status = 'active' and new.status = 'sorti' then
    update public.parcours_eleve
       set to_date = greatest(coalesce(new.left_at, current_date), from_date), end_kind = 'sortie',
           exit_reason = new.exit_reason
     where inscription_id = new.id and to_date is null;
  elsif old.status = 'sorti' and new.status = 'active' then
    insert into public.parcours_eleve(inscription_id, student_id, school_id, class_section_id, class_name,
                                      academic_year_id, year_label, from_date, entry_kind)
    values (new.id, new.student_id, v_school, new.class_section_id, v_cname,
            new.academic_year_id, v_ylabel, current_date, 'reintegration');
  elsif old.status = 'active' and new.status = 'active'
        and (old.class_section_id is distinct from new.class_section_id
             or old.academic_year_id is distinct from new.academic_year_id) then
    update public.parcours_eleve
       set to_date = greatest(current_date, from_date), end_kind = 'changement_classe'
     where inscription_id = new.id and to_date is null;
    insert into public.parcours_eleve(inscription_id, student_id, school_id, class_section_id, class_name,
                                      academic_year_id, year_label, from_date, entry_kind)
    values (new.id, new.student_id, v_school, new.class_section_id, v_cname,
            new.academic_year_id, v_ylabel, current_date, 'changement_classe');
  end if;
  return new;
end $$;
revoke all on function public.ef_inscriptions_history() from public, anon, authenticated;

drop trigger if exists trg_inscriptions_history on public.inscriptions;
create trigger trg_inscriptions_history
  after insert or update of class_section_id, academic_year_id, status on public.inscriptions
  for each row execute function public.ef_inscriptions_history();

-- Backfill: one open line per current enrolment (the earlier moves were never recorded).
insert into public.parcours_eleve(inscription_id, student_id, school_id, class_section_id, class_name,
                                  academic_year_id, year_label, from_date, entry_kind)
select i.id, i.student_id, c.school_id, c.id, c.name, i.academic_year_id, a.label, i.created_at::date, 'inscription'
from public.inscriptions i
join public.classes c on c.id = i.class_section_id
left join public.annees_scolaires a on a.id = i.academic_year_id
where i.status = 'active'
  and not exists (select 1 from public.parcours_eleve p where p.inscription_id = i.id);

------------------------------------------------------------------------------------------------
-- 4. exit / return
------------------------------------------------------------------------------------------------
create or replace function public.ef_student_exit(p_student uuid, p_reason text, p_left_at date default current_date, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n int; v_school uuid; v_class uuid;
begin
  if auth.uid() is null then raise exception 'Non authentifié' using errcode = '42501'; end if;
  if not (public.ef_is_super_admin() or public.ef_is_school_admin_of_user(p_student)) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('transfert', 'abandon', 'demenagement', 'exclusion', 'deces', 'autre') then
    raise exception 'Motif de sortie invalide';
  end if;
  if p_left_at is null or p_left_at > current_date or p_left_at < current_date - 400 then
    raise exception 'Date de sortie invalide (pas dans le futur, pas plus d''un an en arrière)';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'Note trop longue (500 caractères maximum)';
  end if;
  if public.ef_is_super_admin() is not true and not exists (
       select 1 from public.inscriptions i join public.classes c on c.id = i.class_section_id
       where i.student_id = p_student and i.status = 'active'
         and c.school_id in (select public.ef_my_admin_school_ids())) then
    raise exception 'Aucune inscription active dans votre école pour cet élève';
  end if;

  update public.inscriptions i
     set status = 'sorti', left_at = p_left_at, exit_reason = p_reason, exit_note = nullif(btrim(p_note), '')
   where i.student_id = p_student and i.status = 'active'
  returning i.class_section_id into v_class;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'Aucune inscription active pour cet élève';
  end if;
  select c.school_id into v_school from public.classes c where c.id = v_class;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'student_exit', 'user', p_student::text,
          jsonb_build_object('school_id', v_school, 'reason', p_reason, 'left_at', p_left_at));
  return jsonb_build_object('ok', true, 'left_at', p_left_at, 'reason', p_reason);
end $$;

create or replace function public.ef_student_reinstate(p_student uuid, p_class uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.inscriptions%rowtype; v_cls public.classes%rowtype; v_school uuid;
begin
  if auth.uid() is null then raise exception 'Non authentifié' using errcode = '42501'; end if;
  if not (public.ef_is_super_admin() or public.ef_is_school_admin_of_user(p_student)) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;
  if exists (select 1 from public.inscriptions where student_id = p_student and status = 'active') then
    raise exception 'Cet élève a déjà une inscription active';
  end if;
  select i.* into v_row from public.inscriptions i
   where i.student_id = p_student and i.status = 'sorti'
   order by i.left_at desc nulls last, i.created_at desc limit 1;
  if not found then
    raise exception 'Aucune sortie à annuler pour cet élève';
  end if;
  select c.school_id into v_school from public.classes c where c.id = v_row.class_section_id;
  if public.ef_is_super_admin() is not true and v_school is not null
     and v_school not in (select public.ef_my_admin_school_ids()) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;
  if p_class is not null then
    select * into v_cls from public.classes where id = p_class;
    if not found or v_cls.school_id is distinct from v_school then
      raise exception 'Classe introuvable dans cette école';
    end if;
  end if;
  update public.inscriptions i
     set status = 'active', left_at = null, exit_reason = null, exit_note = null,
         class_section_id = coalesce(p_class, i.class_section_id),
         academic_year_id = coalesce(v_cls.academic_year_id, i.academic_year_id)
   where i.id = v_row.id;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'student_reinstate', 'user', p_student::text, jsonb_build_object('school_id', v_school));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.ef_student_exit(uuid, text, date, text) from public, anon;
revoke all on function public.ef_student_reinstate(uuid, uuid) from public, anon;
grant execute on function public.ef_student_exit(uuid, text, date, text) to authenticated, service_role;
grant execute on function public.ef_student_reinstate(uuid, uuid) to authenticated, service_role;

------------------------------------------------------------------------------------------------
-- 5. lists: "anciens élèves" filter, and no ghosts in the normal list / "sans classe"
------------------------------------------------------------------------------------------------
create or replace function public.ef_students_page(p_school uuid, p_class text default ''::text, p_search text default ''::text, p_limit integer default 100, p_offset integer default 0)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with f as (
    select p.*,
           e.class_section_id as _class_id, e.class_name as _class_name,
           it.username as _cred_username, it.temp_password_hint as _cred_hint, it.used as _cred_used,
           it.user_id as _cred_user,
           fm.left_at as _left_at, fm.exit_reason as _exit_reason, fm.class_name as _exit_class,
           (fm.left_at is not null or fm.exit_reason is not null) as _former
    from roles_utilisateurs r
    join profils p on p.id = r.user_id
    left join lateral (
      select i.class_section_id, c.name as class_name
      from inscriptions i
      join classes c on c.id = i.class_section_id and c.school_id = p_school
      where i.student_id = p.id and i.status = 'active'
      order by i.created_at desc, i.id limit 1) e on true
    left join lateral (
      select i.left_at, i.exit_reason, c.name as class_name
      from inscriptions i
      join classes c on c.id = i.class_section_id and c.school_id = p_school
      where i.student_id = p.id and i.status = 'sorti' and e.class_section_id is null
      order by i.left_at desc nulls last, i.created_at desc, i.id limit 1) fm on true
    left join lateral (
      select t.user_id, t.username, t.temp_password_hint, t.used
      from identifiants_temporaires t
      where t.user_id = p.id order by t.created_at desc, t.id limit 1) it on true
    where r.school_id = p_school and r.role = 'student' and r.active
      and case
            when coalesce(p_class, '') = '' then (fm.exit_reason is null)
            when p_class = '__none__' then e.class_section_id is null and fm.exit_reason is null
            when p_class = '__former__' then fm.exit_reason is not null
            else e.class_section_id::text = p_class
          end
      and (coalesce(btrim(p_search), '') = ''
           or ef_match(concat_ws(' ', p.first_name, p.last_name, e.class_name, p.phone, p.matricule,
                                 coalesce(it.username, split_part(coalesce(p.email, ''), '@', 1))),
                       p_search))
  ),
  pg as (
    select * from f
    order by ef_norm(first_name || ' ' || last_name), id
    limit greatest(least(coalesce(p_limit, 100), 500), 1)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'rows', coalesce((
      select jsonb_agg(
        (to_jsonb(pg) - '_class_id' - '_class_name' - '_cred_username' - '_cred_hint' - '_cred_used' - '_cred_user'
                      - '_left_at' - '_exit_reason' - '_exit_class' - '_former')
        || jsonb_build_object(
             'className', pg._class_name,
             'classSectionId', pg._class_id,
             'cred', case when pg._cred_user is null then null else
                       jsonb_build_object('username', pg._cred_username,
                                          'tempPassword', pg._cred_hint,
                                          'used', coalesce(pg._cred_used, false)) end,
             'exit', case when pg._exit_reason is null then null else
                       jsonb_build_object('leftAt', pg._left_at, 'reason', pg._exit_reason,
                                          'className', pg._exit_class) end)
        order by ef_norm(pg.first_name || ' ' || pg.last_name), pg.id)
      from pg), '[]'::jsonb))
$function$;

create or replace function public.ef_students_without_class(p_school uuid, p_sample integer default 6)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with s as (
    select p.id, p.first_name, p.last_name
    from roles_utilisateurs r
    join profils p on p.id = r.user_id
    where r.school_id = p_school and r.role = 'student' and r.active
      and not exists (
        select 1 from inscriptions i
        join classes c on c.id = i.class_section_id
        where i.student_id = r.user_id and i.status = 'active' and c.school_id = p_school)
      -- a student who LEFT the school is not "without class"
      and not exists (
        select 1 from inscriptions i
        join classes c on c.id = i.class_section_id
        where i.student_id = r.user_id and i.status = 'sorti' and c.school_id = p_school)
  )
  select jsonb_build_object(
    'count', (select count(*) from s),
    'sample', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', btrim(x.first_name || ' ' || x.last_name))
                       order by ef_norm(x.first_name || ' ' || x.last_name), x.id)
      from (select * from s order by ef_norm(first_name || ' ' || last_name), id
            limit greatest(coalesce(p_sample, 0), 0)) x
      where btrim(x.first_name || ' ' || x.last_name) <> ''), '[]'::jsonb))
$function$;

------------------------------------------------------------------------------------------------
-- 6. counter for the school home page
------------------------------------------------------------------------------------------------
create or replace function public.ef_departures_summary(p_school uuid)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select jsonb_build_object(
    'total', coalesce(sum(x.n), 0)::int,
    'byReason', coalesce(jsonb_object_agg(x.exit_reason, x.n) filter (where x.exit_reason is not null), '{}'::jsonb))
  from (
    select i.exit_reason, count(*) as n
    from inscriptions i
    join classes c on c.id = i.class_section_id and c.school_id = p_school
    join annees_scolaires a on a.id = i.academic_year_id and a.is_current
    where i.status = 'sorti'
    group by i.exit_reason) x
$function$;
revoke all on function public.ef_departures_summary(uuid) from public, anon;
grant execute on function public.ef_departures_summary(uuid) to authenticated, service_role;
