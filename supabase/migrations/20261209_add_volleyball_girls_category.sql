-- PPL-2026: treat girls' volleyball as a separate, fee-free competition category.
-- The canonical stored sport value is Volleyball-Girls.

CREATE OR REPLACE FUNCTION public.ppl_submit_team(p_sport text, p_team_name text, p_village text, p_captain_name text, p_captain_father_name text, p_captain_phone text, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_uid uuid := null; -- Public captain registration has no Supabase login.
  v_phone text;
  v_edit_code text;
  v_team_id uuid;
  v_registration_ref text;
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
  if v_phone ~ '^[0-9]{10}$' then
    v_phone := '+91' || v_phone;
  elsif v_phone ~ '^91[0-9]{10}$' then
    v_phone := '+' || v_phone;
  end if;
  if v_phone !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10-digit Indian captain mobile number.';
  end if;
  v_edit_code := right(regexp_replace(v_phone, '\D', '', 'g'), 10);
  if p_sport not in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if length(trim(coalesce(p_captain_father_name,''))) not between 2 and 100 then raise exception 'Captain father name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule before launch.';
  end if;

  insert into public.ppl_teams(captain_user, sport, team_name, village, captain_name, captain_father_name, captain_phone, captain_edit_token_hash)
  values (v_uid, p_sport, trim(p_team_name), trim(p_village), trim(p_captain_name), trim(p_captain_father_name), v_phone, encode(digest(v_edit_code, 'sha256'), 'hex'))
  returning id, registration_ref into v_team_id, v_registration_ref;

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
    'registration_code', v_registration_ref,
    'registration_ref', v_registration_ref,
    'duplicate_review', v_duplicate,
    'status', 'Pending',
    'security_key', v_edit_code
  );
end;
$function$

CREATE OR REPLACE FUNCTION public.ppl_assert_team_roster_rules(p_team_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sport text;
  v_captain_name text;
  v_captain_phone text;
  v_captain_raw text;
  v_captain_mobile text;
  v_minimum integer;
  v_player_count integer;
  v_total_member_count integer;
  v_missing_mobile_count integer;
  v_invalid_mobile_count integer;
  v_duplicate_mobile_count integer;
begin
  select t.sport, t.captain_name, t.captain_phone
    into v_sport, v_captain_name, v_captain_phone
  from public.ppl_teams t
  where t.id = p_team_id;

  if not found then return; end if;

  if length(trim(coalesce(v_captain_name,''))) not between 2 and 100 then
    raise exception 'A valid captain name is required to count the captain as a team member.';
  end if;

  v_minimum := case v_sport
    when 'Cricket' then 11
    when 'Volleyball' then 6
    when 'Volleyball-Girls' then 6
    when 'Shooting Ball' then 7
    else null
  end;
  if v_minimum is null then
    raise exception 'Team % has an invalid sport.', p_team_id;
  end if;

  v_captain_raw := regexp_replace(coalesce(v_captain_phone, ''), '\D', '', 'g');
  v_captain_mobile := case
    when length(v_captain_raw) = 12 and left(v_captain_raw, 2) = '91' then right(v_captain_raw, 10)
    else v_captain_raw
  end;

  if length(v_captain_mobile) <> 10
     or v_captain_mobile !~ '^[6-9][0-9]{9}$'
     or v_captain_mobile ~ '^([0-9])\\1+$'
     or v_captain_mobile in ('0123456789','1234567890') then
    raise exception 'Enter a valid 10-digit Indian captain mobile number. Placeholder numbers such as 0000000000 are not accepted.';
  end if;

  with player_mobiles as (
    select regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g') as digits
    from public.ppl_players p
    where p.team_id = p_team_id
  ),
  normalised as (
    select digits,
      case when length(digits) = 12 and left(digits, 2) = '91' then right(digits, 10) else digits end as canonical
    from player_mobiles
  )
  select
    (select count(*)::integer from player_mobiles),
    (select count(*)::integer from normalised where nullif(digits, '') is null),
    (select count(*)::integer from normalised
      where digits <> ''
        and (
          length(digits) not between 10 and 15
          or digits ~ '^([0-9])\1+$'
          or canonical ~ '^([0-9])\1+$'
          or digits in ('0123456789','1234567890')
          or canonical in ('0123456789','1234567890')
          or (length(canonical) = 10 and canonical !~ '^[6-9][0-9]{9}$')
          or left(digits, 1) = '0'
        )
    )
  into v_player_count, v_missing_mobile_count, v_invalid_mobile_count;

  v_total_member_count := v_player_count + 1;
  if v_total_member_count < v_minimum then
    raise exception '% teams require at least % total members, including the captain. This team has % player entries plus the captain (% total).',
      v_sport, v_minimum, v_player_count, v_total_member_count;
  end if;

  if v_sport = 'Cricket' and v_missing_mobile_count > 0 then
    raise exception 'Every Cricket player must have a mobile number. % player(s) are missing one.', v_missing_mobile_count;
  end if;
  if v_invalid_mobile_count > 0 then
    raise exception 'One or more player mobile numbers are invalid. Use a real 10 to 15 digit number; repeated-digit placeholders such as 0000000000 are not accepted.';
  end if;

  with all_mobiles as (
    select v_captain_mobile as mobile
    union all
    select case
      when length(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')) = 12
        and left(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 2) = '91'
      then right(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 10)
      else regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')
    end as mobile
    from public.ppl_players p
    where p.team_id = p_team_id
      and nullif(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), '') is not null
  )
  select count(*)::integer
  into v_duplicate_mobile_count
  from (
    select mobile
    from all_mobiles
    group by mobile
    having count(*) > 1
  ) duplicated;

  if v_duplicate_mobile_count > 0 then
    raise exception 'A mobile number is repeated within this team, including the captain. Enter a separate valid number for each person.';
  end if;
end;
$function$

CREATE OR REPLACE FUNCTION public.ppl_admin_sheet_apply(p_team_changes jsonb DEFAULT '[]'::jsonb, p_player_changes jsonb DEFAULT '[]'::jsonb, p_fixture_changes jsonb DEFAULT '[]'::jsonb, p_result_changes jsonb DEFAULT '[]'::jsonb, p_announcement_changes jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_change jsonb;
  v_action text;
  v_id uuid;
  v_team_id uuid;
  v_sport text;
  v_team_name text;
  v_village text;
  v_captain_name text;
  v_captain_father_name text;
  v_captain_phone text;
  v_status text;
  v_name text;
  v_father_name text;
  v_mobile text;
  v_title text;
  v_body text;
  v_team_a text;
  v_team_b text;
  v_round_name text;
  v_venue text;
  v_score_a text;
  v_score_b text;
  v_result_text text;
  v_match_date timestamptz;
  v_match_time time;
  v_group_name text;
  v_round_order integer;
  v_match_number integer;
  v_match_key text;
  v_next_match_key text;
  v_next_slot text;
  v_is_bye boolean;
  v_winner_team text;
  v_published boolean;
  v_team_count integer := 0;
  v_player_count integer := 0;
  v_fixture_count integer := 0;
  v_result_count integer := 0;
  v_announcement_count integer := 0;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;

  if jsonb_typeof(coalesce(p_team_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_player_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_fixture_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_result_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_announcement_changes,'[]'::jsonb)) <> 'array' then
    raise exception 'Changes must be supplied as JSON arrays.';
  end if;

  -- Teams: update/delete existing registrations. New registrations use the public form.
  for v_change in select value from jsonb_array_elements(coalesce(p_team_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    if v_id is null then raise exception 'Team ID is required for spreadsheet team changes.'; end if;

    if v_action = 'DELETE' then
      select id,team_name,sport into v_team_id,v_team_name,v_sport
      from public.ppl_teams where id=v_id for update;
      if not found then raise exception 'Team % was not found.',v_id; end if;
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_team_deleted',null,
        jsonb_build_object('team_id',v_id,'team_name',v_team_name,'sport',v_sport));
      delete from public.ppl_teams where id=v_id;
      v_team_count := v_team_count+1;

    elsif v_action = 'UPDATE' then
      v_sport := trim(coalesce(v_change->>'sport',''));
      v_team_name := trim(coalesce(v_change->>'team_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_captain_name := trim(coalesce(v_change->>'captain_name',''));
      v_captain_father_name := trim(coalesce(v_change->>'captain_father_name',''));
      -- Older connector copies may not send this field; preserve the database value.
      if v_captain_father_name = '' then
        select captain_father_name into v_captain_father_name
        from public.ppl_teams where id=v_id;
      end if;
      v_captain_phone := regexp_replace(trim(coalesce(v_change->>'captain_phone','')),'[^0-9+]','','g');
      if v_captain_phone ~ '^[6-9][0-9]{9}$' then
        v_captain_phone := '+91' || v_captain_phone;
      elsif v_captain_phone ~ '^91[6-9][0-9]{9}$' then
        v_captain_phone := '+' || v_captain_phone;
      end if;
      if v_captain_phone !~ '^\+91[6-9][0-9]{9}$' then
        raise exception 'Captain mobile must be a valid 10-digit Indian number for team %.',v_id;
      end if;
      v_status := trim(coalesce(v_change->>'status',''));
      if v_sport not in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls') then raise exception 'Invalid sport for team %.',v_id; end if;
      if length(v_team_name) not between 2 and 80 then raise exception 'Invalid team name for team %.',v_id; end if;
      if length(v_village) not between 2 and 80 then raise exception 'Invalid village for team %.',v_id; end if;
      if length(v_captain_name) not between 2 and 100 then raise exception 'Invalid captain name for team %.',v_id; end if;
      if length(coalesce(v_captain_father_name,'')) not between 2 and 100 then
        raise exception 'Invalid captain father name for team %.',v_id;
      end if;
      if v_captain_phone='' then raise exception 'Captain mobile is required for team %.',v_id; end if;
      if v_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status for team %.',v_id; end if;
      update public.ppl_teams
      set sport=v_sport,team_name=v_team_name,village=v_village,
          captain_name=v_captain_name,captain_father_name=v_captain_father_name,
          captain_phone=v_captain_phone,
          captain_edit_token_hash=encode(digest(right(regexp_replace(v_captain_phone,'\D','','g'),10),'sha256'),'hex'),
          status=v_status
      where id=v_id;
      if not found then raise exception 'Team % was not found.',v_id; end if;
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_team_updated',v_id,
        jsonb_build_object('sport',v_sport,'team_name',v_team_name,'status',v_status));
      v_team_count := v_team_count+1;
    else
      raise exception 'Invalid team Action for %: use UPDATE or DELETE.',v_id;
    end if;
  end loop;

  -- Players: update/delete existing roster rows. Team ID remains a fixed relationship.
  for v_change in select value from jsonb_array_elements(coalesce(p_player_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    if v_id is null then raise exception 'Player ID is required for spreadsheet player changes.'; end if;
    select team_id into v_team_id from public.ppl_players where id=v_id for update;
    if not found then raise exception 'Player % was not found.',v_id; end if;

    if v_action = 'DELETE' then
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_player_deleted',v_team_id,jsonb_build_object('player_id',v_id));
      delete from public.ppl_players where id=v_id;
      v_player_count := v_player_count+1;

    elsif v_action = 'UPDATE' then
      v_name := trim(coalesce(v_change->>'name',''));
      v_father_name := trim(coalesce(v_change->>'father_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_mobile := nullif(trim(coalesce(v_change->>'mobile','')),'');
      if length(v_name) not between 2 and 100 then raise exception 'Invalid player name for player %.',v_id; end if;
      if length(v_father_name) not between 2 and 100 then raise exception 'Invalid father name for player %.',v_id; end if;
      if length(v_village) not between 2 and 80 then raise exception 'Invalid player village for player %.',v_id; end if;
      if v_mobile is not null and length(regexp_replace(v_mobile,'\D','','g')) not between 10 and 15 then
        raise exception 'Invalid player mobile for player %.',v_id;
      end if;
      update public.ppl_players set name=v_name,father_name=v_father_name,village=v_village,mobile=v_mobile where id=v_id;
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_player_updated',v_team_id,jsonb_build_object('player_id',v_id,'name',v_name));
      v_player_count := v_player_count+1;
    else
      raise exception 'Invalid player Action for %: use UPDATE or DELETE.',v_id;
    end if;

    update public.ppl_teams t
    set duplicate_review=exists(
      select 1 from public.ppl_duplicate_flags f
      where f.registration_team_id=t.id and f.resolution='Pending'
    )
    where t.id=v_team_id;
  end loop;

  -- Fixtures: add/update/delete.
  for v_change in select value from jsonb_array_elements(coalesce(p_fixture_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    v_sport := trim(coalesce(v_change->>'sport',''));
    v_round_name := nullif(trim(coalesce(v_change->>'round_name','')),'');
    v_group_name := nullif(trim(coalesce(v_change->>'group_name','')),'');
    v_round_order := nullif(v_change->>'round_order','')::integer;
    v_match_number := nullif(v_change->>'match_number','')::integer;
    v_match_key := nullif(trim(coalesce(v_change->>'match_key','')),'');
    v_next_match_key := nullif(trim(coalesce(v_change->>'next_match_key','')),'');
    v_next_slot := nullif(trim(coalesce(v_change->>'next_slot','')),'');
    v_is_bye := coalesce((v_change->>'is_bye')::boolean,false);
    v_team_a := nullif(trim(coalesce(v_change->>'team_a','')),'');
    v_team_b := nullif(trim(coalesce(v_change->>'team_b','')),'');
    v_match_date := nullif(v_change->>'match_date','')::timestamptz;
    v_match_time := nullif(v_change->>'match_time','')::time;
    v_venue := nullif(trim(coalesce(v_change->>'venue','')),'');
    v_published := coalesce((v_change->>'published')::boolean,false);
    if v_sport not in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls') then raise exception 'Select a valid sport for fixture.'; end if;

    if v_action='ADD' then
      insert into public.ppl_fixtures(
        sport,round_name,group_name,round_order,match_number,match_key,
        team_a,team_b,match_date,match_time,venue,next_match_key,next_slot,is_bye,published
      )
      values(
        v_sport,v_round_name,v_group_name,v_round_order,v_match_number,v_match_key,
        v_team_a,v_team_b,v_match_date,v_match_time,v_venue,v_next_match_key,v_next_slot,v_is_bye,v_published
      )
      returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Fixture ID is required for update.'; end if;
      update public.ppl_fixtures set
        sport=v_sport,round_name=v_round_name,group_name=v_group_name,
        round_order=v_round_order,match_number=v_match_number,match_key=v_match_key,
        team_a=v_team_a,team_b=v_team_b,match_date=v_match_date,match_time=v_match_time,venue=v_venue,
        next_match_key=v_next_match_key,next_slot=v_next_slot,is_bye=v_is_bye,published=v_published
      where id=v_id;
      if not found then raise exception 'Fixture % was not found.',v_id; end if;
    elsif v_action='DELETE' then
      if v_id is null then raise exception 'Fixture ID is required for delete.'; end if;
      delete from public.ppl_fixtures where id=v_id;
      if not found then raise exception 'Fixture % was not found.',v_id; end if;
    else raise exception 'Invalid fixture Action: use ADD, UPDATE or DELETE.'; end if;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'spreadsheet_fixture_'||lower(v_action),null,jsonb_build_object('fixture_id',v_id,'sport',v_sport));
    v_fixture_count := v_fixture_count+1;
  end loop;

  -- Re-run BYE advancement after all fixture rows are inserted, because their
  -- destination match may appear later in the same spreadsheet batch.
  UPDATE public.ppl_fixtures
     SET team_a = team_a
   WHERE is_bye = true AND team_a IS NOT NULL
     AND next_match_key IS NOT NULL AND next_slot IS NOT NULL;

  -- Results: add/update/delete.
  for v_change in select value from jsonb_array_elements(coalesce(p_result_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    v_sport := trim(coalesce(v_change->>'sport',''));
    v_team_a := nullif(trim(coalesce(v_change->>'team_a','')),'');
    v_team_b := nullif(trim(coalesce(v_change->>'team_b','')),'');
    v_score_a := nullif(trim(coalesce(v_change->>'score_a','')),'');
    v_score_b := nullif(trim(coalesce(v_change->>'score_b','')),'');
    v_result_text := nullif(trim(coalesce(v_change->>'result_text','')),'');
    v_match_key := nullif(trim(coalesce(v_change->>'match_key','')),'');
    v_winner_team := nullif(trim(coalesce(v_change->>'winner_team','')),'');
    v_match_date := nullif(v_change->>'match_date','')::timestamptz;
    v_published := coalesce((v_change->>'published')::boolean,false);
    if v_sport not in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls') then raise exception 'Select a valid sport for result.'; end if;

    if v_action='ADD' then
      insert into public.ppl_results(
        sport,team_a,team_b,score_a,score_b,result_text,match_date,published,match_key,winner_team
      )
      values(
        v_sport,v_team_a,v_team_b,v_score_a,v_score_b,v_result_text,v_match_date,v_published,v_match_key,v_winner_team
      )
      returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Result ID is required for update.'; end if;
      update public.ppl_results set sport=v_sport,team_a=v_team_a,team_b=v_team_b,
        score_a=v_score_a,score_b=v_score_b,result_text=v_result_text,match_date=v_match_date,
        published=v_published,match_key=v_match_key,winner_team=v_winner_team
      where id=v_id;
      if not found then raise exception 'Result % was not found.',v_id; end if;
    elsif v_action='DELETE' then
      if v_id is null then raise exception 'Result ID is required for delete.'; end if;
      delete from public.ppl_results where id=v_id;
      if not found then raise exception 'Result % was not found.',v_id; end if;
    else raise exception 'Invalid result Action: use ADD, UPDATE or DELETE.'; end if;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'spreadsheet_result_'||lower(v_action),null,jsonb_build_object('result_id',v_id,'sport',v_sport));
    v_result_count := v_result_count+1;
  end loop;

  -- Announcements: add/update/delete.
  for v_change in select value from jsonb_array_elements(coalesce(p_announcement_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    v_title := trim(coalesce(v_change->>'title',''));
    v_body := trim(coalesce(v_change->>'body',''));
    v_published := coalesce((v_change->>'published')::boolean,false);

    if v_action='ADD' then
      if length(v_title)<2 or v_body='' then raise exception 'Announcement title and body are required.'; end if;
      insert into public.ppl_announcements(title,body,published) values(v_title,v_body,v_published) returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Announcement ID is required for update.'; end if;
      if length(v_title)<2 or v_body='' then raise exception 'Announcement title and body are required.'; end if;
      update public.ppl_announcements set title=v_title,body=v_body,published=v_published where id=v_id;
      if not found then raise exception 'Announcement % was not found.',v_id; end if;
    elsif v_action='DELETE' then
      if v_id is null then raise exception 'Announcement ID is required for delete.'; end if;
      delete from public.ppl_announcements where id=v_id;
      if not found then raise exception 'Announcement % was not found.',v_id; end if;
    else raise exception 'Invalid announcement Action: use ADD, UPDATE or DELETE.'; end if;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'spreadsheet_announcement_'||lower(v_action),null,
      jsonb_build_object('announcement_id',v_id,'title',v_title));
    v_announcement_count := v_announcement_count+1;
  end loop;

  return jsonb_build_object(
    'teams_changed',v_team_count,
    'players_changed',v_player_count,
    'fixtures_changed',v_fixture_count,
    'results_changed',v_result_count,
    'announcements_changed',v_announcement_count
  );
end;
$function$

CREATE OR REPLACE FUNCTION public.ppl_enforce_team_confirmation_verification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.captain_phone is distinct from old.captain_phone
     or new.captain_name is distinct from old.captain_name
     or new.captain_father_name is distinct from old.captain_father_name then
    new.captain_verified_at := null;
    new.captain_verified_by := null;
    new.captain_verification_method := null;
    if new.status = 'Confirmed' then
      new.status := 'Pending';
    end if;
  end if;

  if new.status is distinct from old.status
     and new.status = 'Confirmed'
     and (new.captain_verified_at is null or (new.sport <> 'Volleyball-Girls' and new.payment_verified_at is null)) then
    raise exception 'Verify the captain WhatsApp number and the entry-fee payment before confirming this team.';
  end if;

  return new;
end;
$function$


comment on function public.ppl_submit_team(text,text,text,text,text,text,jsonb) is
  'Public PPL registration; includes Volleyball-Girls as a separate fee-free category.';
comment on function public.ppl_assert_team_roster_rules(uuid) is
  'Enforces roster size and mobile rules for all PPL sports, including Volleyball-Girls.';