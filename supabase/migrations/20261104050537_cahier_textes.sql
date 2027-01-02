-- Idea 31: digital lesson log ("Cahier de textes numérique") with homework.
-- Proposal prepared 3 Nov 2026. NOT applied to any live database.
--
--  * cahier_entrees : one row = what was taught (content) and the homework (homework + due date) for one
--                     class and subject on one date, optionally linked to a timetable slot (creneaux_edt).
--  * Who writes     : ONLY the teacher assigned to that class AND subject (affectations_enseignement).
--                     The database sets school_id and teacher_id (the app cannot choose them).
--  * Who reads      : the author, the school admin of the class, the super admin, the students of the
--                     class and the parents of those students.
--  * Limits         : text sizes, homework due date not before the lesson date, lesson date between
--                     90 days ago and 7 days ahead (checked when the row is created).
--  * ef_homework_upcoming : the "Devoirs pour demain" card for students and parents (runs with the
--                     caller's own rights, so RLS decides what is visible).
--  * ef_cahier_coverage   : for the school admin, one line per class / subject / teacher with the number
--                     of entries and the date of the last one.

create table if not exists public.cahier_entrees (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.ecoles(id) on delete cascade,
  class_section_id uuid not null references public.classes(id) on delete cascade,
  subject_id       uuid not null references public.matieres(id) on delete cascade,
  teacher_id       uuid not null references public.profils(id) on delete cascade,
  creneau_id       uuid references public.creneaux_edt(id) on delete set null,
  entry_date       date not null,
  content          text not null default '' check (char_length(content) <= 2000),
  homework         text check (homework is null or char_length(homework) <= 1000),
  homework_due     date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (btrim(content) <> '' or coalesce(btrim(homework), '') <> ''),
  check (homework_due is null or coalesce(btrim(homework), '') <> ''),
  check (homework_due is null or homework_due >= entry_date)
);
create unique index if not exists cahier_entrees_slot_date_uk
  on public.cahier_entrees (creneau_id, entry_date) where creneau_id is not null;
create index if not exists cahier_entrees_class_date_idx   on public.cahier_entrees (class_section_id, entry_date desc);
create index if not exists cahier_entrees_teacher_date_idx on public.cahier_entrees (teacher_id, entry_date desc);
create index if not exists cahier_entrees_school_date_idx  on public.cahier_entrees (school_id, entry_date desc);
create index if not exists cahier_entrees_due_idx          on public.cahier_entrees (class_section_id, homework_due)
  where homework is not null;

alter table public.cahier_entrees enable row level security;
revoke all on public.cahier_entrees from anon, authenticated;
grant select, delete on public.cahier_entrees to authenticated;
grant insert (class_section_id, subject_id, creneau_id, entry_date, content, homework, homework_due)
  on public.cahier_entrees to authenticated;
grant update (content, homework, homework_due) on public.cahier_entrees to authenticated;

drop policy if exists ef_cahier_select on public.cahier_entrees;
create policy ef_cahier_select on public.cahier_entrees for select to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select public.ef_is_super_admin())
    or class_section_id in (select public.ef_my_admin_class_ids())
    or class_section_id in (select public.ef_my_enrolled_class_ids())
    or class_section_id in (select public.ef_my_parent_class_ids())
  );

drop policy if exists ef_cahier_insert on public.cahier_entrees;
create policy ef_cahier_insert on public.cahier_entrees for insert to authenticated
  with check (
    teacher_id = (select auth.uid())
    and public.ef_user_teaches_class_subject(class_section_id, subject_id)
  );

drop policy if exists ef_cahier_update on public.cahier_entrees;
create policy ef_cahier_update on public.cahier_entrees for update to authenticated
  using (teacher_id = (select auth.uid()) and public.ef_user_teaches_class_subject(class_section_id, subject_id))
  with check (teacher_id = (select auth.uid()) and public.ef_user_teaches_class_subject(class_section_id, subject_id));

drop policy if exists ef_cahier_delete on public.cahier_entrees;
create policy ef_cahier_delete on public.cahier_entrees for delete to authenticated
  using (
    teacher_id = (select auth.uid())
    or (select public.ef_is_super_admin())
    or class_section_id in (select public.ef_my_admin_class_ids())
  );

-- Server-side fields and checks.
create or replace function public.ef_cahier_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_slot public.creneaux_edt%rowtype;
begin
  if tg_op = 'INSERT' then
    if v_uid is not null then
      new.teacher_id := v_uid;                 -- the author is always the caller
    elsif new.teacher_id is null then
      raise exception 'Enseignant requis';
    end if;
    select c.school_id into new.school_id from public.classes c where c.id = new.class_section_id;
    if new.school_id is null then
      raise exception 'Classe introuvable';
    end if;
    if not exists (select 1 from public.matieres m where m.id = new.subject_id and m.school_id = new.school_id) then
      raise exception 'Matière introuvable dans cette école';
    end if;
    if new.entry_date > current_date + 7 or new.entry_date < current_date - 90 then
      raise exception 'Date du cours hors limites (90 jours en arrière, 7 jours en avant)';
    end if;
    if new.creneau_id is not null then
      select * into v_slot from public.creneaux_edt where id = new.creneau_id;
      if not found or v_slot.class_section_id <> new.class_section_id or v_slot.subject_id <> new.subject_id then
        raise exception 'Créneau incompatible avec la classe ou la matière';
      end if;
    end if;
    new.created_at := now();
    new.updated_at := now();
  else
    new.updated_at := now();
  end if;
  return new;
end $$;
revoke all on function public.ef_cahier_guard() from public, anon, authenticated;
drop trigger if exists trg_cahier_guard on public.cahier_entrees;
create trigger trg_cahier_guard before insert or update on public.cahier_entrees
  for each row execute function public.ef_cahier_guard();

------------------------------------------------------------------------------------------------
-- Homework card for students and parents
------------------------------------------------------------------------------------------------
-- Returns the homework visible to the caller whose due date is in [p_from, p_to], plus homework WITHOUT a
-- due date given in the 3 days before p_from. "children" = the caller (student) or their children (parent)
-- who are enrolled in that class.
create or replace function public.ef_homework_upcoming(p_from date default current_date, p_to date default current_date + 7)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'entryDate', x.entry_date, 'dueDate', x.homework_due,
      'classId', x.class_section_id, 'className', x.class_name, 'subject', x.subject_name,
      'teacher', x.teacher_name, 'homework', x.homework, 'content', x.content,
      'children', x.children)
    order by x.homework_due nulls last, x.entry_date desc, x.subject_name, x.id), '[]'::jsonb)
  from (
    select e.id, e.entry_date, e.homework_due, e.class_section_id, c.name as class_name, m.name as subject_name,
           nullif(btrim(coalesce(t.first_name, '') || ' ' || coalesce(t.last_name, '')), '') as teacher_name,
           e.homework, e.content,
           coalesce((
             select jsonb_agg(jsonb_build_object('id', s.id, 'name', btrim(s.first_name || ' ' || s.last_name))
                              order by s.first_name, s.id)
             from inscriptions i
             join profils s on s.id = i.student_id
             where i.class_section_id = e.class_section_id and i.status = 'active'
               and (i.student_id = (select auth.uid()) or i.student_id in (select ef_my_child_ids()))
           ), '[]'::jsonb) as children
    from cahier_entrees e
    join classes c on c.id = e.class_section_id
    join matieres m on m.id = e.subject_id
    left join profils t on t.id = e.teacher_id
    where coalesce(btrim(e.homework), '') <> ''
      and (
        e.homework_due between p_from and p_to
        or (e.homework_due is null and e.entry_date between p_from - 3 and p_to)
      )
    order by e.homework_due nulls last, e.entry_date desc
    limit 200
  ) x
$function$;

-- Class view (read side for students, parents and admin): newest first.
create or replace function public.ef_cahier_feed(p_class uuid, p_from date default null, p_to date default null, p_limit integer default 100)
returns jsonb
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'entryDate', x.entry_date, 'dueDate', x.homework_due, 'subject', x.subject_name,
      'subjectId', x.subject_id, 'teacher', x.teacher_name, 'teacherId', x.teacher_id,
      'content', x.content, 'homework', x.homework, 'creneauId', x.creneau_id)
    order by x.entry_date desc, x.subject_name, x.id), '[]'::jsonb)
  from (
    select e.id, e.entry_date, e.homework_due, m.name as subject_name, e.subject_id, e.teacher_id, e.creneau_id,
           nullif(btrim(coalesce(t.first_name, '') || ' ' || coalesce(t.last_name, '')), '') as teacher_name,
           e.content, e.homework
    from cahier_entrees e
    join matieres m on m.id = e.subject_id
    left join profils t on t.id = e.teacher_id
    where e.class_section_id = p_class
      and (p_from is null or e.entry_date >= p_from)
      and (p_to is null or e.entry_date <= p_to)
    order by e.entry_date desc, m.name, e.id
    limit greatest(least(coalesce(p_limit, 100), 500), 1)
  ) x
$function$;

-- Coverage for the school admin.
create or replace function public.ef_cahier_coverage(p_school uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $function$
begin
  if not (ef_is_super_admin() or p_school in (select ef_my_admin_school_ids())) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'classId', x.class_id, 'className', x.class_name, 'subjectId', x.subject_id, 'subject', x.subject_name,
        'teacherId', x.teacher_id, 'teacher', x.teacher_name,
        'entries', x.n, 'lastDate', x.last_date, 'slotsPerWeek', x.slots)
      order by x.class_name, x.subject_name, x.teacher_name), '[]'::jsonb)
    from (
      select c.id as class_id, c.name as class_name, m.id as subject_id, m.name as subject_name,
             a.teacher_id, nullif(btrim(coalesce(t.first_name, '') || ' ' || coalesce(t.last_name, '')), '') as teacher_name,
             (select count(*) from cahier_entrees e
               where e.class_section_id = c.id and e.subject_id = m.id and e.teacher_id = a.teacher_id
                 and e.entry_date between p_from and p_to) as n,
             (select max(e.entry_date) from cahier_entrees e
               where e.class_section_id = c.id and e.subject_id = m.id and e.teacher_id = a.teacher_id) as last_date,
             (select count(*) from creneaux_edt cr
               where cr.class_section_id = c.id and cr.subject_id = m.id and cr.teacher_id = a.teacher_id) as slots
      from affectations_enseignement a
      join classes c on c.id = a.class_section_id and c.school_id = p_school
      join matieres m on m.id = a.subject_id
      left join profils t on t.id = a.teacher_id
    ) x);
end
$function$;

revoke all on function public.ef_homework_upcoming(date, date) from public, anon;
revoke all on function public.ef_cahier_feed(uuid, date, date, integer) from public, anon;
revoke all on function public.ef_cahier_coverage(uuid, date, date) from public, anon;
grant execute on function public.ef_homework_upcoming(date, date) to authenticated, service_role;
grant execute on function public.ef_cahier_feed(uuid, date, date, integer) to authenticated, service_role;
grant execute on function public.ef_cahier_coverage(uuid, date, date) to authenticated, service_role;
