-- 2026-11-30 업데이트: 📍 현장 인증 칸 + 실명 입장
-- 이미 schema.sql 을 돌린 프로젝트에서, SQL Editor 에 이 파일 전체를 붙여 넣고 Run.
-- 여러 번 실행해도 된다.

alter table public.messages add column if not exists verified boolean not null default false;
alter table public.members add column if not exists name text check (char_length(name) between 1 and 20);
alter table public.messages add column if not exists name text;

-- 입장 코드가 맞으면 멤버로 넣고 이름을 저장한다. 틀리면 false.
drop function if exists public.join_room(text);
create or replace function public.join_room(code text, name text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare n text := nullif(btrim(name), '');
begin
  if auth.uid() is null then
    return false;
  end if;
  if not exists (select 1 from settings where key = 'join_code' and value = code) then
    perform pg_sleep(1);  -- 코드 맞히기 시도를 느리게
    return false;
  end if;
  insert into members (uid, name) values (auth.uid(), left(n, 20))
    on conflict (uid) do update set name = coalesce(excluded.name, members.name);
  return true;
end $$;

revoke all on function public.join_room(text, text) from public, anon;
grant execute on function public.join_room(text, text) to authenticated;

-- 이미 멤버인 사람이 이름을 넣거나 바꿀 때
create or replace function public.set_name(name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n text := left(nullif(btrim(name), ''), 20);
begin
  if n is null then return false; end if;
  update members set name = n where uid = auth.uid();
  return found;
end $$;

revoke all on function public.set_name(text) from public, anon;
grant execute on function public.set_name(text) to authenticated;

-- 같은 사람은 3초에 한 번. 시각은 서버 시계로 고정. 이름은 members 에서 가져오고, 없으면 거부.
create or replace function public.messages_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_at := now();
  new.name := (select m.name from members m where m.uid = new.uid);
  if new.name is null then
    raise exception 'name_required' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from messages
    where uid = new.uid and created_at > now() - interval '3 seconds'
  ) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists messages_guard on public.messages;
create trigger messages_guard before insert on public.messages
  for each row execute function public.messages_guard();
