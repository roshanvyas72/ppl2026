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
  v_minimum_players integer;
  v_request_id uuid;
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

  -- Stage captain changes on already-confirmed teams. The current public roster
  -- remains untouched until an organiser approves the request.
  if v_team.status = 'Confirmed' then
    v_minimum_players := case v_team.sport
      when 'Cricket' then 11
      when 'Volleyball' then 6
      when 'Volleyball-Girls' then 6
      when 'Shooting Ball' then 7
      else 999
    end;
    if jsonb_array_length(p_players) + 1 < v_minimum_players then
      raise exception 'The proposed roster does not meet the minimum player requirement for this sport.';
    end if;

    for v_change in select value from jsonb_array_elements(p_players)
    loop
      v_player_id := nullif(v_change->>'id','')::uuid;
      v_name := trim(coalesce(v_change->>'name',''));
      v_father := trim(coalesce(v_change->>'father_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_mobile := regexp_replace(coalesce(v_change->>'mobile',''),'[^0-9]','','g');

      if length(v_name) not between 2 and 100
         or length(v_father) not between 2 and 100
         or length(v_village) not between 2 and 80
         or v_father !~ '[A-Za-zऀ-ॿ]'
         or lower(regexp_replace(v_father,'[^A-Za-zऀ-ॿ0-9]','','g')) in
           ('na','unknown','none','nil','notapplicable','notavailable','notknown','notgiven','notprovided','notdisclosed','undisclosed') then
        raise exception 'Each proposed player needs a real name, father name and village.';
      end if;
      if v_player_id is not null and not exists (
        select 1 from public.ppl_players p where p.id=v_player_id and p.team_id=v_team.id
      ) then
        raise exception 'One of the proposed players does not belong to this team.';
      end if;
      if v_team.sport='Cricket' and v_mobile='' then
        raise exception 'Every Cricket player must have a mobile number.';
      end if;
      if v_mobile<>'' and length(v_mobile) not between 10 and 15 then
        raise exception 'Enter a valid player mobile number or leave it blank.';
      end if;
    end loop;

    insert into public.ppl_team_change_requests(
      team_id,proposed_team,proposed_players,source,status,submitted_by,submitted_at
    )
    values(
      v_team.id,
      jsonb_build_object(
        'team_name',trim(coalesce(p_team->>'team_name','')),
        'village',trim(coalesce(p_team->>'village','')),
        'captain_name',trim(coalesce(p_team->>'captain_name','')),
        'captain_father_name',v_captain_father,
        'captain_phone',v_phone
      ),
      p_players,'captain','Pending',auth.uid(),now()
    )
    on conflict (team_id) where status='Pending'
    do update set
      proposed_team=excluded.proposed_team,
      proposed_players=excluded.proposed_players,
      source=excluded.source,
      submitted_by=excluded.submitted_by,
      submitted_at=excluded.submitted_at
    returning id into v_request_id;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(null,'captain_team_change_submitted',v_team.id,
      jsonb_build_object('request_id',v_request_id,'proposed_player_count',jsonb_array_length(p_players)));

    return jsonb_build_object(
      'team_id',v_team.id,
      'registration_code',v_team.registration_ref,
      'registration_ref',v_team.registration_ref,
      'review_pending',true,
      'status','Confirmed',
      'player_count',(select count(*) from public.ppl_players where team_id=v_team.id),
      'proposed_player_count',jsonb_array_length(p_players)
    );
  end if;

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