-- Samen: storage for sync, in your own Supabase project.
--
-- Run once: Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
-- The last result row shows your SYNC CODE. Copy it; it is shown only once (run select samen_rotate_code(); for a new one).
--
-- How it is protected: the tables are locked (row level security on, no policies, no grants), so the public
-- "publishable" key alone can read nothing. The app goes through the functions below, and every call must carry the
-- sync code, which is stored only as a SHA-256 hash. Running this file again keeps your data and your code.

create table if not exists public.samen_files (
  path text primary key,
  content text not null,
  size integer not null,
  modified timestamptz not null default clock_timestamp()
);

create table if not exists public.samen_config (
  id boolean primary key default true check (id),
  code_hash text not null
);

alter table public.samen_files enable row level security;
alter table public.samen_config enable row level security;
revoke all on public.samen_files from public, anon, authenticated;
revoke all on public.samen_config from public, anon, authenticated;

-- Paths look like profiles/<id>/events/<device>/000001.jsonl: no "..", no leading slash, at most 8 parts.
create or replace function public.samen_check_(p_code text, p_path text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  expected text;
begin
  select code_hash into expected from samen_config where id;
  if expected is null then
    raise exception 'samen:not-set-up';
  end if;
  if p_code is null or encode(sha256(convert_to(upper(p_code), 'UTF8')), 'hex') <> expected then
    raise exception 'samen:unauthorized';
  end if;
  if p_path is not null and (p_path !~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+){0,7}$' or p_path like '%..%') then
    raise exception 'samen:invalid-path';
  end if;
end $$;

create or replace function public.samen_describe_(f public.samen_files) returns jsonb
language sql immutable as $$
  select jsonb_build_object('path', f.path, 'size', f.size, 'modified', floor(extract(epoch from f.modified) * 1000)::bigint)
$$;

create or replace function public.samen_ping(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform samen_check_(p_code);
  return jsonb_build_object('ok', true, 'folderName', 'Supabase', 'serverTime', floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
end $$;

create or replace function public.samen_list(p_code text, p_prefix text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  clean text := regexp_replace(coalesce(p_prefix, ''), '/$', '');
begin
  perform samen_check_(p_code, nullif(clean, ''));
  return coalesce(
    (select jsonb_agg(samen_describe_(f) order by f.path) from samen_files f
      where clean = '' or f.path like replace(replace(clean, '_', '\_'), '%', '\%') || '/%'),
    '[]'::jsonb);
end $$;

create or replace function public.samen_read_many(p_code text, p_paths text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  out jsonb := '{}'::jsonb;
  p text;
begin
  perform samen_check_(p_code);
  if coalesce(array_length(p_paths, 1), 0) > 200 then
    raise exception 'samen:too-many-paths';
  end if;
  foreach p in array coalesce(p_paths, '{}') loop
    perform samen_check_(p_code, p);
    out := out || jsonb_build_object(p, (select content from samen_files where path = p));
  end loop;
  return out;
end $$;

create or replace function public.samen_write(p_code text, p_path text, p_content text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f samen_files;
begin
  perform samen_check_(p_code, p_path);
  if p_content is null or length(p_content) > 20 * 1024 * 1024 then
    raise exception 'samen:too-large';
  end if;
  insert into samen_files as t (path, content, size, modified)
    values (p_path, p_content, octet_length(p_content), clock_timestamp())
    on conflict (path) do update set content = excluded.content, size = excluded.size, modified = excluded.modified
    returning t.* into f;
  return samen_describe_(f);
end $$;

create or replace function public.samen_trash(p_code text, p_path text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform samen_check_(p_code, p_path);
  delete from samen_files where path = p_path;
  return jsonb_build_object('ok', true);
end $$;

-- A new sync code; every computer must pair again. Run it in the SQL editor, never from the app.
create or replace function public.samen_rotate_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  code text := upper(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''));
begin
  code := substr(translate(code, '0O1I', 'WXYZ'), 1, 32);
  insert into samen_config (id, code_hash) values (true, encode(sha256(convert_to(code, 'UTF8')), 'hex'))
    on conflict (id) do update set code_hash = excluded.code_hash;
  return code;
end $$;

-- Only the app's functions may be called with the public key; the helpers and rotate stay private.
revoke execute on function public.samen_check_(text, text) from public, anon, authenticated;
revoke execute on function public.samen_describe_(public.samen_files) from public, anon, authenticated;
revoke execute on function public.samen_rotate_code() from public, anon, authenticated;
grant execute on function public.samen_ping(text) to anon;
grant execute on function public.samen_list(text, text) to anon;
grant execute on function public.samen_read_many(text, text[]) to anon;
grant execute on function public.samen_write(text, text, text) to anon;
grant execute on function public.samen_trash(text, text) to anon;

-- First run: create the sync code and show it. Later runs: keep the existing code.
select case when exists (select 1 from public.samen_config)
  then 'Already set up. Your sync code is unchanged (run: select samen_rotate_code(); to get a new one).'
  else 'SYNC CODE: ' || public.samen_rotate_code()
end as result;
