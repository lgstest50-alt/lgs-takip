-- ============================================================================
--  2026-12-09 — Öğretmen yetkileri, branş kısıtı ve ödev modülü
--  Supabase → SQL Editor → bu dosyanın TAMAMINI çalıştırın.
--
--  Yeni model:
--    admin   → her şey
--    coach   → öğrenci yönetimi, deneme, not, hedef, ekip, kod
--    teacher → YALNIZCA kendi branşının konu durumu + ödev/soru hedefi
--              (deneme, not, hedef, ekip, kod işlemleri yapamaz)
--
--  Güvenlik açığı kapatıldı: öğretmen artık öğrenci kaydını güncelleyip
--  koçu değiştiremez / ekipten çıkaramaz.
-- ============================================================================

-- 1) Öğretmenin branşı ----------------------------------------------------
alter table public.profiles
  add column if not exists subject_code text references public.subjects(code);

create index if not exists profiles_subject_idx on public.profiles (subject_code);

-- 2) Ödev + soru hedefi ---------------------------------------------------
create table if not exists public.assignments (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students(id) on delete cascade,
  subject_code    text not null references public.subjects(code),
  topic_id        integer references public.topics(id) on delete set null,
  title           text not null check (length(trim(title)) > 0),
  description     text,
  question_target integer not null default 0 check (question_target >= 0),
  due_date        date,
  status          text not null default 'assigned'
                  check (status in ('assigned', 'done', 'missed')),
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists assignments_student_idx on public.assignments (student_id, created_at desc);
create index if not exists assignments_subject_idx on public.assignments (subject_code);

drop trigger if exists assignments_touch on public.assignments;
create trigger assignments_touch before update on public.assignments
  for each row execute function public.touch_updated_at();

-- 3) Yardımcı fonksiyonlar ------------------------------------------------
create or replace function public.my_subject() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select p.subject_code from public.profiles p where p.id = auth.uid();
$$;

-- Öğrenciyi yönetebilir mi? (admin veya o öğrencinin ekibindeki koç)
create or replace function public.can_manage_student(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin()
      or (public.my_role() = 'coach' and public.is_student_teacher(s_id));
$$;

-- Bu öğretmen, bu öğrencide bu branşta işlem yapabilir mi?
create or replace function public.can_teach_subject(s_id uuid, p_subject text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.my_role() = 'teacher'
     and public.my_subject() is not null
     and public.my_subject() = p_subject
     and public.is_student_teacher(s_id);
$$;

-- Eski geniş yetki: artık YALNIZCA koç ve admin
create or replace function public.can_edit_student(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.can_manage_student(s_id);
$$;

-- 4) Öğrenci oluşturma/güncelleme: öğretmen çıkarıldı ---------------------
drop policy if exists students_insert on public.students;
create policy students_insert on public.students
  for insert to authenticated
  with check (
    public.is_admin()
    or (public.my_role() = 'coach' and coach_profile_id = auth.uid())
  );

drop policy if exists students_update on public.students;
create policy students_update on public.students
  for update to authenticated
  using (public.can_edit_student(id))
  with check (public.can_edit_student(id));

-- Ekip sahibini yalnızca admin değiştirebilir (koç devri hariç)
create or replace function public.guard_student_owner() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.coach_profile_id is distinct from old.coach_profile_id
     and not public.is_admin() then
    raise exception 'forbidden_owner_change' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists students_guard_owner on public.students;
create trigger students_guard_owner
  before update on public.students
  for each row execute function public.guard_student_owner();

-- 5) Konu durumu: koç hepsini, öğretmen yalnızca kendi branşını ----------
drop policy if exists student_topics_write on public.student_topics;
create policy student_topics_write on public.student_topics
  for insert to authenticated
  with check (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id,
         (select t.subject_code from public.topics t where t.id = topic_id))
  );

drop policy if exists student_topics_update on public.student_topics;
create policy student_topics_update on public.student_topics
  for update to authenticated
  using (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id,
         (select t.subject_code from public.topics t where t.id = topic_id))
  )
  with check (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id,
         (select t.subject_code from public.topics t where t.id = topic_id))
  );

drop policy if exists student_topics_delete on public.student_topics;
create policy student_topics_delete on public.student_topics
  for delete to authenticated
  using (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id,
         (select t.subject_code from public.topics t where t.id = topic_id))
  );

-- 6) Ödev politikaları ----------------------------------------------------
alter table public.assignments enable row level security;

drop policy if exists assignments_select on public.assignments;
create policy assignments_select on public.assignments
  for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists assignments_insert on public.assignments;
create policy assignments_insert on public.assignments
  for insert to authenticated
  with check (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id, subject_code)
  );

drop policy if exists assignments_update on public.assignments;
create policy assignments_update on public.assignments
  for update to authenticated
  using (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id, subject_code)
  )
  with check (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id, subject_code)
  );

drop policy if exists assignments_delete on public.assignments;
create policy assignments_delete on public.assignments
  for delete to authenticated
  using (
    public.can_edit_student(student_id)
    or public.can_teach_subject(student_id, subject_code)
  );

grant select, insert, update, delete on public.assignments to authenticated;
revoke all on public.assignments from anon;

-- 7) Eğitimci davetine branş ---------------------------------------------
alter table public.teacher_invites
  add column if not exists subject_code text references public.subjects(code);

drop function if exists public.create_teacher_invite(text);

create or replace function public.create_teacher_invite(
  p_role text default 'teacher',
  p_subject text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role public.user_role;
  v_code text;
begin
  if not public.is_staff() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_role := case when p_role = 'coach' then 'coach'::public.user_role
                 else 'teacher'::public.user_role end;

  if v_role = 'teacher' and (p_subject is null or p_subject = '') then
    raise exception 'subject_required' using errcode = '22023';
  end if;

  insert into public.teacher_invites (role, created_by, subject_code)
  values (v_role, auth.uid(), case when v_role = 'teacher' then p_subject else null end)
  returning code into v_code;

  return v_code;
end $$;

revoke all on function public.create_teacher_invite(text, text) from public, anon;
grant execute on function public.create_teacher_invite(text, text) to authenticated;

create or replace function public.redeem_teacher_invite(p_code text)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_inv public.teacher_invites;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_inv
    from public.teacher_invites
   where code = upper(trim(p_code))
     and used_at is null
     and expires_at > now()
   for update;

  if v_inv.id is null then
    raise exception 'invalid_invite';
  end if;

  update public.profiles
     set role = v_inv.role,
         subject_code = v_inv.subject_code
   where id = auth.uid();

  update public.teacher_invites
     set used_by = auth.uid(), used_at = now()
   where id = v_inv.id;

  return v_inv.role::text;
end $$;

-- Doğrulama
-- select id, full_name, role, subject_code from public.profiles order by role;
-- select * from public.assignments order by created_at desc limit 10;
