-- PPL 2026: public player roster transparency + organiser delete + spreadsheet sync
-- Run ONCE in the existing Supabase project after the 20261128 no-OTP migration.
-- Public directory exposes confirmed team/player names only. Private phone/father-name
-- data stays protected and is available only through administrator-checked RPCs.

create or replace view public.ppl_public_players
with (security_barrier = true) as
  select p.team_id, p.name, p.village
  from public.ppl_players p
  join public.ppl_teams t on t.id = p.team_id
  where t.status = 'Confirmed';

grant select on public.ppl_public_players to anon, authenticated;

create or replace function public.ppl_admin_sheet_export()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_teams jsonb;
  v_players jsonb;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'sport', t.sport,
    'team_name', t.team_name,
    'village', t.village,
    'captain_name', t.captain_name,
    'captain_phone', t.captain_phone,
    'status', t.status,
    'duplicate_review', t.duplicate_review,
    'created_at', t.created_at,
    'player_count', (select count(*) from public.ppl_players p where p.team_id = t.id)
  ) order by t.created_at desc), '[]'::jsonb)
  into v_teams
  from public.ppl_teams t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'team_id', p.team_id,
    'team_name', t.team_name,
    'sport', t.sport,
    'name', p.name,
    'father_name', p.father_name,
    'village', p.village,
    'mobile', p.mobile,
    'created_at', p.created_at
  ) order by t.sport, t.team_name, p.name), '[]'::jsonb)
  into v_players
  from public.ppl_players p
  join public.ppl_teams t on t.id = p.team_id;

  return jsonb_build_object('teams', v_teams, 'players', v_players);
end;
$$;

revoke all on function public.ppl_admin_sheet_export() from public, anon;
grant execute on function public.ppl_admin_sheet_export() to authenticated;

create or replace function public.ppl_admin_sheet_apply(
  p_team_changes jsonb default '[]'::jsonb,
  p_player_changes jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_change jsonb;
  v_action text;
  v_id uuid;
  v_team_id uuid;
  v_sport text;
  v_team_name text;
  v_village text;
  v_captain_name text;
  v_captain_phone text;
  v_status text;
  v_name text;
  v_father_name text;
  v_mobile text;
  v_team_count integer := 0;
  v_player_count integer := 0;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;
  if jsonb_typeof(coalesce(p_team_changes, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_player_changes, '[]'::jsonb)) <> 'array' then
    raise exception 'Changes must be supplied as JSON arrays.';
  end if;

  -- Teams: Action must be UPDATE or DELETE. Every update sends the full row.
  for v_change in select value from jsonb_array_elements(coalesce(p_team_changes, '[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;

    if v_id is null then
      raise exception 'A Team ID is required for every spreadsheet team change.';
    elsif v_action = 'DELETE' then
      select id, team_name, sport into v_team_id, v_team_name, v_sport
      from public.ppl_teams where id = v_id for update;
      if not found then raise exception 'Team % was not found.', v_id; end if;

      insert into public.ppl_audit(admin_user, action, team_id, details)
      values (auth.uid(), 'spreadsheet_team_deleted', null,
        jsonb_build_object('team_id', v_id, 'team_name', v_team_name, 'sport', v_sport));

      delete from public.ppl_teams where id = v_id;
      v_team_count := v_team_count + 1;

    elsif v_action = 'UPDATE' then
      v_sport := trim(coalesce(v_change->>'sport',''));
      v_team_name := trim(coalesce(v_change->>'team_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_captain_name := trim(coalesce(v_change->>'captain_name',''));
      v_captain_phone := trim(coalesce(v_change->>'captain_phone',''));
      v_status := trim(coalesce(v_change->>'status',''));

      if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Invalid sport for team %.', v_id; end if;
      if length(v_team_name) not between 2 and 80 then raise exception 'Invalid team name for team %.', v_id; end if;
      if length(v_village) not between 2 and 80 then raise exception 'Invalid village for team %.', v_id; end if;
      if length(v_captain_name) not between 2 and 100 then raise exception 'Invalid captain name for team %.', v_id; end if;
      if v_captain_phone = '' then raise exception 'Captain mobile is required for team %.', v_id; end if;
      if v_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status for team %.', v_id; end if;

      update public.ppl_teams
      set sport = v_sport,
          team_name = v_team_name,
          village = v_village,
          captain_name = v_captain_name,
          captain_phone = v_captain_phone,
          status = v_status
      where id = v_id;
      if not found then raise exception 'Team % was not found.', v_id; end if;

      insert into public.ppl_audit(admin_user, action, team_id, details)
      values (auth.uid(), 'spreadsheet_team_updated', v_id,
        jsonb_build_object('sport', v_sport, 'team_name', v_team_name, 'status', v_status));
      v_team_count := v_team_count + 1;
    else
      raise exception 'Invalid team Action for %: use UPDATE or DELETE.', v_id;
    end if;
  end loop;

  -- Players: Team ID is a read-only relationship; edit player details or delete the row.
  for v_change in select value from jsonb_array_elements(coalesce(p_player_changes, '[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;

    if v_id is null then
      raise exception 'A Player ID is required for every spreadsheet player change.';
    end if;

    select team_id into v_team_id from public.ppl_players where id = v_id for update;
    if not found then raise exception 'Player % was not found.', v_id; end if;

    if v_action = 'DELETE' then
      insert into public.ppl_audit(admin_user, action, team_id, details)
      values (auth.uid(), 'spreadsheet_player_deleted', v_team_id,
        jsonb_build_object('player_id', v_id));
      delete from public.ppl_players where id = v_id;
      v_player_count := v_player_count + 1;

    elsif v_action = 'UPDATE' then
      v_name := trim(coalesce(v_change->>'name',''));
      v_father_name := trim(coalesce(v_change->>'father_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_mobile := nullif(trim(coalesce(v_change->>'mobile','')), '');

      if length(v_name) not between 2 and 100 then raise exception 'Invalid player name for player %.', v_id; end if;
      if length(v_father_name) not between 2 and 100 then raise exception 'Invalid father name for player %.', v_id; end if;
      if length(v_village) not between 2 and 80 then raise exception 'Invalid player village for player %.', v_id; end if;
      if v_mobile is not null and length(regexp_replace(v_mobile, '\D', '', 'g')) not between 10 and 15 then
        raise exception 'Invalid player mobile for player %.', v_id;
      end if;

      update public.ppl_players
      set name = v_name, father_name = v_father_name, village = v_village, mobile = v_mobile
      where id = v_id;

      insert into public.ppl_audit(admin_user, action, team_id, details)
      values (auth.uid(), 'spreadsheet_player_updated', v_team_id,
        jsonb_build_object('player_id', v_id, 'name', v_name));
      v_player_count := v_player_count + 1;
    else
      raise exception 'Invalid player Action for %: use UPDATE or DELETE.', v_id;
    end if;

    update public.ppl_teams t
    set duplicate_review = exists (
      select 1 from public.ppl_duplicate_flags f
      where f.registration_team_id = t.id and f.resolution = 'Pending'
    )
    where t.id = v_team_id;
  end loop;

  return jsonb_build_object(
    'teams_changed', v_team_count,
    'players_changed', v_player_count
  );
end;
$$;

revoke all on function public.ppl_admin_sheet_apply(jsonb, jsonb) from public, anon;
grant execute on function public.ppl_admin_sheet_apply(jsonb, jsonb) to authenticated;
