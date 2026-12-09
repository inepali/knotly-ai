-- Fix: the quotes/messages guard triggers read NEW.sender in the same IF as tg_table_name. On
-- quotes, NEW has no sender column, so PL/pgSQL raised 42703 and every estimate insert failed
-- (since 20261206130000_phased_launch.sql). Check sender only for messages.
-- guard_thread_category_changed was fixed on knotly.net on 2026-12-09 (same body as here).

create or replace function guard_vendor_can_connect() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
begin
  if tg_table_name = 'messages' then
    if new.sender not in ('vendor', 'vendor_agent') then
      return new;
    end if;
  end if;
  select vendor_id into v from threads where id = new.thread_id;
  if v is not null and not vendor_can_connect(v) then
    raise exception 'Finish verification to answer couples.' using errcode = 'KN403';
  end if;
  return new;
end $$;
revoke execute on function guard_vendor_can_connect() from public, anon, authenticated;

create or replace function guard_thread_category_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'messages' then
    if new.sender not in ('vendor', 'vendor_agent') then
      return new;
    end if;
  end if;
  if exists (select 1 from threads where id = new.thread_id and status = 'category_changed') then
    raise exception 'You changed your category, so you can''t respond to this lead.' using errcode = 'KN403';
  end if;
  return new;
end $$;
revoke execute on function guard_thread_category_changed() from public, anon, authenticated;
