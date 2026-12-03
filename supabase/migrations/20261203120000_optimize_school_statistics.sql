-- Optimize ef_school_statistics for large schools (2,000+ pupils, 370k+ presences, 64k+ notes):
-- 1) Covering index on presences (class_section_id, date) INCLUDE (status) so the annual
--    attendance aggregation uses an index-only scan instead of scanning
--    presences_class_student_date_subject_key and fetching ~13k heap blocks (>11s -> <200ms,
--    well under the 8s authenticated statement_timeout).
-- 2) Partial covering index on notes for valid non-absent grades by (class_section_id, period_label).
-- 3) Set-based rewrite of ef_school_statistics: computes student general averages in one pass
--    over cls instead of calling ef_student_period_generals() per class in a lateral loop,
--    and replaces correlated subqueries in by_class / by_level with grouped CTEs.

create index if not exists presences_class_date_status_idx
  on public.presences (class_section_id, date)
  include (status);

create index if not exists notes_class_period_valid_idx
  on public.notes (class_section_id, period_label)
  include (student_id, subject_id, score, max_score)
  where (is_absent = false and max_score > 0);

create or replace function public.ef_school_statistics(p_school uuid, p_year uuid default null::uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_year public.annees_scolaires%rowtype;
  v_periods text[] := array['Trimestre 1', 'Trimestre 2', 'Trimestre 3'];
  v_out jsonb;
begin
  if auth.uid() is null then raise exception 'Non authentifié' using errcode = '42501'; end if;
  if not (public.ef_is_super_admin() or p_school in (select public.ef_my_admin_school_ids())) then
    raise exception 'Accès non autorisé' using errcode = '42501';
  end if;

  select * into v_year from public.annees_scolaires a
   where a.school_id = p_school and (a.id = p_year or (p_year is null and a.is_current))
   order by a.start_date desc limit 1;
  if not found then
    return jsonb_build_object('year', null);
  end if;

  with cls as materialized (
    select c.id, c.name, c.grade_level as grade
    from public.classes c
    where c.school_id = p_school and c.academic_year_id = v_year.id
  ),
  stu as materialized (   -- one row per active student of the year
    select i.student_id, cls.id as class_id, cls.name as class_name, cls.grade as grade,
           case when p.gender in ('M', 'F') then p.gender else '?' end as sex,
           case when p.date_of_birth is null then null
                else date_part('year', age(v_year.start_date, p.date_of_birth))::int end as age_at_start
    from public.inscriptions i
    join cls on cls.id = i.class_section_id
    join public.profils p on p.id = i.student_id
    where i.status = 'active' and i.academic_year_id = v_year.id
  ),
  note_avgs as (   -- same formula as ef_student_period_generals, evaluated set-based across cls
    select n.class_section_id as class_id,
           n.student_id,
           n.subject_id,
           n.period_label,
           avg((n.score / nullif(n.max_score, 0)) * 20.0) as avg_on_20
    from public.notes n
    join cls on cls.id = n.class_section_id
    where n.is_absent = false
      and n.max_score > 0
      and n.period_label = any (v_periods)
    group by n.class_section_id, n.student_id, n.subject_id, n.period_label
  ),
  gen as (
    select na.class_id,
           na.student_id,
           sum(na.avg_on_20 * coalesce(nullif(pc.coefficient, 0), nullif(m.coefficient, 0), 1)::numeric)
             / nullif(sum(coalesce(nullif(pc.coefficient, 0), nullif(m.coefficient, 0), 1)::numeric), 0) as general_avg
    from note_avgs na
    join public.matieres m on m.id = na.subject_id
    left join public.programme_classe pc
      on pc.class_section_id = na.class_id and pc.subject_id = na.subject_id
    group by na.class_id, na.student_id, na.period_label
  ),
  ann as materialized (
    select s.student_id, s.class_id, s.grade, s.sex, avg(gen.general_avg) as avg20
    from stu s
    join gen on gen.student_id = s.student_id and gen.class_id = s.class_id
    group by s.student_id, s.class_id, s.grade, s.sex
  ),
  att as materialized (
    select pr.class_section_id as class_id,
           count(*) as n,
           count(*) filter (where pr.status = 'absent') as absent,
           count(*) filter (where pr.status = 'late') as late,
           count(*) filter (where pr.status = 'excused') as excused
    from public.presences pr
    join cls on cls.id = pr.class_section_id
    where pr.date between v_year.start_date and v_year.end_date
    group by pr.class_section_id
  ),
  dep as materialized (
    select i.exit_reason, case when p.gender in ('M', 'F') then p.gender else '?' end as sex
    from public.inscriptions i
    join cls on cls.id = i.class_section_id
    join public.profils p on p.id = i.student_id
    where i.status = 'sorti' and i.academic_year_id = v_year.id
  ),
  stu_by_class as (
    select class_id,
           count(*) as total,
           count(*) filter (where sex = 'M') as m,
           count(*) filter (where sex = 'F') as f,
           count(*) filter (where sex = '?') as u
    from stu
    group by class_id
  ),
  ann_by_class as (
    select class_id,
           count(*) as graded,
           count(*) filter (where avg20 >= 10) as passed,
           round(avg(avg20), 2) as avg20
    from ann
    group by class_id
  ),
  by_class as materialized (
    select cls.id, cls.name, cls.grade,
           coalesce(sc.total, 0) as total,
           coalesce(sc.m, 0) as m,
           coalesce(sc.f, 0) as f,
           coalesce(sc.u, 0) as u,
           coalesce(att.n, 0) as att_n,
           coalesce(att.absent, 0) as att_abs,
           coalesce(att.late, 0) as att_late,
           coalesce(att.excused, 0) as att_exc,
           coalesce(ac.graded, 0) as graded,
           coalesce(ac.passed, 0) as passed,
           ac.avg20 as avg20
    from cls
    left join stu_by_class sc on sc.class_id = cls.id
    left join att on att.class_id = cls.id
    left join ann_by_class ac on ac.class_id = cls.id
  ),
  ann_by_level as (
    select grade,
           count(*) filter (where sex = 'M') as graded_m,
           count(*) filter (where sex = 'M' and avg20 >= 10) as passed_m,
           count(*) filter (where sex = 'F') as graded_f,
           count(*) filter (where sex = 'F' and avg20 >= 10) as passed_f,
           round(avg(avg20), 2) as avg20
    from ann
    group by grade
  ),
  by_level as (
    select bc.grade,
           count(*) as classes,
           sum(bc.total) as total, sum(bc.m) as m, sum(bc.f) as f, sum(bc.u) as u,
           sum(bc.graded) as graded, sum(bc.passed) as passed,
           coalesce(al.graded_m, 0) as graded_m,
           coalesce(al.passed_m, 0) as passed_m,
           coalesce(al.graded_f, 0) as graded_f,
           coalesce(al.passed_f, 0) as passed_f,
           al.avg20 as avg20
    from by_class bc
    left join ann_by_level al on al.grade is not distinct from bc.grade
    group by bc.grade, al.graded_m, al.passed_m, al.graded_f, al.passed_f, al.avg20
  ),
  totals_agg as (
    select count(*) as students,
           count(*) filter (where sex = 'M') as male,
           count(*) filter (where sex = 'F') as female,
           count(*) filter (where sex = '?') as unknown_sex,
           count(*) filter (where age_at_start is null) as unknown_birth
    from stu
  ),
  dep_agg as (
    select count(*) as total,
           count(*) filter (where sex = 'M') as male,
           count(*) filter (where sex = 'F') as female,
           count(*) filter (where sex = '?') as unknown_sex
    from dep
  ),
  res_agg as (
    select count(*) as graded,
           count(*) filter (where avg20 >= 10) as passed,
           count(*) filter (where sex = 'M') as graded_m,
           count(*) filter (where sex = 'M' and avg20 >= 10) as passed_m,
           count(*) filter (where sex = 'F') as graded_f,
           count(*) filter (where sex = 'F' and avg20 >= 10) as passed_f,
           round(avg(avg20), 2) as avg20
    from ann
  )
  select jsonb_build_object(
    'year', jsonb_build_object('id', v_year.id, 'label', v_year.label, 'startDate', v_year.start_date,
                               'endDate', v_year.end_date, 'isCurrent', v_year.is_current),
    'totals', jsonb_build_object(
      'students', (select students from totals_agg),
      'male', (select male from totals_agg),
      'female', (select female from totals_agg),
      'unknownSex', (select unknown_sex from totals_agg),
      'unknownBirth', (select unknown_birth from totals_agg),
      'classes', (select count(*) from cls)),
    'byClass', coalesce((select jsonb_agg(jsonb_build_object(
        'classId', id, 'name', name, 'grade', grade, 'total', total, 'male', m, 'female', f, 'unknownSex', u,
        'attendanceRecords', att_n, 'absent', att_abs, 'late', att_late, 'excused', att_exc,
        'graded', graded, 'passed', passed, 'average', avg20) order by grade, name) from by_class), '[]'::jsonb),
    'byLevel', coalesce((select jsonb_agg(jsonb_build_object(
        'grade', grade, 'classes', classes, 'total', total, 'male', m, 'female', f, 'unknownSex', u,
        'graded', graded, 'passed', passed, 'average', avg20,
        'gradedMale', graded_m, 'passedMale', passed_m, 'gradedFemale', graded_f, 'passedFemale', passed_f)
        order by grade) from by_level), '[]'::jsonb),
    'ages', coalesce((select jsonb_agg(jsonb_build_object('age', a, 'male', m, 'female', f, 'unknownSex', u) order by a)
        from (select age_at_start as a, count(*) filter (where sex = 'M') as m, count(*) filter (where sex = 'F') as f,
                     count(*) filter (where sex = '?') as u
              from stu where age_at_start is not null group by age_at_start) x), '[]'::jsonb),
    'departures', jsonb_build_object(
      'total', (select total from dep_agg),
      'male', (select male from dep_agg),
      'female', (select female from dep_agg),
      'unknownSex', (select unknown_sex from dep_agg),
      'byReason', coalesce((select jsonb_object_agg(r, n) from (select exit_reason as r, count(*) as n from dep group by 1) z), '{}'::jsonb)),
    'attendance', jsonb_build_object(
      'records', (select coalesce(sum(att_n), 0) from by_class),
      'absent', (select coalesce(sum(att_abs), 0) from by_class),
      'late', (select coalesce(sum(att_late), 0) from by_class),
      'excused', (select coalesce(sum(att_exc), 0) from by_class)),
    'results', jsonb_build_object(
      'graded', (select graded from res_agg),
      'passed', (select passed from res_agg),
      'gradedMale', (select graded_m from res_agg),
      'passedMale', (select passed_m from res_agg),
      'gradedFemale', (select graded_f from res_agg),
      'passedFemale', (select passed_f from res_agg),
      'average', (select avg20 from res_agg))
  ) into v_out;
  return v_out;
end $function$;
