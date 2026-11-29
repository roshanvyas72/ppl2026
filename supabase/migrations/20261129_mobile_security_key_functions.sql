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
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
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
$function$;

CREATE OR REPLACE FUNCTION public.ppl_captain_edit_load(p_registration_code text, p_edit_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_team public.ppl_teams%rowtype;
  v_players jsonb;
  v_reference text;
  v_ref_count integer;
begin
  v_reference := upper(trim(coalesce(p_registration_code,'')));
  if v_reference = '' or trim(coalesce(p_edit_code,'')) !~ '^[6-9][0-9]{9}$' then
    raise exception 'Enter the 8-character registration reference and the captain mobile security key (10 digits).';
  end if;

  if v_reference ~ '^PPL26-[0-9A-F]{8}$' then
    select count(*) into v_ref_count
    from public.ppl_teams t
    where 'PPL26-' || upper(substr(replace(t.id::text,'-',''),1,8)) = v_reference
      and t.captain_edit_token_hash = encode(digest(trim(p_edit_code),'sha256'),'hex');
    if v_ref_count > 1 then
      raise exception 'This old reference is shared by more than one team. Please get the new 8-character reference from the organisers.';
    end if;
    select * into v_team
    from public.ppl_teams t
    where 'PPL26-' || upper(substr(replace(t.id::text,'-',''),1,8)) = v_reference
      and t.captain_edit_token_hash = encode(digest(trim(p_edit_code),'sha256'),'hex')
    limit 1;
  else
    if v_reference !~ '^[0-9A-F]{8}$' then
      raise exception 'Registration reference must contain 8 characters.';
    end if;
    select * into v_team
    from public.ppl_teams t
    where t.registration_ref = v_reference
      and t.captain_edit_token_hash = encode(digest(trim(p_edit_code),'sha256'),'hex')
    limit 1;
  end if;

  if not found then raise exception 'Registration reference or captain mobile security key is incorrect.'; end if;
  if v_team.status='Rejected' then raise exception 'This registration is rejected. Please contact the organisers.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'name',p.name,'father_name',p.father_name,'village',p.village,'mobile',coalesce(p.mobile,'')
  ) order by p.created_at,p.id),'[]'::jsonb)
  into v_players from public.ppl_players p where p.team_id=v_team.id;

  return jsonb_build_object(
    'team',jsonb_build_object('id',v_team.id,'registration_ref',v_team.registration_ref,
      'sport',v_team.sport,'team_name',v_team.team_name,
      'village',v_team.village,'captain_name',v_team.captain_name,'captain_father_name',v_team.captain_father_name,
      'captain_phone',v_team.captain_phone,'status',v_team.status),
    'players',v_players
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.ppl_captain_edit_team(p_registration_code text, p_edit_code text, p_team jsonb, p_players jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_team public.ppl_teams%rowtype;
  v_change jsonb;
  v_player public.ppl_players%rowtype;
  v_player_id uuid;
  v_mobile text;
  v_phone text;
  v_name text;
  v_father text;
  v_captain_father text;
  v_village text;
  v_match_id uuid;
  v_match_reason text;
  v_duplicate boolean:=false;
  v_reference text;
  v_ref_count integer;
begin
  v_reference := upper(trim(coalesce(p_registration_code,'')));
  if trim(coalesce(p_edit_code,'')) !~ '^[6-9][0-9]{9}$' or v_reference='' then
    raise exception 'Enter the registration reference and captain mobile security key (10 digits).';
  end if;
  if jsonb_typeof(p_team)<>'object' then raise exception 'Team details are missing.'; end if;
  if jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>40 then
    raise exception 'A team must contain between 1 and 40 player entries.';
  end if;

  if v_reference ~ '^PPL26-[0-9A-F]{8}$' then
    select count(*) into v_ref_count from public.ppl_teams t
    where 'PPL26-'||upper(substr(replace(t.id::text,'-',''),1,8))=v_reference
      and t.captain_edit_token_hash=encode(digest(trim(p_edit_code),'sha256'),'hex');
    if v_ref_count>1 then
      raise exception 'This old reference is shared by more than one team. Please get the new 8-character reference from the organisers.';
    end if;
    select * into v_team from public.ppl_teams t
    where 'PPL26-'||upper(substr(replace(t.id::text,'-',''),1,8))=v_reference
      and t.captain_edit_token_hash=encode(digest(trim(p_edit_code),'sha256'),'hex')
    for update;
  else
    if v_reference !~ '^[0-9A-F]{8}$' then raise exception 'Registration reference must contain 8 characters.'; end if;
    select * into v_team from public.ppl_teams t
    where t.registration_ref=v_reference
      and t.captain_edit_token_hash=encode(digest(trim(p_edit_code),'sha256'),'hex')
    for update;
  end if;
  if not found then raise exception 'Registration reference or captain mobile security key is incorrect.'; end if;
  if v_team.status='Rejected' then raise exception 'This registration is rejected. Please contact the organisers.'; end if;

  v_phone:=regexp_replace(trim(coalesce(p_team->>'captain_phone','')),'[^0-9+]','','g');
  if v_phone~'^[0-9]{10}$' then v_phone:='+91'||v_phone;
  elsif v_phone~'^91[0-9]{10}$' then v_phone:='+'||v_phone; end if;
  if v_phone!~'^\+91[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit Indian captain mobile number.'; end if;

  v_name:=trim(coalesce(p_team->>'team_name',''));
  v_village:=trim(coalesce(p_team->>'village',''));
  v_father:=trim(coalesce(p_team->>'captain_name',''));
  v_captain_father:=trim(coalesce(p_team->>'captain_father_name',''));
  if length(v_name) not between 2 and 80 then raise exception 'Team name must be 2 to 80 characters.'; end if;
  if length(v_village) not between 2 and 80 then raise exception 'Captain village must be 2 to 80 characters.'; end if;
  if length(v_father) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if length(v_captain_father) not between 2 and 100 then raise exception 'Captain father name is required.'; end if;

  -- Remove rows removed in the form before inserting any newly added player rows.
  delete from public.ppl_players p
  where p.team_id=v_team.id
    and not exists(
      select 1 from jsonb_array_elements(p_players) x
      where nullif(x->>'id','')::uuid=p.id
    );

  update public.ppl_teams
  set team_name=v_name,village=v_village,captain_name=v_father,captain_father_name=v_captain_father,captain_phone=v_phone,
      captain_edit_token_hash=encode(digest(right(regexp_replace(v_phone,'\D','','g'),10),'sha256'),'hex'),
      status=case when status='Confirmed' then 'Pending' else status end
  where id=v_team.id;

  -- Recalculate duplicate flags for the edited team's whole roster.
  delete from public.ppl_duplicate_flags where registration_team_id=v_team.id;

  for v_change in select value from jsonb_array_elements(p_players)
  loop
    v_player_id:=nullif(v_change->>'id','')::uuid;
    v_name:=trim(coalesce(v_change->>'name',''));
    v_father:=trim(coalesce(v_change->>'father_name',''));
    v_village:=trim(coalesce(v_change->>'village',''));
    v_mobile:=regexp_replace(coalesce(v_change->>'mobile',''),'\D','','g');
    if length(v_name) not between 2 and 100 or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80 then
      raise exception 'Each player needs a valid name, father name and village.';
    end if;
    if v_mobile<>'' and length(v_mobile) not between 10 and 15 then raise exception 'Enter a valid player mobile number or leave it blank.'; end if;

    if v_player_id is not null then
      update public.ppl_players set name=v_name,father_name=v_father,village=v_village,mobile=nullif(v_mobile,'')
      where id=v_player_id and team_id=v_team.id;
      if not found then raise exception 'One of the player entries does not belong to this team.'; end if;
    else
      insert into public.ppl_players(team_id,name,father_name,village,mobile)
      values(v_team.id,v_name,v_father,v_village,nullif(v_mobile,''));
    end if;
  end loop;

  for v_player in select * from public.ppl_players p where p.team_id=v_team.id order by p.created_at,p.id
  loop
    v_match_id:=null; v_match_reason:=null;
    select p.id,
      case
        when v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'\D','','g')=regexp_replace(v_player.mobile,'\D','','g') then 'Same mobile number'
        when lower(trim(p.name))=lower(trim(v_player.name)) and lower(trim(p.father_name))=lower(trim(v_player.father_name))
          and lower(trim(p.village))=lower(trim(v_player.village)) then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_match_id,v_match_reason
    from public.ppl_players p join public.ppl_teams other_team on other_team.id=p.team_id
    where p.team_id<>v_team.id and other_team.status<>'Rejected'
      and (
        (v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'\D','','g')=regexp_replace(v_player.mobile,'\D','','g'))
        or (lower(trim(p.name))=lower(trim(v_player.name)) and lower(trim(p.father_name))=lower(trim(v_player.father_name))
          and lower(trim(p.village))=lower(trim(v_player.village)))
        or (similarity(lower(p.name),lower(v_player.name))>=0.72 and similarity(lower(p.father_name),lower(v_player.father_name))>=0.72
          and lower(trim(p.village))=lower(trim(v_player.village)))
      )
    order by case
      when v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'\D','','g')=regexp_replace(v_player.mobile,'\D','','g') then 1
      when lower(trim(p.name))=lower(trim(v_player.name)) and lower(trim(p.father_name))=lower(trim(v_player.father_name))
        and lower(trim(p.village))=lower(trim(v_player.village)) then 2 else 3 end,
      p.created_at desc
    limit 1;

    if v_match_id is null then
      select p.id into v_match_id from public.ppl_players p
      where p.team_id=v_team.id and (p.created_at,p.id)<(v_player.created_at,v_player.id)
        and (
          (v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'\D','','g')=regexp_replace(v_player.mobile,'\D','','g'))
          or (lower(trim(p.name))=lower(trim(v_player.name)) and lower(trim(p.father_name))=lower(trim(v_player.father_name))
            and lower(trim(p.village))=lower(trim(v_player.village)))
          or (similarity(lower(p.name),lower(v_player.name))>=0.72 and similarity(lower(p.father_name),lower(v_player.father_name))>=0.72
            and lower(trim(p.village))=lower(trim(v_player.village)))
        )
      order by p.created_at,p.id limit 1;
      if v_match_id is not null then v_match_reason:='Repeated identity within this submitted roster'; end if;
    end if;

    if v_match_id is not null then
      v_duplicate:=true;
      insert into public.ppl_duplicate_flags(registration_team_id,submitted_player_id,matched_player_id,reason)
      values(v_team.id,v_player.id,v_match_id,v_match_reason);
    end if;
  end loop;

  update public.ppl_teams set duplicate_review=v_duplicate where id=v_team.id;
  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(null,'captain_team_edited',v_team.id,jsonb_build_object('player_count',jsonb_array_length(p_players),'previous_status',v_team.status));
  return jsonb_build_object(
    'team_id',v_team.id,
    'registration_code',v_team.registration_ref,
    'registration_ref',v_team.registration_ref,
    'security_key',right(regexp_replace(v_phone,'\D','','g'),10),
    'status',(select status from public.ppl_teams where id=v_team.id),
    'duplicate_review',v_duplicate,
    'player_count',(select count(*) from public.ppl_players where team_id=v_team.id)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.ppl_admin_sheet_export()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_teams jsonb;
  v_players jsonb;
  v_fixtures jsonb;
  v_results jsonb;
  v_announcements jsonb;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'sport',t.sport,'team_name',t.team_name,'village',t.village,
    'captain_name',t.captain_name,'captain_father_name',t.captain_father_name,
    'captain_phone',t.captain_phone,'registration_ref',t.registration_ref,
    'status',t.status,'duplicate_review',t.duplicate_review,'created_at',t.created_at,
    'player_count',(select count(*) from public.ppl_players p where p.team_id=t.id)
  ) order by t.created_at desc),'[]'::jsonb)
  into v_teams from public.ppl_teams t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'team_id',p.team_id,'team_name',t.team_name,'sport',t.sport,
    'name',p.name,'father_name',p.father_name,'village',p.village,
    'mobile',p.mobile,'created_at',p.created_at
  ) order by t.sport,t.team_name,p.name),'[]'::jsonb)
  into v_players from public.ppl_players p join public.ppl_teams t on t.id=p.team_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'sport',f.sport,'round_name',f.round_name,'team_a',f.team_a,
    'team_b',f.team_b,'match_date',f.match_date,'venue',f.venue,'published',f.published
  ) order by f.match_date nulls last),'[]'::jsonb)
  into v_fixtures from public.ppl_fixtures f;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'sport',r.sport,'team_a',r.team_a,'team_b',r.team_b,
    'score_a',r.score_a,'score_b',r.score_b,'result_text',r.result_text,
    'match_date',r.match_date,'published',r.published
  ) order by r.match_date desc nulls last),'[]'::jsonb)
  into v_results from public.ppl_results r;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'title',a.title,'body',a.body,'published',a.published,'created_at',a.created_at
  ) order by a.created_at desc),'[]'::jsonb)
  into v_announcements from public.ppl_announcements a;

  return jsonb_build_object(
    'teams',v_teams,'players',v_players,'fixtures',v_fixtures,
    'results',v_results,'announcements',v_announcements
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.ppl_admin_sheet_apply(p_team_changes jsonb DEFAULT '[]'::jsonb, p_player_changes jsonb DEFAULT '[]'::jsonb, p_fixture_changes jsonb DEFAULT '[]'::jsonb, p_result_changes jsonb DEFAULT '[]'::jsonb, p_announcement_changes jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
      if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Invalid sport for team %.',v_id; end if;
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
    v_team_a := nullif(trim(coalesce(v_change->>'team_a','')),'');
    v_team_b := nullif(trim(coalesce(v_change->>'team_b','')),'');
    v_match_date := nullif(v_change->>'match_date','')::timestamptz;
    v_venue := nullif(trim(coalesce(v_change->>'venue','')),'');
    v_published := coalesce((v_change->>'published')::boolean,false);
    if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport for fixture.'; end if;

    if v_action='ADD' then
      insert into public.ppl_fixtures(sport,round_name,team_a,team_b,match_date,venue,published)
      values(v_sport,v_round_name,v_team_a,v_team_b,v_match_date,v_venue,v_published)
      returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Fixture ID is required for update.'; end if;
      update public.ppl_fixtures set sport=v_sport,round_name=v_round_name,team_a=v_team_a,
        team_b=v_team_b,match_date=v_match_date,venue=v_venue,published=v_published where id=v_id;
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
    v_match_date := nullif(v_change->>'match_date','')::timestamptz;
    v_published := coalesce((v_change->>'published')::boolean,false);
    if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport for result.'; end if;

    if v_action='ADD' then
      insert into public.ppl_results(sport,team_a,team_b,score_a,score_b,result_text,match_date,published)
      values(v_sport,v_team_a,v_team_b,v_score_a,v_score_b,v_result_text,v_match_date,v_published)
      returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Result ID is required for update.'; end if;
      update public.ppl_results set sport=v_sport,team_a=v_team_a,team_b=v_team_b,
        score_a=v_score_a,score_b=v_score_b,result_text=v_result_text,match_date=v_match_date,published=v_published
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
$function$;