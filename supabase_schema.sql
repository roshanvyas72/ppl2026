-- PPL 2026 backend schema (Supabase / PostgreSQL)
-- Run once in Supabase SQL Editor. Review the README before enabling public registration.
create extension if not exists pgcrypto;
create extension if not exists pg_trgm with schema extensions;

create table if not exists public.ppl_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.ppl_teams (
  id uuid primary key default gen_random_uuid(),
  captain_user uuid references auth.users(id),
  sport text not null check (sport in ('Cricket','Volleyball','Shooting Ball')),
  team_name text not null check (length(trim(team_name)) between 2 and 80),
  village text not null check (length(trim(village)) between 2 and 80),
  captain_name text not null check (length(trim(captain_name)) between 2 and 100),
  captain_phone text not null,
  status text not null default 'Pending' check (status in ('Pending','Confirmed','Rejected')),
  duplicate_review boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists ppl_teams_sport_team_name_uq
  on public.ppl_teams (sport, lower(trim(team_name)));

create table if not exists public.ppl_players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.ppl_teams(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 100),
  father_name text not null check (length(trim(father_name)) between 2 and 100),
  village text not null check (length(trim(village)) between 2 and 80),
  mobile text,
  created_at timestamptz not null default now()
);
create index if not exists ppl_players_mobile_idx on public.ppl_players(mobile);
create index if not exists ppl_players_identity_idx
  on public.ppl_players(lower(trim(name)), lower(trim(father_name)), lower(trim(village)));

create table if not exists public.ppl_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.ppl_fixtures (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('Cricket','Volleyball','Shooting Ball')),
  round_name text,
  team_a text,
  team_b text,
  match_date timestamptz,
  venue text,
  published boolean not null default false
);
create table if not exists public.ppl_results (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('Cricket','Volleyball','Shooting Ball')),
  team_a text,
  team_b text,
  score_a text,
  score_b text,
  result_text text,
  match_date timestamptz,
  published boolean not null default false
);
create table if not exists public.ppl_audit (
  id bigint generated always as identity primary key,
  admin_user uuid references auth.users(id),
  action text not null,
  team_id uuid references public.ppl_teams(id),
  details jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ppl_duplicate_flags (
  id uuid primary key default gen_random_uuid(),
  registration_team_id uuid not null references public.ppl_teams(id) on delete cascade,
  submitted_player_id uuid not null references public.ppl_players(id) on delete cascade,
  matched_player_id uuid references public.ppl_players(id) on delete set null,
  reason text not null,
  resolution text not null default 'Pending'
    check (resolution in ('Pending','Cleared','Confirmed Duplicate')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.ppl_admins enable row level security;
alter table public.ppl_teams enable row level security;
alter table public.ppl_players enable row level security;
alter table public.ppl_announcements enable row level security;
alter table public.ppl_fixtures enable row level security;
alter table public.ppl_results enable row level security;
alter table public.ppl_audit enable row level security;
alter table public.ppl_duplicate_flags enable row level security;

-- No direct access to private registration/roster tables from browser clients.
revoke all on public.ppl_admins, public.ppl_teams, public.ppl_players, public.ppl_audit, public.ppl_duplicate_flags from anon, authenticated;
revoke all on public.ppl_announcements, public.ppl_fixtures, public.ppl_results from anon, authenticated;
grant select on public.ppl_announcements, public.ppl_fixtures, public.ppl_results to anon, authenticated;

drop policy if exists "published announcements read" on public.ppl_announcements;
create policy "published announcements read" on public.ppl_announcements
  for select to anon, authenticated using (published or exists (select 1 from public.ppl_admins a where a.user_id = auth.uid()));
drop policy if exists "published fixtures read" on public.ppl_fixtures;
create policy "published fixtures read" on public.ppl_fixtures
  for select to anon, authenticated using (published or exists (select 1 from public.ppl_admins a where a.user_id = auth.uid()));
drop policy if exists "published results read" on public.ppl_results;
create policy "published results read" on public.ppl_results
  for select to anon, authenticated using (published or exists (select 1 from public.ppl_admins a where a.user_id = auth.uid()));

-- Only confirmed team details are exposed publicly; captain/player mobile numbers are excluded.
create or replace view public.ppl_public_teams
with (security_barrier = true) as
  select id, sport, team_name, village, captain_name, created_at
  from public.ppl_teams
  where status = 'Confirmed';
grant select on public.ppl_public_teams to anon, authenticated;

create or replace function public.ppl_is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.ppl_admins where user_id = auth.uid());
$$;
grant execute on function public.ppl_is_admin() to authenticated;

-- Duplicate logic is performed inside this transaction. Captains receive only a flag and
-- registration reference, not the identity/contact details of a possible matching person.
create or replace function public.ppl_submit_team(
  p_sport text,
  p_team_name text,
  p_village text,
  p_captain_name text,
  p_captain_phone text,
  p_players jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := null; -- Public captain registration has no Supabase login.
  v_phone text;
  v_team_id uuid;
  v_player jsonb;
  v_duplicate boolean := false;
  v_mobile text;
  v_name text;
  v_father text;
  v_village text;
  v_matched_player_id uuid;
  v_submitted_player_id uuid;
  v_match_reason text;
begin
  -- Captain phone is contact information only; no OTP/ownership verification is performed.
  v_phone := regexp_replace(trim(coalesce(p_captain_phone,'')), '[^0-9+]', '', 'g');
  if v_phone ~ '^[0-9]{10}
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule before launch.';
  end if;

  insert into public.ppl_teams(captain_user, sport, team_name, village, captain_name, captain_phone)
  values (v_uid, p_sport, trim(p_team_name), trim(p_village), trim(p_captain_name), v_phone)
  returning id into v_team_id;

  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_name := trim(coalesce(v_player->>'name',''));
    v_father := trim(coalesce(v_player->>'father_name',''));
    v_village := trim(coalesce(v_player->>'village',''));
    v_mobile := regexp_replace(coalesce(v_player->>'mobile',''), '\D', '', 'g');

    if length(v_name) not between 2 and 100 or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80 then
      raise exception 'Each player needs a valid name, father name and village.';
    end if;
    if v_mobile <> '' and length(v_mobile) not between 10 and 15 then
      raise exception 'Enter a valid player mobile number or leave it blank.';
    end if;

    v_matched_player_id := null;
    v_match_reason := null;

    select p.id,
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile
          then 'Same mobile number'
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
          then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_matched_player_id, v_match_reason
    from public.ppl_players p
    join public.ppl_teams t on t.id = p.team_id
    where t.status <> 'Rejected'
      and (
        (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
        or (
          lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
        )
        or (
          similarity(lower(p.name), lower(v_name)) >= 0.72
          and similarity(lower(p.father_name), lower(v_father)) >= 0.72
          and lower(trim(p.village)) = lower(v_village)
        )
      )
    order by
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile then 1
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village) then 2
        else 3
      end,
      p.created_at desc
    limit 1;

    -- Repeated identities inside one submitted team are also flagged.
    if v_matched_player_id is null then
      select p.id into v_matched_player_id
      from public.ppl_players p
      where p.team_id = v_team_id
        and (
          (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
          or (lower(trim(p.name)) = lower(v_name)
            and lower(trim(p.father_name)) = lower(v_father)
            and lower(trim(p.village)) = lower(v_village))
        )
      order by p.created_at
      limit 1;
      if v_matched_player_id is not null then
        v_match_reason := 'Repeated identity within this submitted roster';
      end if;
    end if;

    if v_matched_player_id is not null then v_duplicate := true; end if;

    insert into public.ppl_players(team_id, name, father_name, village, mobile)
    values (v_team_id, v_name, v_father, v_village, nullif(v_mobile,''))
    returning id into v_submitted_player_id;

    if v_matched_player_id is not null then
      insert into public.ppl_duplicate_flags(
        registration_team_id, submitted_player_id, matched_player_id, reason
      ) values (
        v_team_id, v_submitted_player_id, v_matched_player_id, v_match_reason
      );
    end if;
  end loop;

  update public.ppl_teams set duplicate_review = v_duplicate where id = v_team_id;
  return jsonb_build_object(
    'team_id', v_team_id,
    'registration_code', 'PPL26-' || upper(substr(replace(v_team_id::text, '-', ''), 1, 8)),
    'duplicate_review', v_duplicate,
    'status', 'Pending'
  );
end;
$$;
drop function if exists public.ppl_submit_team(text, text, text, text, jsonb);
revoke all on function public.ppl_submit_team(text, text, text, text, text, jsonb) from public;
grant execute on function public.ppl_submit_team(text, text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.ppl_admin_duplicate_flags(p_team_id uuid default null)
returns table(
  flag_id uuid, team_id uuid, team_name text, sport text,
  submitted_name text, submitted_father_name text, submitted_village text, submitted_mobile text,
  matched_name text, matched_father_name text, matched_village text, matched_mobile text,
  matched_team_name text, reason text, created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  return query
    select f.id, t.id, t.team_name, t.sport,
      sp.name, sp.father_name, sp.village, sp.mobile,
      mp.name, mp.father_name, mp.village, mp.mobile,
      mt.team_name, f.reason, f.created_at
    from public.ppl_duplicate_flags f
    join public.ppl_teams t on t.id = f.registration_team_id
    join public.ppl_players sp on sp.id = f.submitted_player_id
    left join public.ppl_players mp on mp.id = f.matched_player_id
    left join public.ppl_teams mt on mt.id = mp.team_id
    where f.resolution = 'Pending'
      and (p_team_id is null or f.registration_team_id = p_team_id)
    order by f.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_duplicate_flags(uuid) to authenticated;

create or replace function public.ppl_admin_resolve_duplicate(p_flag_id uuid, p_resolution text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare v_team_id uuid;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_resolution not in ('Cleared','Confirmed Duplicate') then raise exception 'Invalid duplicate resolution.'; end if;
  update public.ppl_duplicate_flags
    set resolution = p_resolution, reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_flag_id and resolution = 'Pending'
    returning registration_team_id into v_team_id;
  if v_team_id is null then raise exception 'Pending duplicate case not found.'; end if;
  if p_resolution = 'Cleared' and not exists (
    select 1 from public.ppl_duplicate_flags
    where registration_team_id = v_team_id and resolution = 'Pending'
  ) then
    update public.ppl_teams set duplicate_review = false where id = v_team_id;
  end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'duplicate_review_resolved', v_team_id,
    jsonb_build_object('flag_id', p_flag_id, 'resolution', p_resolution));
end;
$$;
grant execute on function public.ppl_admin_resolve_duplicate(uuid, text) to authenticated;

create or replace function public.ppl_admin_registrations(p_status text default null)
returns table(
  id uuid, sport text, team_name text, village text, captain_name text,
  captain_phone text, status text, duplicate_review boolean, player_count bigint
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status is not null and p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status filter.'; end if;
  return query
    select t.id, t.sport, t.team_name, t.village, t.captain_name, t.captain_phone,
           t.status, t.duplicate_review, count(p.id)
    from public.ppl_teams t
    left join public.ppl_players p on p.team_id = t.id
    where p_status is null or t.status = p_status
    group by t.id
    order by t.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_registrations(text) to authenticated;

create or replace function public.ppl_admin_set_status(p_team_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status.'; end if;
  update public.ppl_teams set status = p_status where id = p_team_id;
  if not found then raise exception 'Registration not found.'; end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'registration_status_changed', p_team_id, jsonb_build_object('status', p_status));
end;
$$;
grant execute on function public.ppl_admin_set_status(uuid, text) to authenticated;

-- First administrator: after verifying their own phone once, obtain the UUID from
-- Supabase Authentication > Users and run this manually as the project owner:
-- insert into public.ppl_admins(user_id) values ('YOUR-AUTH-USER-UUID');
 then
    v_phone := '+91' || v_phone;
  elsif v_phone ~ '^91[0-9]{10}
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule before launch.';
  end if;

  insert into public.ppl_teams(captain_user, sport, team_name, village, captain_name, captain_phone)
  values (v_uid, p_sport, trim(p_team_name), trim(p_village), trim(p_captain_name), v_phone)
  returning id into v_team_id;

  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_name := trim(coalesce(v_player->>'name',''));
    v_father := trim(coalesce(v_player->>'father_name',''));
    v_village := trim(coalesce(v_player->>'village',''));
    v_mobile := regexp_replace(coalesce(v_player->>'mobile',''), '\D', '', 'g');

    if length(v_name) not between 2 and 100 or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80 then
      raise exception 'Each player needs a valid name, father name and village.';
    end if;
    if v_mobile <> '' and length(v_mobile) not between 10 and 15 then
      raise exception 'Enter a valid player mobile number or leave it blank.';
    end if;

    v_matched_player_id := null;
    v_match_reason := null;

    select p.id,
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile
          then 'Same mobile number'
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
          then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_matched_player_id, v_match_reason
    from public.ppl_players p
    join public.ppl_teams t on t.id = p.team_id
    where t.status <> 'Rejected'
      and (
        (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
        or (
          lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
        )
        or (
          similarity(lower(p.name), lower(v_name)) >= 0.72
          and similarity(lower(p.father_name), lower(v_father)) >= 0.72
          and lower(trim(p.village)) = lower(v_village)
        )
      )
    order by
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile then 1
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village) then 2
        else 3
      end,
      p.created_at desc
    limit 1;

    -- Repeated identities inside one submitted team are also flagged.
    if v_matched_player_id is null then
      select p.id into v_matched_player_id
      from public.ppl_players p
      where p.team_id = v_team_id
        and (
          (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
          or (lower(trim(p.name)) = lower(v_name)
            and lower(trim(p.father_name)) = lower(v_father)
            and lower(trim(p.village)) = lower(v_village))
        )
      order by p.created_at
      limit 1;
      if v_matched_player_id is not null then
        v_match_reason := 'Repeated identity within this submitted roster';
      end if;
    end if;

    if v_matched_player_id is not null then v_duplicate := true; end if;

    insert into public.ppl_players(team_id, name, father_name, village, mobile)
    values (v_team_id, v_name, v_father, v_village, nullif(v_mobile,''))
    returning id into v_submitted_player_id;

    if v_matched_player_id is not null then
      insert into public.ppl_duplicate_flags(
        registration_team_id, submitted_player_id, matched_player_id, reason
      ) values (
        v_team_id, v_submitted_player_id, v_matched_player_id, v_match_reason
      );
    end if;
  end loop;

  update public.ppl_teams set duplicate_review = v_duplicate where id = v_team_id;
  return jsonb_build_object(
    'team_id', v_team_id,
    'registration_code', 'PPL26-' || upper(substr(replace(v_team_id::text, '-', ''), 1, 8)),
    'duplicate_review', v_duplicate,
    'status', 'Pending'
  );
end;
$$;
revoke all on function public.ppl_submit_team(text, text, text, text, jsonb) from public;
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.ppl_admin_duplicate_flags(p_team_id uuid default null)
returns table(
  flag_id uuid, team_id uuid, team_name text, sport text,
  submitted_name text, submitted_father_name text, submitted_village text, submitted_mobile text,
  matched_name text, matched_father_name text, matched_village text, matched_mobile text,
  matched_team_name text, reason text, created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  return query
    select f.id, t.id, t.team_name, t.sport,
      sp.name, sp.father_name, sp.village, sp.mobile,
      mp.name, mp.father_name, mp.village, mp.mobile,
      mt.team_name, f.reason, f.created_at
    from public.ppl_duplicate_flags f
    join public.ppl_teams t on t.id = f.registration_team_id
    join public.ppl_players sp on sp.id = f.submitted_player_id
    left join public.ppl_players mp on mp.id = f.matched_player_id
    left join public.ppl_teams mt on mt.id = mp.team_id
    where f.resolution = 'Pending'
      and (p_team_id is null or f.registration_team_id = p_team_id)
    order by f.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_duplicate_flags(uuid) to authenticated;

create or replace function public.ppl_admin_resolve_duplicate(p_flag_id uuid, p_resolution text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare v_team_id uuid;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_resolution not in ('Cleared','Confirmed Duplicate') then raise exception 'Invalid duplicate resolution.'; end if;
  update public.ppl_duplicate_flags
    set resolution = p_resolution, reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_flag_id and resolution = 'Pending'
    returning registration_team_id into v_team_id;
  if v_team_id is null then raise exception 'Pending duplicate case not found.'; end if;
  if p_resolution = 'Cleared' and not exists (
    select 1 from public.ppl_duplicate_flags
    where registration_team_id = v_team_id and resolution = 'Pending'
  ) then
    update public.ppl_teams set duplicate_review = false where id = v_team_id;
  end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'duplicate_review_resolved', v_team_id,
    jsonb_build_object('flag_id', p_flag_id, 'resolution', p_resolution));
end;
$$;
grant execute on function public.ppl_admin_resolve_duplicate(uuid, text) to authenticated;

create or replace function public.ppl_admin_registrations(p_status text default null)
returns table(
  id uuid, sport text, team_name text, village text, captain_name text,
  captain_phone text, status text, duplicate_review boolean, player_count bigint
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status is not null and p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status filter.'; end if;
  return query
    select t.id, t.sport, t.team_name, t.village, t.captain_name, t.captain_phone,
           t.status, t.duplicate_review, count(p.id)
    from public.ppl_teams t
    left join public.ppl_players p on p.team_id = t.id
    where p_status is null or t.status = p_status
    group by t.id
    order by t.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_registrations(text) to authenticated;

create or replace function public.ppl_admin_set_status(p_team_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status.'; end if;
  update public.ppl_teams set status = p_status where id = p_team_id;
  if not found then raise exception 'Registration not found.'; end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'registration_status_changed', p_team_id, jsonb_build_object('status', p_status));
end;
$$;
grant execute on function public.ppl_admin_set_status(uuid, text) to authenticated;

-- First administrator: after verifying their own phone once, obtain the UUID from
-- Supabase Authentication > Users and run this manually as the project owner:
-- insert into public.ppl_admins(user_id) values ('YOUR-AUTH-USER-UUID');
 then
    v_phone := '+' || v_phone;
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule before launch.';
  end if;

  insert into public.ppl_teams(captain_user, sport, team_name, village, captain_name, captain_phone)
  values (v_uid, p_sport, trim(p_team_name), trim(p_village), trim(p_captain_name), v_phone)
  returning id into v_team_id;

  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_name := trim(coalesce(v_player->>'name',''));
    v_father := trim(coalesce(v_player->>'father_name',''));
    v_village := trim(coalesce(v_player->>'village',''));
    v_mobile := regexp_replace(coalesce(v_player->>'mobile',''), '\D', '', 'g');

    if length(v_name) not between 2 and 100 or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80 then
      raise exception 'Each player needs a valid name, father name and village.';
    end if;
    if v_mobile <> '' and length(v_mobile) not between 10 and 15 then
      raise exception 'Enter a valid player mobile number or leave it blank.';
    end if;

    v_matched_player_id := null;
    v_match_reason := null;

    select p.id,
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile
          then 'Same mobile number'
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
          then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_matched_player_id, v_match_reason
    from public.ppl_players p
    join public.ppl_teams t on t.id = p.team_id
    where t.status <> 'Rejected'
      and (
        (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
        or (
          lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
        )
        or (
          similarity(lower(p.name), lower(v_name)) >= 0.72
          and similarity(lower(p.father_name), lower(v_father)) >= 0.72
          and lower(trim(p.village)) = lower(v_village)
        )
      )
    order by
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile then 1
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village) then 2
        else 3
      end,
      p.created_at desc
    limit 1;

    -- Repeated identities inside one submitted team are also flagged.
    if v_matched_player_id is null then
      select p.id into v_matched_player_id
      from public.ppl_players p
      where p.team_id = v_team_id
        and (
          (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
          or (lower(trim(p.name)) = lower(v_name)
            and lower(trim(p.father_name)) = lower(v_father)
            and lower(trim(p.village)) = lower(v_village))
        )
      order by p.created_at
      limit 1;
      if v_matched_player_id is not null then
        v_match_reason := 'Repeated identity within this submitted roster';
      end if;
    end if;

    if v_matched_player_id is not null then v_duplicate := true; end if;

    insert into public.ppl_players(team_id, name, father_name, village, mobile)
    values (v_team_id, v_name, v_father, v_village, nullif(v_mobile,''))
    returning id into v_submitted_player_id;

    if v_matched_player_id is not null then
      insert into public.ppl_duplicate_flags(
        registration_team_id, submitted_player_id, matched_player_id, reason
      ) values (
        v_team_id, v_submitted_player_id, v_matched_player_id, v_match_reason
      );
    end if;
  end loop;

  update public.ppl_teams set duplicate_review = v_duplicate where id = v_team_id;
  return jsonb_build_object(
    'team_id', v_team_id,
    'registration_code', 'PPL26-' || upper(substr(replace(v_team_id::text, '-', ''), 1, 8)),
    'duplicate_review', v_duplicate,
    'status', 'Pending'
  );
end;
$$;
revoke all on function public.ppl_submit_team(text, text, text, text, jsonb) from public;
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.ppl_admin_duplicate_flags(p_team_id uuid default null)
returns table(
  flag_id uuid, team_id uuid, team_name text, sport text,
  submitted_name text, submitted_father_name text, submitted_village text, submitted_mobile text,
  matched_name text, matched_father_name text, matched_village text, matched_mobile text,
  matched_team_name text, reason text, created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  return query
    select f.id, t.id, t.team_name, t.sport,
      sp.name, sp.father_name, sp.village, sp.mobile,
      mp.name, mp.father_name, mp.village, mp.mobile,
      mt.team_name, f.reason, f.created_at
    from public.ppl_duplicate_flags f
    join public.ppl_teams t on t.id = f.registration_team_id
    join public.ppl_players sp on sp.id = f.submitted_player_id
    left join public.ppl_players mp on mp.id = f.matched_player_id
    left join public.ppl_teams mt on mt.id = mp.team_id
    where f.resolution = 'Pending'
      and (p_team_id is null or f.registration_team_id = p_team_id)
    order by f.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_duplicate_flags(uuid) to authenticated;

create or replace function public.ppl_admin_resolve_duplicate(p_flag_id uuid, p_resolution text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare v_team_id uuid;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_resolution not in ('Cleared','Confirmed Duplicate') then raise exception 'Invalid duplicate resolution.'; end if;
  update public.ppl_duplicate_flags
    set resolution = p_resolution, reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_flag_id and resolution = 'Pending'
    returning registration_team_id into v_team_id;
  if v_team_id is null then raise exception 'Pending duplicate case not found.'; end if;
  if p_resolution = 'Cleared' and not exists (
    select 1 from public.ppl_duplicate_flags
    where registration_team_id = v_team_id and resolution = 'Pending'
  ) then
    update public.ppl_teams set duplicate_review = false where id = v_team_id;
  end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'duplicate_review_resolved', v_team_id,
    jsonb_build_object('flag_id', p_flag_id, 'resolution', p_resolution));
end;
$$;
grant execute on function public.ppl_admin_resolve_duplicate(uuid, text) to authenticated;

create or replace function public.ppl_admin_registrations(p_status text default null)
returns table(
  id uuid, sport text, team_name text, village text, captain_name text,
  captain_phone text, status text, duplicate_review boolean, player_count bigint
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status is not null and p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status filter.'; end if;
  return query
    select t.id, t.sport, t.team_name, t.village, t.captain_name, t.captain_phone,
           t.status, t.duplicate_review, count(p.id)
    from public.ppl_teams t
    left join public.ppl_players p on p.team_id = t.id
    where p_status is null or t.status = p_status
    group by t.id
    order by t.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_registrations(text) to authenticated;

create or replace function public.ppl_admin_set_status(p_team_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status.'; end if;
  update public.ppl_teams set status = p_status where id = p_team_id;
  if not found then raise exception 'Registration not found.'; end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'registration_status_changed', p_team_id, jsonb_build_object('status', p_status));
end;
$$;
grant execute on function public.ppl_admin_set_status(uuid, text) to authenticated;

-- First administrator: after verifying their own phone once, obtain the UUID from
-- Supabase Authentication > Users and run this manually as the project owner:
-- insert into public.ppl_admins(user_id) values ('YOUR-AUTH-USER-UUID');
 then
    raise exception 'Enter a valid mobile number with country code. Indian 10-digit numbers are accepted.';
  end if;
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule before launch.';
  end if;

  insert into public.ppl_teams(captain_user, sport, team_name, village, captain_name, captain_phone)
  values (v_uid, p_sport, trim(p_team_name), trim(p_village), trim(p_captain_name), v_phone)
  returning id into v_team_id;

  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_name := trim(coalesce(v_player->>'name',''));
    v_father := trim(coalesce(v_player->>'father_name',''));
    v_village := trim(coalesce(v_player->>'village',''));
    v_mobile := regexp_replace(coalesce(v_player->>'mobile',''), '\D', '', 'g');

    if length(v_name) not between 2 and 100 or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80 then
      raise exception 'Each player needs a valid name, father name and village.';
    end if;
    if v_mobile <> '' and length(v_mobile) not between 10 and 15 then
      raise exception 'Enter a valid player mobile number or leave it blank.';
    end if;

    v_matched_player_id := null;
    v_match_reason := null;

    select p.id,
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile
          then 'Same mobile number'
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
          then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_matched_player_id, v_match_reason
    from public.ppl_players p
    join public.ppl_teams t on t.id = p.team_id
    where t.status <> 'Rejected'
      and (
        (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
        or (
          lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
        )
        or (
          similarity(lower(p.name), lower(v_name)) >= 0.72
          and similarity(lower(p.father_name), lower(v_father)) >= 0.72
          and lower(trim(p.village)) = lower(v_village)
        )
      )
    order by
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile then 1
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village) then 2
        else 3
      end,
      p.created_at desc
    limit 1;

    -- Repeated identities inside one submitted team are also flagged.
    if v_matched_player_id is null then
      select p.id into v_matched_player_id
      from public.ppl_players p
      where p.team_id = v_team_id
        and (
          (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''), '\D', '', 'g') = v_mobile)
          or (lower(trim(p.name)) = lower(v_name)
            and lower(trim(p.father_name)) = lower(v_father)
            and lower(trim(p.village)) = lower(v_village))
        )
      order by p.created_at
      limit 1;
      if v_matched_player_id is not null then
        v_match_reason := 'Repeated identity within this submitted roster';
      end if;
    end if;

    if v_matched_player_id is not null then v_duplicate := true; end if;

    insert into public.ppl_players(team_id, name, father_name, village, mobile)
    values (v_team_id, v_name, v_father, v_village, nullif(v_mobile,''))
    returning id into v_submitted_player_id;

    if v_matched_player_id is not null then
      insert into public.ppl_duplicate_flags(
        registration_team_id, submitted_player_id, matched_player_id, reason
      ) values (
        v_team_id, v_submitted_player_id, v_matched_player_id, v_match_reason
      );
    end if;
  end loop;

  update public.ppl_teams set duplicate_review = v_duplicate where id = v_team_id;
  return jsonb_build_object(
    'team_id', v_team_id,
    'registration_code', 'PPL26-' || upper(substr(replace(v_team_id::text, '-', ''), 1, 8)),
    'duplicate_review', v_duplicate,
    'status', 'Pending'
  );
end;
$$;
revoke all on function public.ppl_submit_team(text, text, text, text, jsonb) from public;
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to anon, authenticated;

create or replace function public.ppl_admin_duplicate_flags(p_team_id uuid default null)
returns table(
  flag_id uuid, team_id uuid, team_name text, sport text,
  submitted_name text, submitted_father_name text, submitted_village text, submitted_mobile text,
  matched_name text, matched_father_name text, matched_village text, matched_mobile text,
  matched_team_name text, reason text, created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  return query
    select f.id, t.id, t.team_name, t.sport,
      sp.name, sp.father_name, sp.village, sp.mobile,
      mp.name, mp.father_name, mp.village, mp.mobile,
      mt.team_name, f.reason, f.created_at
    from public.ppl_duplicate_flags f
    join public.ppl_teams t on t.id = f.registration_team_id
    join public.ppl_players sp on sp.id = f.submitted_player_id
    left join public.ppl_players mp on mp.id = f.matched_player_id
    left join public.ppl_teams mt on mt.id = mp.team_id
    where f.resolution = 'Pending'
      and (p_team_id is null or f.registration_team_id = p_team_id)
    order by f.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_duplicate_flags(uuid) to authenticated;

create or replace function public.ppl_admin_resolve_duplicate(p_flag_id uuid, p_resolution text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare v_team_id uuid;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_resolution not in ('Cleared','Confirmed Duplicate') then raise exception 'Invalid duplicate resolution.'; end if;
  update public.ppl_duplicate_flags
    set resolution = p_resolution, reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_flag_id and resolution = 'Pending'
    returning registration_team_id into v_team_id;
  if v_team_id is null then raise exception 'Pending duplicate case not found.'; end if;
  if p_resolution = 'Cleared' and not exists (
    select 1 from public.ppl_duplicate_flags
    where registration_team_id = v_team_id and resolution = 'Pending'
  ) then
    update public.ppl_teams set duplicate_review = false where id = v_team_id;
  end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'duplicate_review_resolved', v_team_id,
    jsonb_build_object('flag_id', p_flag_id, 'resolution', p_resolution));
end;
$$;
grant execute on function public.ppl_admin_resolve_duplicate(uuid, text) to authenticated;

create or replace function public.ppl_admin_registrations(p_status text default null)
returns table(
  id uuid, sport text, team_name text, village text, captain_name text,
  captain_phone text, status text, duplicate_review boolean, player_count bigint
)
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status is not null and p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status filter.'; end if;
  return query
    select t.id, t.sport, t.team_name, t.village, t.captain_name, t.captain_phone,
           t.status, t.duplicate_review, count(p.id)
    from public.ppl_teams t
    left join public.ppl_players p on p.team_id = t.id
    where p_status is null or t.status = p_status
    group by t.id
    order by t.created_at desc;
end;
$$;
grant execute on function public.ppl_admin_registrations(text) to authenticated;

create or replace function public.ppl_admin_set_status(p_team_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status.'; end if;
  update public.ppl_teams set status = p_status where id = p_team_id;
  if not found then raise exception 'Registration not found.'; end if;
  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'registration_status_changed', p_team_id, jsonb_build_object('status', p_status));
end;
$$;
grant execute on function public.ppl_admin_set_status(uuid, text) to authenticated;

-- First administrator: after verifying their own phone once, obtain the UUID from
-- Supabase Authentication > Users and run this manually as the project owner:
-- insert into public.ppl_admins(user_id) values ('YOUR-AUTH-USER-UUID');
