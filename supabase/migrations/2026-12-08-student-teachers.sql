-- ============================================================================
--  2026-12-08 — Çoklu eğitimci (bir öğrenciye birden fazla öğretmen/koç)
--  Supabase → SQL Editor → bu dosyanın TAMAMINI çalıştırın.
--  Mevcut veriler korunur: her öğrencinin mevcut koçu ekibe "kurucu" olarak taşınır.
-- ============================================================================

create table if not exists public.student_teachers (
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  is_owner   boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (student_id, teacher_id)
);

create index if not exists student_teachers_teacher_idx
  on public.student_teachers (teacher_id);

-- Mevcut koçları ekibe taşı
insert into public.student_teachers (student_id, teacher_id, is_owner)
select s.id, s.coach_profile_id, true
  from public.students s
 where s.coach_profile_id is not null
on conflict (student_id, teacher_id) do update set is_owner = true;

-- Yeni öğrenci eklendiğinde koçu otomatik olarak ekibe yaz
create or replace function public.sync_student_owner() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.coach_profile_id is not null then
    insert into public.student_teachers (student_id, teacher_id, is_owner)
    values (new.id, new.coach_profile_id, true)
    on conflict (student_id, teacher_id) do update set is_owner = true;
  end if;
  return new;
end $$;

drop trigger if exists students_sync_owner on public.students;
create trigger students_sync_owner
  after insert or update of coach_profile_id on public.students
  for each row execute function public.sync_student_owner();

-- Yardımcı fonksiyonlar
create or replace function public.is_student_teacher(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.student_teachers st
     where st.student_id = s_id and st.teacher_id = auth.uid()
  );
$$;

create or replace function public.is_student_owner(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.student_teachers st
     where st.student_id = s_id and st.teacher_id = auth.uid() and st.is_owner
  );
$$;

-- Yazma yetkisi artık ekip üyeliğine bağlı
create or replace function public.can_edit_student(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_admin() or public.is_student_teacher(s_id);
$$;

-- RLS
alter table public.student_teachers enable row level security;

drop policy if exists student_teachers_select on public.student_teachers;
create policy student_teachers_select on public.student_teachers
  for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists student_teachers_insert on public.student_teachers;
create policy student_teachers_insert on public.student_teachers
  for insert to authenticated
  with check (public.is_admin() or public.is_student_owner(student_id));

drop policy if exists student_teachers_delete on public.student_teachers;
create policy student_teachers_delete on public.student_teachers
  for delete to authenticated
  using (
    public.is_admin()
    or (public.is_student_owner(student_id) and teacher_id <> auth.uid())
    or (teacher_id = auth.uid() and not is_owner)
  );

grant select, insert, delete on public.student_teachers to authenticated;
revoke all on public.student_teachers from anon;

-- Öğrenci güncelleme politikası: ekip üyesi de düzenleyebilsin
drop policy if exists students_update on public.students;
create policy students_update on public.students
  for update to authenticated
  using (public.can_edit_student(id))
  with check (public.is_admin() or public.is_student_teacher(id));

-- Sıkılaştırma: RPC fonksiyonları PUBLIC yerine yalnızca authenticated
revoke all on function public.save_exam(uuid, date, text, text, text, text, jsonb, uuid) from public, anon;
grant execute on function public.save_exam(uuid, date, text, text, text, text, jsonb, uuid) to authenticated;

revoke all on function public.link_parent_by_code(text) from public, anon;
revoke all on function public.link_student_by_code(text) from public, anon;
grant execute on function public.link_parent_by_code(text) to authenticated;
grant execute on function public.link_student_by_code(text) to authenticated;

-- Doğrulama
-- select s.full_name, count(st.teacher_id) as egitimci
--   from public.students s
--   left join public.student_teachers st on st.student_id = s.id
--  group by s.id, s.full_name order by 1;
