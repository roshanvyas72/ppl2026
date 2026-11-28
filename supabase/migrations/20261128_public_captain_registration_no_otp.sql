-- PPL 2026: direct captain registration without phone OTP
-- Run ONCE in the existing Supabase project after the original schema.
-- Captain mobile is collected as contact information; ownership is not verified.
-- Supabase Auth remains only for organiser/admin access.

alter table public.ppl_teams alter column captain_user drop not null;

-- Clean up superseded Telegram verification objects if that experiment was applied.
drop function if exists public.ppl_create_telegram_challenge(text);
drop function if exists public.ppl_check_telegram_verification();
drop table if exists public.ppl_telegram_challenges;
drop table if exists public.ppl_captain_verifications;

-- Replace the old authenticated-captain RPC with the public no-OTP RPC.
drop function if exists public.ppl_submit_team(text, text, text, text, jsonb);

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
revoke all on function public.ppl_submit_team(text, text, text, text, text, jsonb) from public;
grant execute on function public.ppl_submit_team(text, text, text, text, text, jsonb) to anon, authenticated; then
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
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to authenticated; then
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
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to authenticated; then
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
grant execute on function public.ppl_submit_team(text, text, text, text, jsonb) to authenticated;
