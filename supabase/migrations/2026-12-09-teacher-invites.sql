-- ============================================================================
--  2026-12-09 — Eğitimci daveti (koç, öğretmen hesabı davet edebilsin)
--  Supabase → SQL Editor → bu dosyanın TAMAMINI çalıştırın.
--
--  Neden davet? Tarayıcıdan başkası adına hesap açmak Supabase'in
--  service_role anahtarını gerektirir; o anahtar istemciye konmaz.
--  Bunun yerine eğitimci kendi şifresini belirler, davet koduyla rol alır:
--    koç davet oluşturur → kodu eğitimciye iletir → eğitimci kayıt olur
--    → davet kodu onu teacher/coach rolüne yükseltir.
-- ============================================================================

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
  used_at    timestamptz
);

create index if not exists teacher_invites_code_idx on public.teacher_invites (code);
create index if not exists teacher_invites_created_idx on public.teacher_invites (created_at desc);

-- Davet oluştur (yalnızca eğitimciler) -------------------------------------
create or replace function public.create_teacher_invite(p_role text default 'teacher')
returns text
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

  insert into public.teacher_invites (role, created_by)
  values (v_role, auth.uid())
  returning code into v_code;

  return v_code;
end $$;

-- Davet kodunu kullan (yeni kayıt olan eğitimci) ---------------------------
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

  update public.profiles set role = v_inv.role where id = auth.uid();
  update public.teacher_invites
     set used_by = auth.uid(), used_at = now()
   where id = v_inv.id;

  return v_inv.role::text;
end $$;

-- RLS: eğitimciler davetleri görebilir, yazma yalnızca RPC ile -------------
alter table public.teacher_invites enable row level security;

drop policy if exists teacher_invites_select on public.teacher_invites;
create policy teacher_invites_select on public.teacher_invites
  for select to authenticated
  using (public.is_staff());

grant select on public.teacher_invites to authenticated;
revoke insert, update, delete on public.teacher_invites from authenticated;
revoke all on public.teacher_invites from anon;

revoke all on function public.create_teacher_invite(text) from public, anon;
revoke all on function public.redeem_teacher_invite(text) from public, anon;
grant execute on function public.create_teacher_invite(text) to authenticated;
grant execute on function public.redeem_teacher_invite(text) to authenticated;

-- Doğrulama
-- select code, role, created_at, expires_at, used_at from public.teacher_invites order by created_at desc;
