-- ============================================================================
--  LGS Gelişim Takip Sistemi — Supabase / PostgreSQL şeması
--  Supabase Dashboard → SQL Editor → bu dosyanın tamamını yapıştır → Run
--  Tekrar çalıştırılabilir (idempotent): tablolar IF NOT EXISTS,
--  politikalar DROP IF EXISTS ile yeniden oluşturulur.
--
--  Roller: student | parent | teacher | coach | admin
--  Kural: öğrenci ve veli SALT OKUNUR. Yazma yetkisi teacher/coach/admin'de.
--  Yetkilendirme iki katmanda: (1) RLS politikaları, (2) kolon grant'ları.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 0) Tipler
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('student', 'parent', 'teacher', 'coach', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.topic_status as enum ('not_started', 'in_progress', 'completed', 'needs_review');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.note_audience as enum ('staff', 'student', 'parent', 'everyone');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 1) Referans verisi: dersler
--    weight  = LGS puan ağırlığı (Türkçe/Mat/Fen 4, diğerleri 1)
--    Toplam ağırlıklı soru = 20*4 + 20*4 + 20*4 + 10 + 10 + 10 = 270
-- ---------------------------------------------------------------------------
create table if not exists public.subjects (
  code           text primary key,
  name           text not null,
  question_count smallint not null check (question_count > 0),
  weight         numeric(3,1) not null default 1 check (weight > 0),
  sort_order     smallint not null default 0
);

insert into public.subjects (code, name, question_count, weight, sort_order) values
  ('turkce',    'Türkçe',                              20, 4, 1),
  ('matematik', 'Matematik',                           20, 4, 2),
  ('fen',       'Fen Bilimleri',                       20, 4, 3),
  ('inkilap',   'T.C. İnkılap Tarihi ve Atatürkçülük', 10, 1, 4),
  ('din',       'Din Kültürü ve Ahlak Bilgisi',        10, 1, 5),
  ('ingilizce', 'Yabancı Dil (İngilizce)',             10, 1, 6)
on conflict (code) do update
  set name = excluded.name,
      question_count = excluded.question_count,
      weight = excluded.weight,
      sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- 2) Referans verisi: 8. sınıf konuları
-- ---------------------------------------------------------------------------
create table if not exists public.topics (
  id           serial primary key,
  subject_code text not null references public.subjects(code) on delete cascade,
  name         text not null,
  sort_order   smallint not null default 0,
  unique (subject_code, name)
);

insert into public.topics (subject_code, name, sort_order) values
  ('turkce', 'Sözcükte Anlam', 1),
  ('turkce', 'Cümlede Anlam', 2),
  ('turkce', 'Paragraf', 3),
  ('turkce', 'Fiilimsiler', 4),
  ('turkce', 'Cümlenin Ögeleri', 5),
  ('turkce', 'Fiil Çatısı', 6),
  ('turkce', 'Cümle Çeşitleri', 7),
  ('turkce', 'Anlatım Bozuklukları', 8),
  ('turkce', 'Yazım Kuralları', 9),
  ('turkce', 'Noktalama İşaretleri', 10),
  ('turkce', 'Söz Sanatları', 11),
  ('turkce', 'Metin Türleri', 12),
  ('turkce', 'Deyim ve Atasözleri', 13),
  ('turkce', 'Görsel ve Grafik Okuma', 14),

  ('matematik', 'Çarpanlar ve Katlar (EBOB-EKOK)', 1),
  ('matematik', 'Üslü İfadeler', 2),
  ('matematik', 'Kareköklü İfadeler', 3),
  ('matematik', 'Veri Analizi', 4),
  ('matematik', 'Basit Olayların Olma Olasılığı', 5),
  ('matematik', 'Cebirsel İfadeler ve Özdeşlikler', 6),
  ('matematik', 'Doğrusal Denklemler', 7),
  ('matematik', 'Eşitsizlikler', 8),
  ('matematik', 'Üçgenler (Eşlik ve Benzerlik)', 9),
  ('matematik', 'Dönüşüm Geometrisi', 10),
  ('matematik', 'Geometrik Cisimler', 11),

  ('fen', 'Mevsimler ve İklim', 1),
  ('fen', 'DNA ve Genetik Kod', 2),
  ('fen', 'Basınç', 3),
  ('fen', 'Madde ve Endüstri', 4),
  ('fen', 'Basit Makineler', 5),
  ('fen', 'Enerji Dönüşümleri ve Çevre Bilimi', 6),
  ('fen', 'Elektrik Yükleri ve Elektrik Enerjisi', 7),

  ('inkilap', 'Bir Kahraman Doğuyor', 1),
  ('inkilap', 'Millî Uyanış', 2),
  ('inkilap', 'Millî Bir Destan: Ya İstiklal Ya Ölüm', 3),
  ('inkilap', 'Atatürkçülük ve Çağdaşlaşan Türkiye', 4),
  ('inkilap', 'Demokratikleşme Çabaları', 5),
  ('inkilap', 'Atatürk Dönemi Türk Dış Politikası', 6),
  ('inkilap', 'Atatürk''ün Ölümü Sonrası Türkiye', 7),

  ('din', 'Kader ve Kaza', 1),
  ('din', 'Zekât, Sadaka ve Hac', 2),
  ('din', 'Din ve Hayat', 3),
  ('din', 'Hz. Muhammed''in Örnekliği', 4),
  ('din', 'Kur''an-ı Kerim ve Özellikleri', 5),

  ('ingilizce', 'Friendship', 1),
  ('ingilizce', 'Teen Life', 2),
  ('ingilizce', 'In the Kitchen', 3),
  ('ingilizce', 'On the Phone', 4),
  ('ingilizce', 'The Internet', 5),
  ('ingilizce', 'Adventures', 6),
  ('ingilizce', 'Tourism', 7),
  ('ingilizce', 'Chores', 8),
  ('ingilizce', 'Science', 9),
  ('ingilizce', 'Natural Forces', 10)
on conflict (subject_code, name) do nothing;

-- ---------------------------------------------------------------------------
-- 3) Profiller (auth.users'a 1-1)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       public.user_role not null default 'student',
  full_name  text not null default '',
  phone      text,
  avatar_url text,
  subject_code text references public.subjects(code),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4) Öğrenciler
--    profile_id        → öğrencinin kendi hesabı (opsiyonel)
--    parent_profile_id → velinin hesabı
--    coach_profile_id  → koç/öğretmenin hesabı (veri girişi yetkisi)
-- ---------------------------------------------------------------------------
create table if not exists public.students (
  id                 uuid primary key default gen_random_uuid(),
  full_name          text not null,
  school             text,
  grade              smallint not null default 8 check (grade between 5 and 12),
  target_school      text,
  profile_id         uuid unique references public.profiles(id) on delete set null,
  parent_profile_id  uuid references public.profiles(id) on delete set null,
  coach_profile_id   uuid references public.profiles(id) on delete set null,
  parent_invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  student_invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  viewer_code        text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  exam_year          smallint,
  is_active          boolean not null default true,
  created_by         uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4b) Eğitim ekibi (bir öğrenciye birden fazla öğretmen/koç)
--     is_owner: öğrenciyi oluşturan/atayan eğitimci
-- ---------------------------------------------------------------------------
create table if not exists public.student_teachers (
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  is_owner   boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (student_id, teacher_id)
);

-- ---------------------------------------------------------------------------
-- 4c) Kod ile görüntüleme: hangi cihaz hangi öğrenciyi görüyor
-- ---------------------------------------------------------------------------
create table if not exists public.viewer_access (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (user_id, student_id)
);

-- Yanlış kod deneme sayacı
create table if not exists public.code_attempts (
  key          text primary key,
  attempts     integer not null default 0,
  first_at     timestamptz not null default now(),
  locked_until timestamptz
);

-- Eğitimci davetleri
create table if not exists public.teacher_invites (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique
             default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  role       public.user_role not null default 'teacher'
             check (role in ('teacher', 'coach')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by    uuid references public.profiles(id) on delete set null,
  used_at    timestamptz,
  subject_code text references public.subjects(code)
);

-- ---------------------------------------------------------------------------
-- 5) Deneme sınavları + ders bazlı sonuçlar
--    LGS'de 3 yanlış 1 doğruyu götürür:  net = doğru - yanlış/3
--    (Önceki tasarımdaki /4 formülü LGS için yanlıştı, düzeltildi.)
-- ---------------------------------------------------------------------------
create table if not exists public.exams (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.students(id) on delete cascade,
  exam_date       date not null default current_date,
  publisher       text,
  exam_type       text not null default 'deneme'
                  check (exam_type in ('deneme', 'bursluluk', 'tarama', 'diger')),
  name            text,
  total_net       numeric(6,2) not null default 0,
  weighted_net    numeric(7,2) not null default 0,
  estimated_score numeric(6,2) not null default 0,
  notes           text,
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.exam_results (
  exam_id      uuid not null references public.exams(id) on delete cascade,
  subject_code text not null references public.subjects(code) on delete cascade,
  correct      smallint not null default 0 check (correct >= 0),
  wrong        smallint not null default 0 check (wrong >= 0),
  blank        smallint not null default 0 check (blank >= 0),
  net          numeric(5,2) generated always as (((correct - wrong / 3.0))::numeric(5,2)) stored,
  primary key (exam_id, subject_code)
);

-- ---------------------------------------------------------------------------
-- 6) Konu takibi
-- ---------------------------------------------------------------------------
create table if not exists public.student_topics (
  student_id uuid not null references public.students(id) on delete cascade,
  topic_id   integer not null references public.topics(id) on delete cascade,
  status     public.topic_status not null default 'not_started',
  updated_at timestamptz not null default now(),
  primary key (student_id, topic_id)
);

-- ---------------------------------------------------------------------------
-- 7) Günlük soru çözümü kaydı
-- ---------------------------------------------------------------------------
create table if not exists public.study_logs (
  id             uuid primary key default gen_random_uuid(),
  student_id     uuid not null references public.students(id) on delete cascade,
  log_date       date not null default current_date,
  question_count integer not null default 0 check (question_count >= 0),
  study_minutes  integer not null default 0 check (study_minutes >= 0),
  note           text,
  created_by     uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (student_id, log_date)
);

-- ---------------------------------------------------------------------------
-- 8) Notlar (görünürlük kapsamlı)
-- ---------------------------------------------------------------------------
create table if not exists public.notes (
  id         uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  author_id  uuid default auth.uid() references public.profiles(id) on delete set null,
  audience   public.note_audience not null default 'staff',
  content    text not null check (length(trim(content)) > 0),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 9) Hedefler (öğrenci başına tek aktif hedef)
-- ---------------------------------------------------------------------------
create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students(id) on delete cascade,
  target_net    numeric(6,2),
  target_score  numeric(6,2) check (target_score between 100 and 500),
  target_school text,
  deadline      date,
  is_active     boolean not null default true,
  created_by    uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

create unique index if not exists goals_one_active_per_student
  on public.goals (student_id) where is_active;

-- ---------------------------------------------------------------------------
-- 9b) Ödev ve soru hedefi (öğretmen/koç girer)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 10) İndeksler
-- ---------------------------------------------------------------------------
create index if not exists exams_student_date_idx on public.exams (student_id, exam_date desc);
create index if not exists exam_results_exam_idx on public.exam_results (exam_id);
create index if not exists student_topics_student_idx on public.student_topics (student_id);
create index if not exists notes_student_idx on public.notes (student_id, created_at desc);
create index if not exists study_logs_student_idx on public.study_logs (student_id, log_date desc);
create index if not exists students_coach_idx on public.students (coach_profile_id);
create index if not exists students_parent_idx on public.students (parent_profile_id);
create index if not exists students_profile_idx on public.students (profile_id);
create index if not exists student_teachers_teacher_idx on public.student_teachers (teacher_id);
create index if not exists assignments_student_idx on public.assignments (student_id, created_at desc);
create index if not exists assignments_subject_idx on public.assignments (subject_code);
create index if not exists profiles_subject_idx on public.profiles (subject_code);
create index if not exists viewer_access_student_idx on public.viewer_access (student_id);
create index if not exists viewer_access_user_idx on public.viewer_access (user_id);
create index if not exists teacher_invites_code_idx on public.teacher_invites (code);
create index if not exists teacher_invites_created_idx on public.teacher_invites (created_at desc);

-- ---------------------------------------------------------------------------
-- 11) Yardımcı fonksiyonlar
--     Hepsi SECURITY DEFINER: RLS'i atlayarak politika içinde güvenli okuma yapar.
--     search_path sabitlenir (fonksiyon enjeksiyonuna karşı).
-- ---------------------------------------------------------------------------
create or replace function public.my_role() returns public.user_role
language sql stable security definer set search_path = public, pg_temp as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.role in ('teacher', 'coach', 'admin')
  );
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$$;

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

-- Bu öğretmen bu öğrencide bu branşta işlem yapabilir mi?
create or replace function public.can_teach_subject(s_id uuid, p_subject text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.my_role() = 'teacher'
     and public.my_subject() is not null
     and public.my_subject() = p_subject
     and public.is_student_teacher(s_id);
$$;

-- Yazma yetkisi: YALNIZCA admin ve o öğrencinin koçu
create or replace function public.can_edit_student(s_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.can_manage_student(s_id);
$$;

-- Öğrenci/velinin iletişimde olduğu kişilerin profil id'leri
create or replace function public.related_profile_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select s.coach_profile_id from public.students s
   where (s.profile_id = auth.uid() or s.parent_profile_id = auth.uid())
     and s.coach_profile_id is not null
  union
  select s.profile_id from public.students s
   where (s.parent_profile_id = auth.uid() or s.coach_profile_id = auth.uid())
     and s.profile_id is not null
  union
  select s.parent_profile_id from public.students s
   where (s.profile_id = auth.uid() or s.coach_profile_id = auth.uid())
     and s.parent_profile_id is not null;
$$;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 12) Deneme toplamlarını otomatik hesapla
--     total_net      = Σ net
--     weighted_net   = Σ net × ağırlık
--     estimated_score= 100 + 400 × (weighted_net / 270)   (tahmini, 100-500)
-- ---------------------------------------------------------------------------
create or replace function public.recalc_exam_totals() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_exam uuid := coalesce(new.exam_id, old.exam_id);
  v_total numeric(6,2);
  v_weighted numeric(7,2);
begin
  select coalesce(sum(r.net), 0), coalesce(sum(r.net * s.weight), 0)
    into v_total, v_weighted
    from public.exam_results r
    join public.subjects s on s.code = r.subject_code
   where r.exam_id = v_exam;

  update public.exams e
     set total_net = v_total,
         weighted_net = v_weighted,
         estimated_score = round(100 + 400 * (greatest(v_weighted, 0) / 270.0), 2)
   where e.id = v_exam;

  return null;
end $$;

drop trigger if exists exam_results_recalc on public.exam_results;
create trigger exam_results_recalc
  after insert or update or delete on public.exam_results
  for each row execute function public.recalc_exam_totals();

drop trigger if exists students_touch on public.students;
create trigger students_touch before update on public.students
  for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists exams_touch on public.exams;
create trigger exams_touch before update on public.exams
  for each row execute function public.touch_updated_at();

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

drop trigger if exists assignments_touch on public.assignments;
create trigger assignments_touch before update on public.assignments
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 13) Yeni kullanıcı → profil
--     GÜVENLİK: kayıt sırasında istemciden gelen role alanına GÜVENİLMEZ.
--     Yalnızca 'student' veya 'parent' kabul edilir; teacher/coach/admin
--     rolleri yalnızca yönetici tarafından verilebilir (SQL veya admin paneli).
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_role public.user_role;
begin
  v_role := case
    when new.raw_user_meta_data->>'role' = 'parent' then 'parent'::public.user_role
    when new.raw_user_meta_data->>'role' = 'student' then 'student'::public.user_role
    else 'student'::public.user_role
  end;

  insert into public.profiles (id, role, full_name)
  values (new.id, v_role, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 14) Davet kodu ile bağlanma (RPC)
--     Veli kodu girer → students.parent_profile_id = auth.uid()
--     Öğrenci kodu girer → students.profile_id = auth.uid()
-- ---------------------------------------------------------------------------
create or replace function public.link_parent_by_code(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;

  update public.students s
     set parent_profile_id = auth.uid()
   where s.parent_invite_code = upper(trim(p_code))
     and s.parent_profile_id is null
     and s.is_active
  returning s.id into v_id;

  if v_id is null then raise exception 'invalid_code'; end if;
  return v_id;
end $$;

create or replace function public.link_student_by_code(p_code text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;

  update public.students s
     set profile_id = auth.uid()
   where s.student_invite_code = upper(trim(p_code))
     and s.profile_id is null
     and s.is_active
  returning s.id into v_id;

  if v_id is null then raise exception 'invalid_code'; end if;
  return v_id;
end $$;

revoke all on function public.link_parent_by_code(text) from public, anon;
revoke all on function public.link_student_by_code(text) from public, anon;
grant execute on function public.link_parent_by_code(text) to authenticated;
grant execute on function public.link_student_by_code(text) to authenticated;

create or replace function public.redeem_student_code(p_code text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_student uuid;
  v_key     text;
  v_locked  timestamptz;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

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

revoke all on function public.redeem_student_code(text) from public, anon;
revoke all on function public.rotate_viewer_code(uuid) from public, anon;
grant execute on function public.redeem_student_code(text) to authenticated;
grant execute on function public.rotate_viewer_code(uuid) to authenticated;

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

revoke all on function public.create_teacher_invite(text, text) from public, anon;
revoke all on function public.redeem_teacher_invite(text) from public, anon;
grant execute on function public.create_teacher_invite(text, text) to authenticated;
grant execute on function public.redeem_teacher_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 14b) Denemeyi tek işlemde kaydet / düzenle (exam + ders sonuçları atomik)
--      p_exam_id null → yeni kayıt, dolu → güncelleme.
-- ---------------------------------------------------------------------------
drop function if exists public.save_exam(uuid, date, text, text, text, text, jsonb);

create or replace function public.save_exam(
  p_student   uuid,
  p_exam_date date,
  p_publisher text,
  p_exam_type text,
  p_name      text,
  p_notes     text,
  p_results   jsonb,
  p_exam_id   uuid default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if not public.can_edit_student(p_student) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if coalesce(p_exam_type, 'deneme') not in ('deneme', 'bursluluk', 'tarama', 'diger') then
    raise exception 'invalid_exam_type' using errcode = '22023';
  end if;

  if p_exam_id is null then
    -- Yeni deneme
    insert into public.exams (student_id, exam_date, publisher, exam_type, name, notes, created_by)
    values (
      p_student,
      coalesce(p_exam_date, current_date),
      nullif(trim(coalesce(p_publisher, '')), ''),
      coalesce(p_exam_type, 'deneme'),
      nullif(trim(coalesce(p_name, '')), ''),
      nullif(trim(coalesce(p_notes, '')), ''),
      auth.uid()
    )
    returning id into v_id;
  else
    -- Var olan denemeyi güncelle; deneme gerçekten bu öğrenciye mi ait?
    update public.exams e
       set exam_date = coalesce(p_exam_date, e.exam_date),
           publisher = nullif(trim(coalesce(p_publisher, '')), ''),
           exam_type = coalesce(p_exam_type, 'deneme'),
           name      = nullif(trim(coalesce(p_name, '')), ''),
           notes     = nullif(trim(coalesce(p_notes, '')), '')
     where e.id = p_exam_id
       and e.student_id = p_student
    returning e.id into v_id;

    if v_id is null then
      raise exception 'exam_not_found' using errcode = 'P0002';
    end if;

    delete from public.exam_results where exam_id = v_id;
  end if;

  insert into public.exam_results (exam_id, subject_code, correct, wrong, blank)
  select
    v_id,
    r->>'subject_code',
    coalesce(nullif(r->>'correct', '')::smallint, 0),
    coalesce(nullif(r->>'wrong', '')::smallint, 0),
    coalesce(nullif(r->>'blank', '')::smallint, 0)
  from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) r
  where r->>'subject_code' is not null;

  if exists (
    select 1
      from public.exam_results r
      join public.subjects s on s.code = r.subject_code
     where r.exam_id = v_id
       and (r.correct + r.wrong + r.blank) > s.question_count
  ) then
    raise exception 'too_many_questions' using errcode = '22023';
  end if;

  return v_id;
end $$;

revoke all on function public.save_exam(uuid, date, text, text, text, text, jsonb, uuid) from public, anon;
grant execute on function public.save_exam(uuid, date, text, text, text, text, jsonb, uuid) to authenticated;


-- ---------------------------------------------------------------------------
-- 15) RLS — satır düzeyi güvenlik
-- ---------------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.students       enable row level security;
alter table public.subjects       enable row level security;
alter table public.topics         enable row level security;
alter table public.exams          enable row level security;
alter table public.exam_results   enable row level security;
alter table public.student_topics enable row level security;
alter table public.study_logs     enable row level security;
alter table public.notes          enable row level security;
alter table public.goals          enable row level security;
alter table public.student_teachers enable row level security;
alter table public.viewer_access    enable row level security;
alter table public.code_attempts    enable row level security;
alter table public.teacher_invites  enable row level security;

-- profiles ------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.is_staff()
    or id in (select public.related_profile_ids())
  );

-- Tetikleyici çalışmadıysa kullanıcı kendi profilini oluşturabilir;
-- yalnızca student/parent rolüyle (yetki yükseltme engeli).
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated
  with check (id = auth.uid() and role in ('student', 'parent'));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = public.my_role());

-- students ------------------------------------------------------------------
drop policy if exists students_select on public.students;
create policy students_select on public.students
  for select to authenticated
  using (public.can_view_student(id));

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

-- student_teachers -----------------------------------------------------------
drop policy if exists student_teachers_select on public.student_teachers;
create policy student_teachers_select on public.student_teachers
  for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists student_teachers_insert on public.student_teachers;
create policy student_teachers_insert on public.student_teachers
  for insert to authenticated
  with check (public.is_admin() or public.is_student_owner(student_id));

drop policy if exists teacher_invites_select on public.teacher_invites;
create policy teacher_invites_select on public.teacher_invites
  for select to authenticated
  using (public.is_staff());

drop policy if exists viewer_access_select on public.viewer_access;
create policy viewer_access_select on public.viewer_access
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists student_teachers_delete on public.student_teachers;
create policy student_teachers_delete on public.student_teachers
  for delete to authenticated
  using (
    public.is_admin()
    or (public.is_student_owner(student_id) and teacher_id <> auth.uid())
    or (teacher_id = auth.uid() and not is_owner)
  );

drop policy if exists students_delete on public.students;
create policy students_delete on public.students
  for delete to authenticated
  using (public.is_admin());

-- referans tablolar: herkes okur, kimse yazmaz ------------------------------
drop policy if exists subjects_select on public.subjects;
create policy subjects_select on public.subjects
  for select to authenticated using (true);

drop policy if exists topics_select on public.topics;
create policy topics_select on public.topics
  for select to authenticated using (true);

-- exams ---------------------------------------------------------------------
drop policy if exists exams_select on public.exams;
create policy exams_select on public.exams
  for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists exams_write on public.exams;
create policy exams_write on public.exams
  for insert to authenticated
  with check (public.can_edit_student(student_id));

drop policy if exists exams_update on public.exams;
create policy exams_update on public.exams
  for update to authenticated
  using (public.can_edit_student(student_id))
  with check (public.can_edit_student(student_id));

drop policy if exists exams_delete on public.exams;
create policy exams_delete on public.exams
  for delete to authenticated
  using (public.can_edit_student(student_id));

-- exam_results --------------------------------------------------------------
drop policy if exists exam_results_select on public.exam_results;
create policy exam_results_select on public.exam_results
  for select to authenticated
  using (exists (
    select 1 from public.exams e
     where e.id = exam_results.exam_id and public.can_view_student(e.student_id)
  ));

drop policy if exists exam_results_insert on public.exam_results;
create policy exam_results_insert on public.exam_results
  for insert to authenticated
  with check (exists (
    select 1 from public.exams e
     where e.id = exam_results.exam_id and public.can_edit_student(e.student_id)
  ));

drop policy if exists exam_results_update on public.exam_results;
create policy exam_results_update on public.exam_results
  for update to authenticated
  using (exists (
    select 1 from public.exams e
     where e.id = exam_results.exam_id and public.can_edit_student(e.student_id)
  ))
  with check (exists (
    select 1 from public.exams e
     where e.id = exam_results.exam_id and public.can_edit_student(e.student_id)
  ));

drop policy if exists exam_results_delete on public.exam_results;
create policy exam_results_delete on public.exam_results
  for delete to authenticated
  using (exists (
    select 1 from public.exams e
     where e.id = exam_results.exam_id and public.can_edit_student(e.student_id)
  ));

-- student_topics ------------------------------------------------------------
drop policy if exists student_topics_select on public.student_topics;
create policy student_topics_select on public.student_topics
  for select to authenticated
  using (public.can_view_student(student_id));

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

-- study_logs ----------------------------------------------------------------
drop policy if exists study_logs_select on public.study_logs;
create policy study_logs_select on public.study_logs
  for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists study_logs_write on public.study_logs;
create policy study_logs_write on public.study_logs
  for insert to authenticated
  with check (public.can_edit_student(student_id));

drop policy if exists study_logs_update on public.study_logs;
create policy study_logs_update on public.study_logs
  for update to authenticated
  using (public.can_edit_student(student_id))
  with check (public.can_edit_student(student_id));

drop policy if exists study_logs_delete on public.study_logs;
create policy study_logs_delete on public.study_logs
  for delete to authenticated
  using (public.can_edit_student(student_id));

-- notes ---------------------------------------------------------------------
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

drop policy if exists notes_insert on public.notes;
create policy notes_insert on public.notes
  for insert to authenticated
  with check (public.can_edit_student(student_id) and author_id = auth.uid());

drop policy if exists notes_delete on public.notes;
create policy notes_delete on public.notes
  for delete to authenticated
  using (public.can_edit_student(student_id));

-- goals ---------------------------------------------------------------------
drop policy if exists goals_select on public.goals;
create policy goals_select on public.goals
  for select to authenticated
  using (public.can_view_student(student_id));

drop policy if exists goals_insert on public.goals;
create policy goals_insert on public.goals
  for insert to authenticated
  with check (public.can_edit_student(student_id));

drop policy if exists goals_update on public.goals;
create policy goals_update on public.goals
  for update to authenticated
  using (public.can_edit_student(student_id))
  with check (public.can_edit_student(student_id));

drop policy if exists goals_delete on public.goals;
create policy goals_delete on public.goals
  for delete to authenticated
  using (public.can_edit_student(student_id));

-- assignments ---------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 16) Grant'lar
--     RLS tek başına yetmez: tablo/kolon yetkileri de daraltılır.
--     anon rolüne hiçbir tablo yetkisi verilmez.
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;

grant select, insert, update, delete on
  public.students, public.exams, public.exam_results, public.student_topics,
  public.study_logs, public.notes, public.goals
  to authenticated;

grant select, insert, delete on public.student_teachers to authenticated;
grant select on public.viewer_access to authenticated;
grant select, insert, update, delete on public.assignments to authenticated;
revoke all on public.assignments from anon;

grant select on public.teacher_invites to authenticated;
revoke insert, update, delete on public.teacher_invites from authenticated;
revoke all on public.teacher_invites from anon;
revoke all on public.viewer_access from anon;
revoke all on public.code_attempts from authenticated, anon;

grant select on public.subjects, public.topics to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;

-- profiles: rol sütunu istemciden DEĞİŞTİRİLEMEZ (yetki yükseltme koruması)
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

revoke all on public.student_teachers from anon;
revoke all on public.subjects, public.topics from anon;
revoke all on public.profiles, public.students, public.exams, public.exam_results,
  public.student_topics, public.study_logs, public.notes, public.goals from anon;

-- topics id sequence (yalnızca seed için gerekli, istemci kullanmaz)
revoke all on sequence public.topics_id_seq from authenticated, anon;

-- ---------------------------------------------------------------------------
-- 17) Doğrulama (kurulum sonrası kontrol)
-- ---------------------------------------------------------------------------
-- select public.is_staff();                -- giriş yapmış kullanıcı için
-- select count(*) from public.subjects;    -- 6 beklenir
-- select count(*) from public.topics;      -- 54 beklenir
-- select tablename, rowsecurity from pg_tables where schemaname='public';
