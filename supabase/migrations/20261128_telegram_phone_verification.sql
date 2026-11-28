-- PPL 2026: Telegram self-service mobile verification
-- Run this additive migration in Supabase SQL Editor AFTER the original schema.
-- Captain starts a one-time link in Telegram and shares their own Telegram phone contact.
-- No SMS/email OTP is sent. Only authenticated sessions can create/check their challenge.

create table if not exists public.ppl_captain_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone_e164 text not null unique,
  provider text not null default 'telegram' check (provider = 'telegram'),
  telegram_user_id bigint not null unique,
  verified_at timestamptz not null default now()
);

create table if not exists public.ppl_telegram_challenges (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  phone_e164 text not null,
  telegram_user_id bigint,
  telegram_chat_id bigint,
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ppl_telegram_challenges_user_created_idx
  on public.ppl_telegram_challenges(user_id, created_at desc);
create index if not exists ppl_telegram_challenges_telegram_pending_idx
  on public.ppl_telegram_challenges(telegram_user_id, telegram_chat_id, expires_at)
  where verified_at is null;

alter table public.ppl_captain_verifications enable row level security;
alter table public.ppl_telegram_challenges enable row level security;
revoke all on public.ppl_captain_verifications, public.ppl_telegram_challenges from anon, authenticated;

create or replace function public.ppl_create_telegram_challenge(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_token text;
  v_expiry timestamptz := now() + interval '10 minutes';
  v_recent_count integer;
begin
  if v_uid is null then raise exception 'A captain session is required.'; end if;
  v_phone := regexp_replace(trim(coalesce(p_phone,'')), '[^0-9+]', '', 'g');
  if v_phone ~ '^[0-9]{10}$' then
    v_phone := '+91' || v_phone;
  elsif v_phone ~ '^91[0-9]{10}$' then
    v_phone := '+' || v_phone;
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid mobile number with country code. Indian 10-digit numbers are accepted.';
  end if;

  select count(*) into v_recent_count
  from public.ppl_telegram_challenges
  where user_id = v_uid and created_at > now() - interval '1 hour';
  if v_recent_count >= 5 then
    raise exception 'Too many verification attempts. Please try again later.';
  end if;

  -- Only one active challenge is allowed per captain session.
  update public.ppl_telegram_challenges
  set expires_at = now()
  where user_id = v_uid and verified_at is null and expires_at > now();

  v_token := encode(gen_random_bytes(18), 'hex');
  insert into public.ppl_telegram_challenges(token, user_id, phone_e164, expires_at)
  values (v_token, v_uid, v_phone, v_expiry);

  return jsonb_build_object('token', v_token, 'expires_at', v_expiry);
end;
$$;
grant execute on function public.ppl_create_telegram_challenge(text) to authenticated;

create or replace function public.ppl_check_telegram_verification()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_verified_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Captain session required.'; end if;
  select phone_e164, verified_at into v_phone, v_verified_at
  from public.ppl_captain_verifications
  where user_id = auth.uid();

  if v_phone is null then
    return jsonb_build_object('verified', false);
  end if;
  return jsonb_build_object('verified', true, 'phone', v_phone, 'verified_at', v_verified_at);
end;
$$;
grant execute on function public.ppl_check_telegram_verification() to authenticated;

-- Replace only the captain phone lookup inside the original team submission function.
-- All existing player duplicate screening and audit/approval logic remain in place.
create or replace function public.ppl_submit_team(
  p_sport text,
  p_team_name text,
  p_village text,
  p_captain_name text,
  p_players jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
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
  if v_uid is null then raise exception 'Verify your mobile number before registering.'; end if;
  select v.phone_e164 into v_phone
  from public.ppl_captain_verifications v
  where v.user_id = v_uid;
  if v_phone is null or length(trim(v_phone)) < 8 then
    raise exception 'Complete Telegram mobile verification before registering.';
  end if;
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule.';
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
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to authenticated;
