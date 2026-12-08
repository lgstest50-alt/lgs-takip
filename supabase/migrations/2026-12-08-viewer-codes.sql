-- ============================================================================
--  2026-12-08 — Kod ile görüntüleme (öğrenci + veli tek kod)
--  Supabase → SQL Editor → bu dosyanın TAMAMINI çalıştırın.
--
--  Amaç: öğrenci/veli için e-posta + şifre yerine tek kullanımlık olmayan
--  8 haneli bir görüntüleme kodu. Kodla giren cihaz anonim oturum açar,
--  yalnızca o öğrenciyi OKUR. Yazma yetkisi değişmez (eğitimcilerde).
--
--  Gerekli ayar: Authentication → Sign In / Providers → Anonymous sign-ins AÇIK.
-- ============================================================================

-- 1) Öğrenci başına görüntüleme kodu -------------------------------------
alter table public.students add column if not exists viewer_code text;

update public.students
   set viewer_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
 where viewer_code is null;

alter table public.students alter column viewer_code set not null;
alter table public.students alter column viewer_code
  set default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

create unique index if not exists students_viewer_code_key
  on public.students (viewer_code);

-- 2) Hangi cihaz hangi öğrenciyi görüyor --------------------------------
create table if not exists public.viewer_access (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, student_id)
);

create index if not exists viewer_access_student_idx on public.viewer_access (student_id);
create index if not exists viewer_access_user_idx on public.viewer_access (user_id);

-- 3) Yanlış kod deneme sayacı (IP ya da kullanıcı bazlı) ----------------
create table if not exists public.code_attempts (
  key          text primary key,
  attempts     integer not null default 0,
  first_at     timestamptz not null default now(),
  locked_until timestamptz
);

-- 4) Kodu kullan → erişim kaydı oluştur ---------------------------------
create or replace function public.redeem_student_code(p_code text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_student uuid;
  v_key     text;
  v_locked  timestamptz;
  v_attempts integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  -- Deneme anahtarı: mümkünse istemci IP'si, yoksa kullanıcı kimliği
  v_key := auth.uid()::text;
  begin
    v_key := coalesce(
      nullif(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1), ''),
      v_key
    );
  exception when others then
    v_key := auth.uid()::text;
  end;

  select locked_until into v_locked from public.code_attempts where key = v_key;
  if v_locked is not null and v_locked > now() then
    raise exception 'too_many_attempts';
  end if;

  select s.id into v_student
    from public.students s
   where s.viewer_code = upper(trim(p_code))
     and s.is_active;

  if v_student is null then
    insert into public.code_attempts as ca (key, attempts, first_at)
    values (v_key, 1, now())
    on conflict (key) do update
      set attempts = case when ca.attempts >= 4 then 0 else ca.attempts + 1 end,
          locked_until = case when ca.attempts >= 4 then now() + interval '15 minutes' else ca.locked_until end;

    raise exception 'invalid_code';
  end if;

  delete from public.code_attempts where key = v_key;

  insert into public.viewer_access (user_id, student_id)
  values (auth.uid(), v_student)
  on conflict (user_id, student_id) do update set last_seen_at = now();

  return v_student;
end $$;

-- 5) Kodu yenile (eğitimci) → eski cihazların erişimi düşer --------------
create or replace function public.rotate_viewer_code(p_student uuid)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text;
begin
  if not public.can_edit_student(p_student) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  update public.students set viewer_code = v_code where id = p_student;
  delete from public.viewer_access where student_id = p_student;

  return v_code;
end $$;

-- 6) Görüntüleme yetkisini RLS'e bağla ----------------------------------
create or replace function public.can_view_student(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.students s
     where s.id = s_id
       and (s.profile_id = auth.uid()
            or s.parent_profile_id = auth.uid()
            or s.coach_profile_id = auth.uid()
            or public.is_admin())
  )
  or public.is_staff()
  or exists (
    select 1 from public.viewer_access va
     where va.student_id = s_id and va.user_id = auth.uid()
  );
$$;

-- 7) viewer_access RLS: kullanıcı yalnızca kendi kaydını görür -----------
alter table public.viewer_access enable row level security;
alter table public.code_attempts enable row level security;

drop policy if exists viewer_access_select on public.viewer_access;
create policy viewer_access_select on public.viewer_access
  for select to authenticated
  using (user_id = auth.uid());

grant select on public.viewer_access to authenticated;
revoke all on public.viewer_access from anon;
revoke all on public.code_attempts from authenticated, anon;

-- 8) Notlar: kodla giren aile, öğrenci + veli kapsamlı notları görür -----
drop policy if exists notes_select on public.notes;
create policy notes_select on public.notes
  for select to authenticated
  using (
    public.can_view_student(student_id)
    and (
      public.is_staff()
      or (
        audience in ('student', 'everyone')
        and exists (select 1 from public.students s
                     where s.id = notes.student_id and s.profile_id = auth.uid())
      )
      or (
        audience in ('parent', 'everyone')
        and exists (select 1 from public.students s
                     where s.id = notes.student_id and s.parent_profile_id = auth.uid())
      )
      or (
        audience in ('student', 'parent', 'everyone')
        and exists (select 1 from public.viewer_access va
                     where va.student_id = notes.student_id and va.user_id = auth.uid())
      )
    )
  );

-- 9) Fonksiyon yetkileri -------------------------------------------------
revoke all on function public.redeem_student_code(text) from public, anon;
revoke all on function public.rotate_viewer_code(uuid) from public, anon;
grant execute on function public.redeem_student_code(text) to authenticated;
grant execute on function public.rotate_viewer_code(uuid) to authenticated;

-- Doğrulama
-- select full_name, viewer_code from public.students order by full_name;
-- select * from public.viewer_access;
