-- ============================================================================
--  2026-12-06 — Deneme düzenleme desteği
--  Supabase → SQL Editor → bu dosyanın TAMAMINI çalıştırın.
--  Tam şemayı yeniden çalıştırmanıza gerek yok.
--
--  Değişiklik: save_exam'e p_exam_id eklendi.
--    p_exam_id NULL  → yeni deneme (eski davranış)
--    p_exam_id dolu  → deneme güncellenir, ders sonuçları yeniden yazılır
--  Fonksiyon atomik çalışır: hata olursa eski kayıt olduğu gibi kalır.
-- ============================================================================

-- Eski 7 parametreli sürümü kaldır (imza değiştiği için üzerine yazılmaz)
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

grant execute on function public.save_exam(uuid, date, text, text, text, text, jsonb, uuid) to authenticated;

-- Doğrulama: imza tek olmalı (1 satır)
-- select p.proname, pg_get_function_identity_arguments(p.oid)
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.proname = 'save_exam';
