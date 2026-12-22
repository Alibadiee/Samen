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

-- One row per connected computer. Each has its own access token (only its hash is stored), so one can be switched off
-- without touching the other.
create table if not exists public.samen_devices (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  label text not null,
  created timestamptz not null default clock_timestamp(),
  last_seen timestamptz not null default clock_timestamp()
);

-- One-time invitations to connect another computer: valid for 15 minutes, one use, dead after 10 wrong guesses.
create table if not exists public.samen_invites (
  id uuid primary key default gen_random_uuid(),
  link_hash text not null,
  words_hash text not null,
  expires timestamptz not null,
  failures integer not null default 0
);

alter table public.samen_devices enable row level security;
alter table public.samen_invites enable row level security;
revoke all on public.samen_devices from public, anon, authenticated;
revoke all on public.samen_invites from public, anon, authenticated;
alter table public.samen_files enable row level security;
alter table public.samen_config enable row level security;
revoke all on public.samen_files from public, anon, authenticated;
revoke all on public.samen_config from public, anon, authenticated;

create or replace function public.samen_hash_(p text) returns text
language sql immutable as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

-- p_code is the sync code or a connected computer's own token.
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
  if p_code is null or (samen_hash_(upper(p_code)) <> expected
      and not exists (select 1 from samen_devices where token_hash = samen_hash_(upper(p_code)))) then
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
declare
  dev uuid;
begin
  perform samen_check_(p_code);
  update samen_devices set last_seen = clock_timestamp() where token_hash = samen_hash_(upper(p_code)) returning id into dev;
  -- "device" is null when the computer still uses the shared sync code; the app then registers itself.
  return jsonb_build_object('ok', true, 'folderName', 'Supabase', 'device', dev, 'serverTime', floor(extract(epoch from clock_timestamp()) * 1000)::bigint);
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

-- Give this computer its own token. The app makes the token, so repeating the call after a lost answer is harmless.
create or replace function public.samen_add_device_(p_token text, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or p_token !~ '^[A-Z2-9]{32}$' then
    raise exception 'samen:invalid-token';
  end if;
  insert into samen_devices (token_hash, label)
    values (samen_hash_(p_token), coalesce(nullif(left(trim(p_label), 60), ''), 'Computer'))
    on conflict (token_hash) do nothing;
end $$;

create or replace function public.samen_register(p_code text, p_token text, p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform samen_check_(p_code);
  perform samen_add_device_(p_token, p_label);
  return jsonb_build_object('ok', true);
end $$;

-- Invite another computer. Returns a long secret for a link and a short code to type.
create or replace function public.samen_invite(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  words text[] := array['fiets','tulp','kaas','boot','brug','molen','regen','zon','wolk','strand','koffie','thee','appel','brood','taart','soep',
    'huis','deur','raam','tuin','straat','markt','trein','tram','kat','hond','vis','vogel','boek','brief','lamp','jas'];
  link text := upper(replace(gen_random_uuid()::text, '-', ''));
  r bytea := uuid_send(gen_random_uuid());
  short text;
  until_ timestamptz := clock_timestamp() + interval '15 minutes';
begin
  perform samen_check_(p_code);
  delete from samen_invites;
  -- Bytes 0 to 5 of a version 4 uuid are fully random.
  short := words[1 + get_byte(r, 0) % 32] || '-' || words[1 + get_byte(r, 1) % 32] || '-' ||
    lpad(((get_byte(r, 2) * 65536 + get_byte(r, 3) * 256 + get_byte(r, 4)) % 1000)::text, 3, '0');
  insert into samen_invites (link_hash, words_hash, expires) values (samen_hash_(link), samen_hash_(replace(short, '-', '')), until_);
  return jsonb_build_object('link', link, 'words', short, 'expires', floor(extract(epoch from until_) * 1000)::bigint);
end $$;

-- Use an invitation. Callable without a code, so failures are answered (not raised): raising would undo the failure count.
create or replace function public.samen_redeem(p_invite text, p_token text, p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  inv samen_invites;
  given text := coalesce(p_invite, '');
begin
  -- The same computer asking again after a lost answer.
  if exists (select 1 from samen_devices where token_hash = samen_hash_(p_token)) then
    return jsonb_build_object('ok', true);
  end if;
  select * into inv from samen_invites limit 1 for update;
  if inv.id is null or inv.expires < clock_timestamp() or inv.failures >= 10 then
    return jsonb_build_object('ok', false);
  end if;
  if inv.link_hash = samen_hash_(upper(given)) or inv.words_hash = samen_hash_(regexp_replace(lower(given), '[^a-z0-9]', '', 'g')) then
    perform samen_add_device_(p_token, p_label);
    delete from samen_invites where id = inv.id;
    return jsonb_build_object('ok', true);
  end if;
  update samen_invites set failures = failures + 1 where id = inv.id;
  return jsonb_build_object('ok', false);
end $$;

create or replace function public.samen_devices_list(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform samen_check_(p_code);
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'label', d.label,
      'lastSeen', floor(extract(epoch from d.last_seen) * 1000)::bigint,
      'current', d.token_hash = samen_hash_(upper(p_code))) order by d.created) from samen_devices d), '[]'::jsonb);
end $$;

create or replace function public.samen_disconnect(p_code text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform samen_check_(p_code);
  delete from samen_devices where id = p_id;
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
  delete from samen_devices;
  delete from samen_invites;
  return code;
end $$;

-- Only the app's functions may be called with the public key; the helpers and rotate stay private.
revoke execute on function public.samen_check_(text, text) from public, anon, authenticated;
revoke execute on function public.samen_hash_(text) from public, anon, authenticated;
revoke execute on function public.samen_add_device_(text, text) from public, anon, authenticated;
revoke execute on function public.samen_describe_(public.samen_files) from public, anon, authenticated;
revoke execute on function public.samen_rotate_code() from public, anon, authenticated;
grant execute on function public.samen_ping(text) to anon;
grant execute on function public.samen_list(text, text) to anon;
grant execute on function public.samen_read_many(text, text[]) to anon;
grant execute on function public.samen_write(text, text, text) to anon;
grant execute on function public.samen_trash(text, text) to anon;
grant execute on function public.samen_register(text, text, text) to anon;
grant execute on function public.samen_invite(text) to anon;
grant execute on function public.samen_redeem(text, text, text) to anon;
grant execute on function public.samen_devices_list(text) to anon;
grant execute on function public.samen_disconnect(text, uuid) to anon;

-- First run: create the sync code and show it. Later runs: keep the existing code.
select case when exists (select 1 from public.samen_config)
  then 'Already set up. Your sync code is unchanged (run: select samen_rotate_code(); to get a new one).'
  else 'SYNC CODE: ' || public.samen_rotate_code()
end as result;
