-- Samen accounts: sign in with a username and password, private progress per person, friends and games.
--
-- Run: Supabase dashboard > SQL Editor > New query > paste this whole file > Run. Running it again is safe and keeps
-- everything. It does not touch the older sync-code storage (setup.sql), which keeps working while people move over.
-- As long as nobody manages Samen yet, the result is a one-time link to make the first account, which can manage the others.
--
-- How it is protected: every table is locked (row level security on, no policies, no grants), so neither the publishable
-- key nor a signed-in person can read a table directly. The app goes through the acct_* functions. Each one works out
-- who is asking from the signed-in session (auth.uid()), never from anything the app sends, and touches only that
-- person's rows, or what a friend has chosen to share.

create table if not exists public.samen_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- The learner in the progress log that belongs to this person.
  profile_id uuid unique,
  name text not null,
  -- Joined with the older sync code: Ali and Negar, who shared one storage before accounts.
  household boolean not null default false,
  -- What friends see (name aside): {"unit": 4}.
  card jsonb not null default '{}'::jsonb,
  -- What a partner sees: lessons lit, days practised, XP per day. Never answers or mistakes.
  street jsonb,
  created timestamptz not null default clock_timestamp(),
  last_seen timestamptz not null default clock_timestamp()
);

create table if not exists public.samen_account_files (
  owner uuid not null references public.samen_members (user_id) on delete cascade,
  path text not null,
  content text not null,
  size integer not null,
  modified timestamptz not null default clock_timestamp(),
  primary key (owner, path)
);

-- Added with usernames. Supabase Auth keeps the password (hashed) and wants an email address, so the username is stored
-- there as "username@samen.invalid", an address that can never receive mail.
alter table public.samen_members add column if not exists username text unique;
-- May see, add, change and delete accounts.
alter table public.samen_members add column if not exists admin boolean not null default false;

-- One row per pair of friends. Both saying yes to "partner" makes them partners.
create table if not exists public.samen_links (
  a uuid not null references public.samen_members (user_id) on delete cascade,
  b uuid not null references public.samen_members (user_id) on delete cascade,
  asked_a boolean not null default false,
  asked_b boolean not null default false,
  created timestamptz not null default clock_timestamp(),
  primary key (a, b),
  check (a < b)
);
create index if not exists samen_links_b on public.samen_links (b);

-- Invite links: one use, 14 days.
create table if not exists public.samen_friend_invites (
  secret_hash text primary key,
  inviter uuid not null references public.samen_members (user_id) on delete cascade,
  expires timestamptz not null
);

-- An invite without an inviter is the owner's link: it makes an account that manages the others.
alter table public.samen_friend_invites alter column inviter drop not null;

create table if not exists public.samen_games (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references public.samen_members (user_id) on delete cascade,
  guest uuid not null references public.samen_members (user_id) on delete cascade,
  meta jsonb not null,
  host_state jsonb,
  guest_state jsonb,
  -- Each side collects its result (and XP) once, whichever device it is on.
  host_seen boolean not null default false,
  guest_seen boolean not null default false,
  created timestamptz not null default clock_timestamp()
);
create index if not exists samen_games_host on public.samen_games (host);
create index if not exists samen_games_guest on public.samen_games (guest);

do $$
declare t text;
begin
  foreach t in array array['samen_members', 'samen_account_files', 'samen_links', 'samen_friend_invites', 'samen_games'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ---------- helpers (not callable from the app) ----------

create or replace function public.acct_hash_(p text) returns text
language sql immutable as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

create or replace function public.acct_uid_() returns uuid
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'samen:signed-out'; end if;
  return auth.uid();
end $$;

create or replace function public.acct_member_() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := acct_uid_();
begin
  if not exists (select 1 from samen_members where user_id = uid) then raise exception 'samen:not-member'; end if;
  return uid;
end $$;

create or replace function public.acct_path_(p_path text) returns void
language plpgsql immutable as $$
begin
  if p_path is null or length(p_path) > 300 or p_path !~ '^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+){0,7}$' or p_path like '%..%' then
    raise exception 'samen:invalid-path';
  end if;
end $$;

create or replace function public.acct_name_(p text) returns text
language sql immutable as $$ select coalesce(nullif(left(trim(p), 40), ''), 'Learner') $$;

create or replace function public.acct_ms_(p timestamptz) returns bigint
language sql immutable as $$ select floor(extract(epoch from p) * 1000)::bigint $$;

create or replace function public.acct_linked_(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from samen_links where a = least(x, y) and b = greatest(x, y))
$$;

create or replace function public.acct_partner_(p uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case when a = p then b else a end from samen_links where (a = p or b = p) and asked_a and asked_b limit 1
$$;

-- Is there older sync-code storage in this project?
create or replace function public.acct_has_code_() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare found_ boolean := false;
begin
  if to_regclass('public.samen_config') is not null then
    execute 'select exists (select 1 from public.samen_config)' into found_;
  end if;
  return found_;
end $$;

create or replace function public.acct_admin_() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  if not (select admin from samen_members where user_id = uid) then raise exception 'samen:not-admin'; end if;
  return uid;
end $$;

-- ---------- usernames and passwords (not callable from the app) ----------

-- A sign-in that cannot be used yet: it has no password.
create or replace function public.acct_new_user_() returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := gen_random_uuid();
begin
  -- Supabase Auth cannot read empty (null) tokens, so they are ''.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', uid || '@samen.invalid', '', now(),
      '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', '');
  return uid;
end $$;

-- Give a member this username and, unless it is null, this password.
create or replace function public.acct_set_login_(p_user uuid, p_username text, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  clean text := lower(trim(p_username));
  mail text := clean || '@samen.invalid';
begin
  if clean is null or clean !~ '^[a-z0-9][a-z0-9._-]{2,29}$' then raise exception 'samen:username-form'; end if;
  -- Longer than 72 bytes would be cut off silently.
  if p_password is not null and (length(p_password) < 8 or octet_length(p_password) > 72) then raise exception 'samen:password-form'; end if;
  -- Someone who signed up around Samen has no account in it and cannot keep a username from others.
  delete from auth.users u where u.email = mail and u.id <> p_user and not exists (select 1 from samen_members where user_id = u.id);
  begin
    update samen_members set username = clean where user_id = p_user;
    update auth.users set email = mail, email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now(),
      encrypted_password = case when p_password is null then encrypted_password else crypt(p_password, gen_salt('bf', 10)) end
      where id = p_user;
  exception when unique_violation then
    raise exception 'samen:username-taken';
  end;
  delete from auth.identities where user_id = p_user and provider = 'email';
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (p_user::text, p_user, jsonb_build_object('sub', p_user, 'email', mail, 'email_verified', true, 'phone_verified', false), 'email', now(), now(), now());
end $$;

-- The owner's link, for whoever can open the SQL Editor. One use, 14 days; making a new one ends the last one.
create or replace function public.acct_owner_link_() returns text
language plpgsql security definer set search_path = public as $$
declare secret text := replace(gen_random_uuid()::text, '-', '');
begin
  delete from samen_friend_invites where inviter is null;
  insert into samen_friend_invites (secret_hash, inviter, expires) values (acct_hash_(secret), null, clock_timestamp() + interval '14 days');
  return '/#join=' || secret;
end $$;

-- ---------- joining ----------

create or replace function public.acct_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_uid_();
  m samen_members;
begin
  select * into m from samen_members where user_id = uid;
  if m.user_id is null then return jsonb_build_object('member', false); end if;
  update samen_members set last_seen = clock_timestamp() where user_id = uid;
  return jsonb_build_object('member', true, 'profileId', m.profile_id, 'name', m.name, 'admin', m.admin,
    -- Learners on a shared laptop that someone else has already taken.
    'taken', coalesce((select jsonb_agg(o.profile_id) from samen_members o where o.user_id <> uid and o.profile_id is not null
      and ((m.household and o.household) or acct_linked_(uid, o.user_id))), '[]'::jsonb));
end $$;

-- Joining needs one of: a friend's invite link, the owner's link, or the older sync code (or a connected computer's own
-- access). Answers {"ok": false} instead of raising, so the app can explain.
create or replace function public.acct_join_(uid uuid, p_name text, p_invite text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  inv samen_friend_invites;
  is_member boolean;
  home boolean := false;
  others uuid[];
  friend text;
begin
  -- One at a time, so two people of one household who join together still become partners.
  perform pg_advisory_xact_lock(727001);
  is_member := exists (select 1 from samen_members where user_id = uid);

  if p_invite is not null then
    select * into inv from samen_friend_invites where secret_hash = acct_hash_(p_invite) and expires > clock_timestamp() for update;
    if inv.secret_hash is null then return jsonb_build_object('ok', false, 'reason', 'invite'); end if;
    if inv.inviter = uid then return jsonb_build_object('ok', false, 'reason', 'own-invite'); end if;
    if not is_member then insert into samen_members (user_id, name) values (uid, acct_name_(p_name)); end if;
    delete from samen_friend_invites where secret_hash = inv.secret_hash;
    if inv.inviter is null then
      update samen_members set admin = true where user_id = uid;
      return jsonb_build_object('ok', true);
    end if;
    insert into samen_links (a, b) values (least(uid, inv.inviter), greatest(uid, inv.inviter)) on conflict do nothing;
    select name into friend from samen_members where user_id = inv.inviter;
    return jsonb_build_object('ok', true, 'friend', friend);
  end if;

  if is_member then return jsonb_build_object('ok', true); end if;

  if p_code is not null and acct_has_code_() then
    begin
      perform samen_check_(p_code);
      home := true;
    exception when others then
      return jsonb_build_object('ok', false, 'reason', 'code');
    end;
  else
    return jsonb_build_object('ok', false, 'reason', 'uninvited');
  end if;

  insert into samen_members (user_id, name, household) values (uid, acct_name_(p_name), home);
  -- The two people who shared one storage already saw all of each other's progress, so they start as partners.
  if home then
    select array_agg(user_id) into others from samen_members where household and user_id <> uid;
    if array_length(others, 1) = 1 and acct_partner_(others[1]) is null then
      insert into samen_links (a, b, asked_a, asked_b) values (least(uid, others[1]), greatest(uid, others[1]), true, true)
        on conflict (a, b) do nothing;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Someone who already has an account opens a friend's invite link.
create or replace function public.acct_join(p_name text, p_invite text default null, p_code text default null) returns jsonb
language sql security definer set search_path = public as $$ select acct_join_(acct_uid_(), p_name, p_invite, p_code) $$;

-- Make an account. The only function a visitor may call, so nothing stays behind unless the invite or code is right.
create or replace function public.acct_register(p_username text, p_password text, p_invite text default null, p_code text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
  joined jsonb;
begin
  if p_password is null then raise exception 'samen:password-form'; end if;
  begin
    uid := acct_new_user_();
    joined := acct_join_(uid, initcap(trim(p_username)), p_invite, p_code);
    if not (joined ->> 'ok')::boolean then raise exception 'samen:undo'; end if;
    perform acct_set_login_(uid, p_username, p_password);
  exception when raise_exception then
    if sqlerrm <> 'samen:undo' then raise; end if;
  end;
  return joined;
end $$;

-- Change my own username or password. My other devices have to sign in again after a new password.
create or replace function public.acct_change_login(p_current text, p_username text, p_password text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := acct_member_();
begin
  if not exists (select 1 from auth.users where id = uid and encrypted_password <> '' and encrypted_password = crypt(p_current, encrypted_password)) then
    raise exception 'samen:wrong-password';
  end if;
  perform acct_set_login_(uid, p_username, p_password);
  if p_password is not null then
    delete from auth.sessions where user_id = uid
      and id::text is distinct from nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Which learner in the progress log is mine. Set once.
create or replace function public.acct_set_profile(p_profile uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  current_ uuid;
begin
  select profile_id into current_ from samen_members where user_id = uid for update;
  if current_ is not null and current_ <> p_profile then raise exception 'samen:profile-set'; end if;
  begin
    update samen_members set profile_id = p_profile where user_id = uid;
  exception when unique_violation then
    raise exception 'samen:profile-taken';
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Everything of mine, and the sign-in itself.
create or replace function public.acct_delete_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_uid_();
begin
  delete from samen_members where user_id = uid;
  delete from auth.users where id = uid;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- managing accounts (admins only) ----------

create or replace function public.acct_admin_people() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_admin_();
begin
  return (select jsonb_agg(jsonb_build_object('id', m.user_id, 'username', m.username, 'name', m.name, 'admin', m.admin, 'me', m.user_id = uid,
      'created', acct_ms_(m.created), 'started', m.profile_id is not null, 'lastSeen', acct_ms_(m.last_seen)) order by m.created, m.user_id)
    from samen_members m);
end $$;

-- The new person starts as a friend of the admin, so they can play together at once.
create or replace function public.acct_admin_add(p_name text, p_username text, p_password text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := acct_admin_();
  uid uuid;
begin
  if p_password is null then raise exception 'samen:password-form'; end if;
  uid := acct_new_user_();
  update auth.users set raw_user_meta_data = jsonb_build_object('name', acct_name_(p_name)) where id = uid;
  insert into samen_members (user_id, name) values (uid, acct_name_(p_name));
  perform acct_set_login_(uid, p_username, p_password);
  insert into samen_links (a, b) values (least(me, uid), greatest(me, uid));
  return jsonb_build_object('ok', true);
end $$;

-- A new password ends every sign-in the person has.
create or replace function public.acct_admin_edit(p_id uuid, p_username text, p_password text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := acct_admin_();
begin
  if p_id = me or not exists (select 1 from samen_members where user_id = p_id) then raise exception 'samen:no-account'; end if;
  perform acct_set_login_(p_id, p_username, p_password);
  if p_password is not null then delete from auth.sessions where user_id = p_id; end if;
  return jsonb_build_object('ok', true);
end $$;

-- The person's account, progress, friends and games. An admin removes their own account with acct_delete_me.
create or replace function public.acct_admin_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := acct_admin_();
begin
  if p_id = me or not exists (select 1 from samen_members where user_id = p_id) then raise exception 'samen:no-account'; end if;
  delete from samen_members where user_id = p_id;
  delete from auth.users where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- my files ----------

create or replace function public.acct_list(p_prefix text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  clean text := regexp_replace(coalesce(p_prefix, ''), '/$', '');
begin
  if clean <> '' then perform acct_path_(clean); end if;
  return coalesce((select jsonb_agg(jsonb_build_object('path', path, 'size', size, 'modified', acct_ms_(modified)) order by path)
    from samen_account_files where owner = uid and (clean = '' or starts_with(path, clean || '/'))), '[]'::jsonb);
end $$;

create or replace function public.acct_read_many(p_paths text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  if coalesce(array_length(p_paths, 1), 0) > 200 then raise exception 'samen:too-many-paths'; end if;
  return coalesce((select jsonb_object_agg(p, (select content from samen_account_files where owner = uid and path = p))
    from unnest(p_paths) p), '{}'::jsonb);
end $$;

create or replace function public.acct_write(p_path text, p_content text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  used bigint;
  f samen_account_files;
begin
  perform acct_path_(p_path);
  if p_content is null or octet_length(p_content) > 20 * 1024 * 1024 then raise exception 'samen:too-large'; end if;
  -- A free database holds 500 MB, so no one account may fill it.
  select coalesce(sum(size), 0) into used from samen_account_files where owner = uid and path <> p_path;
  if used + octet_length(p_content) > 100 * 1024 * 1024 then raise exception 'samen:account-full'; end if;
  insert into samen_account_files as t (owner, path, content, size, modified)
    values (uid, p_path, p_content, octet_length(p_content), clock_timestamp())
    on conflict (owner, path) do update set content = excluded.content, size = excluded.size, modified = excluded.modified
    returning t.* into f;
  return jsonb_build_object('path', f.path, 'size', f.size, 'modified', acct_ms_(f.modified));
end $$;

create or replace function public.acct_trash(p_path text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  delete from samen_account_files where owner = uid and path = p_path;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- friends ----------

create or replace function public.acct_publish(p_name text, p_card jsonb, p_street jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  if pg_column_size(p_card) > 2048 or pg_column_size(p_street) > 262144 then raise exception 'samen:too-large'; end if;
  update samen_members set name = acct_name_(p_name), card = coalesce(p_card, '{}'::jsonb), street = p_street where user_id = uid;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.acct_people() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  update samen_members set last_seen = clock_timestamp() where user_id = uid;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.user_id, 'profileId', coalesce(m.profile_id, m.user_id), 'name', m.name,
      'partner', l.asked_a and l.asked_b,
      'askedByMe', case when l.a = uid then l.asked_a else l.asked_b end,
      'askedByThem', case when l.a = uid then l.asked_b else l.asked_a end,
      'online', m.last_seen > clock_timestamp() - interval '45 seconds',
      'unit', coalesce(m.card -> 'unit', '1'::jsonb),
      'street', case when l.asked_a and l.asked_b then m.street end) order by (l.asked_a and l.asked_b) desc, m.name, m.user_id)
    from samen_links l join samen_members m on m.user_id = case when l.a = uid then l.b else l.a end
    where l.a = uid or l.b = uid), '[]'::jsonb);
end $$;

-- A link for one friend. The secret is returned once; only its hash is stored.
create or replace function public.acct_invite() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  secret text := replace(gen_random_uuid()::text, '-', '');
  until_ timestamptz := clock_timestamp() + interval '14 days';
begin
  delete from samen_friend_invites where expires < clock_timestamp();
  if (select count(*) from samen_friend_invites where inviter = uid) >= 20 then
    delete from samen_friend_invites where secret_hash = (select secret_hash from samen_friend_invites where inviter = uid order by expires limit 1);
  end if;
  insert into samen_friend_invites (secret_hash, inviter, expires) values (acct_hash_(secret), uid, until_);
  return jsonb_build_object('secret', secret, 'expires', acct_ms_(until_));
end $$;

-- Say yes or no to being partners with a friend. It counts only when both say yes; either can end it.
create or replace function public.acct_partner(p_friend uuid, p_yes boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  mine uuid;
begin
  perform pg_advisory_xact_lock(727001);
  if not acct_linked_(uid, p_friend) then raise exception 'samen:not-friends'; end if;
  if p_yes then
    mine := acct_partner_(uid);
    if (mine is not null and mine <> p_friend) or coalesce(acct_partner_(p_friend), uid) <> uid then raise exception 'samen:has-partner'; end if;
    -- One question open at a time.
    update samen_links set asked_a = false where a = uid and b <> p_friend and not asked_b;
    update samen_links set asked_b = false where b = uid and a <> p_friend and not asked_a;
    update samen_links set asked_a = asked_a or a = uid, asked_b = asked_b or b = uid where a = least(uid, p_friend) and b = greatest(uid, p_friend);
  else
    update samen_links set asked_a = false, asked_b = false where a = least(uid, p_friend) and b = greatest(uid, p_friend);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.acct_unfriend(p_friend uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  delete from samen_links where a = least(uid, p_friend) and b = greatest(uid, p_friend);
  delete from samen_games where (host = uid and guest = p_friend) or (host = p_friend and guest = uid);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- games ----------

create or replace function public.acct_done_(p jsonb) returns boolean
language sql immutable as $$ select coalesce((p ->> 'done')::boolean, false) $$;

create or replace function public.acct_game_view_(g public.samen_games, uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'meta', g.meta, 'created', acct_ms_(g.created), 'hosting', g.host = uid,
    'friendId', m.user_id, 'friendProfileId', coalesce(m.profile_id, m.user_id), 'friendName', m.name,
    'mine', case when g.host = uid then g.host_state else g.guest_state end,
    'theirs', case when g.host = uid then g.guest_state else g.host_state end,
    'seen', case when g.host = uid then g.host_seen else g.guest_seen end)
  from samen_members m where m.user_id = case when g.host = uid then g.guest else g.host end
$$;

-- Start a game with a friend. Playing together on one device sends both finished sides at once.
create or replace function public.acct_game_start(p_friend uuid, p_meta jsonb, p_mine jsonb default null, p_theirs jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  g samen_games;
begin
  if not acct_linked_(uid, p_friend) then raise exception 'samen:not-friends'; end if;
  if pg_column_size(p_meta) > 2048 or pg_column_size(p_mine) > 32768 or pg_column_size(p_theirs) > 32768 then raise exception 'samen:too-large'; end if;
  if p_theirs is not null and not (acct_done_(p_mine) and acct_done_(p_theirs)) then raise exception 'samen:not-finished'; end if;
  delete from samen_games where created < clock_timestamp() - interval '14 days'
    or (created < clock_timestamp() - interval '48 hours' and not (acct_done_(host_state) and acct_done_(guest_state)));
  if (select count(*) from samen_games where host = uid and guest = p_friend and not (acct_done_(host_state) and acct_done_(guest_state))) >= 10 then
    raise exception 'samen:too-many-games';
  end if;
  insert into samen_games (host, guest, meta, host_state, guest_state) values (uid, p_friend, p_meta, p_mine, p_theirs) returning * into g;
  return acct_game_view_(g, uid);
end $$;

create or replace function public.acct_games() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  update samen_members set last_seen = clock_timestamp() where user_id = uid;
  return coalesce((select jsonb_agg(acct_game_view_(g, uid) order by g.created desc) from samen_games g
    where (g.host = uid or g.guest = uid)
      and g.created > clock_timestamp() - case when acct_done_(g.host_state) and acct_done_(g.guest_state) then interval '14 days' else interval '48 hours' end), '[]'::jsonb);
end $$;

create or replace function public.acct_game(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  g samen_games;
begin
  select * into g from samen_games where id = p_id and (host = uid or guest = uid);
  if g.id is null then raise exception 'samen:no-game'; end if;
  return acct_game_view_(g, uid);
end $$;

-- Save my side. A finished side no longer changes.
create or replace function public.acct_game_put(p_id uuid, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := acct_member_();
  g samen_games;
begin
  if p_state is null or pg_column_size(p_state) > 32768 then raise exception 'samen:too-large'; end if;
  update samen_games set
    host_state = case when host = uid and not acct_done_(host_state) then p_state else host_state end,
    guest_state = case when guest = uid and not acct_done_(guest_state) then p_state else guest_state end
    where id = p_id and (host = uid or guest = uid) returning * into g;
  if g.id is null then raise exception 'samen:no-game'; end if;
  return acct_game_view_(g, uid);
end $$;

-- True the first time a finished game is collected by this person, on any of their devices.
create or replace function public.acct_game_seen(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  update samen_games set host_seen = host_seen or host = uid, guest_seen = guest_seen or guest = uid
    where id = p_id and acct_done_(host_state) and acct_done_(guest_state)
      and ((host = uid and not host_seen) or (guest = uid and not guest_seen));
  return found;
end $$;

-- Take back or decline a game that is not finished.
create or replace function public.acct_game_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := acct_member_();
begin
  delete from samen_games where id = p_id and (host = uid or guest = uid) and not (acct_done_(host_state) and acct_done_(guest_state));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- permissions: signed-in people may call the app's functions, visitors only acct_register, and nothing else ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'acct\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    if f.proname not like '%\_' then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname = 'acct_register' then
      execute format('grant execute on function %s to anon', f.sig);
    end if;
  end loop;
end $$;

-- Make the new functions visible to the app at once.
notify pgrst, 'reload schema';

select 'Samen accounts are ready.' || case when exists (select 1 from public.samen_members where admin) then ''
  else ' To make the first account, open Samen''s address with this behind it (once, within 14 days): ' || public.acct_owner_link_() end as result;
