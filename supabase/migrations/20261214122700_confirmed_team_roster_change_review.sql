-- Keep previously confirmed teams visible during captain-submitted roster changes.
create table if not exists public.ppl_team_change_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.ppl_teams(id) on delete cascade,
  proposed_team jsonb not null,
  proposed_players jsonb not null,
  source text not null default 'captain' check (source in ('captain')),
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text
);
create unique index if not exists ppl_team_change_requests_one_pending_per_team
  on public.ppl_team_change_requests(team_id) where status='Pending';
create index if not exists ppl_team_change_requests_pending_time_idx
  on public.ppl_team_change_requests(submitted_at desc) where status='Pending';
alter table public.ppl_team_change_requests enable row level security;
revoke all on public.ppl_team_change_requests from public,anon,authenticated;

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

CREATE OR REPLACE FUNCTION public.ppl_admin_list_team_change_requests()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_requests jsonb;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'team_id',r.team_id,'team_name',t.team_name,'sport',t.sport,
    'team_status',t.status,'submitted_at',r.submitted_at,
    'proposed_team',r.proposed_team,'proposed_players',r.proposed_players,
    'current_player_count',(select count(*) from public.ppl_players p where p.team_id=t.id)
  ) order by r.submitted_at desc),'[]'::jsonb)
  into v_requests
  from public.ppl_team_change_requests r
  join public.ppl_teams t on t.id=r.team_id
  where r.status='Pending';
  return v_requests;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ppl_admin_review_team_change(p_request_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_request public.ppl_team_change_requests%rowtype;
  v_team public.ppl_teams%rowtype;
  v_change jsonb;
  v_player public.ppl_players%rowtype;
  v_player_id uuid;
  v_name text;
  v_father text;
  v_village text;
  v_mobile text;
  v_phone text;
  v_match_id uuid;
  v_match_reason text;
  v_duplicate boolean := false;
  v_count integer := 0;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_action not in ('approve','reject') then raise exception 'Choose approve or reject.'; end if;

  select * into v_request from public.ppl_team_change_requests where id=p_request_id for update;
  if not found then raise exception 'Roster change request not found.'; end if;
  if v_request.status<>'Pending' then raise exception 'This roster change request has already been reviewed.'; end if;
  select * into v_team from public.ppl_teams where id=v_request.team_id for update;
  if not found then raise exception 'The team no longer exists.'; end if;

  if p_action='reject' then
    update public.ppl_team_change_requests
    set status='Rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_note='Rejected by organiser'
    where id=v_request.id;
    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'captain_team_change_rejected',v_team.id,
      jsonb_build_object('request_id',v_request.id,'live_team_unchanged',true));
    return jsonb_build_object('request_id',v_request.id,'status','Rejected','team_status',v_team.status);
  end if;
  if v_team.status='Rejected' then raise exception 'A rejected team cannot have a roster update approved.'; end if;

  v_name:=trim(coalesce(v_request.proposed_team->>'team_name',''));
  v_village:=trim(coalesce(v_request.proposed_team->>'village',''));
  v_father:=trim(coalesce(v_request.proposed_team->>'captain_name',''));
  v_phone:=regexp_replace(trim(coalesce(v_request.proposed_team->>'captain_phone','')),'[^0-9+]','','g');
  if v_phone~'^[0-9]{10}$' then v_phone:='+91'||v_phone;
  elsif v_phone~'^91[0-9]{10}$' then v_phone:='+'||v_phone; end if;

  if length(v_name) not between 2 and 80
     or length(v_village) not between 2 and 80
     or length(v_father) not between 2 and 100
     or length(trim(coalesce(v_request.proposed_team->>'captain_father_name',''))) not between 2 and 100
     or v_phone !~ '^[+]91[6-9][0-9]{9}$' then
    raise exception 'The proposed team/captain details are incomplete or invalid.';
  end if;
  if jsonb_typeof(v_request.proposed_players)<>'array'
     or jsonb_array_length(v_request.proposed_players)<1
     or jsonb_array_length(v_request.proposed_players)>40 then
    raise exception 'The proposed roster must contain between 1 and 40 players.';
  end if;

  -- Update the confirmed team without changing status or its confirmation timestamp.
  update public.ppl_teams
  set team_name=v_name,village=v_village,captain_name=v_father,
      captain_father_name=trim(v_request.proposed_team->>'captain_father_name'),
      captain_phone=v_phone,
      captain_edit_token_hash=encode(digest(right(regexp_replace(v_phone,'[^0-9]','','g'),10),'sha256'),'hex')
  where id=v_team.id;

  delete from public.ppl_players p
  where p.team_id=v_team.id
    and not exists (
      select 1 from jsonb_array_elements(v_request.proposed_players) x
      where nullif(x->>'id','')::uuid=p.id
    );

  for v_change in select value from jsonb_array_elements(v_request.proposed_players)
  loop
    v_player_id:=nullif(v_change->>'id','')::uuid;
    v_name:=trim(coalesce(v_change->>'name',''));
    v_father:=trim(coalesce(v_change->>'father_name',''));
    v_village:=trim(coalesce(v_change->>'village',''));
    v_mobile:=regexp_replace(coalesce(v_change->>'mobile',''),'[^0-9]','','g');

    if length(v_name) not between 2 and 100
       or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80
       or v_father !~ '[A-Za-zऀ-ॿ]'
       or lower(regexp_replace(v_father,'[^A-Za-zऀ-ॿ0-9]','','g')) in
         ('na','unknown','none','nil','notapplicable','notavailable','notknown','notgiven','notprovided','notdisclosed','undisclosed') then
      raise exception 'Every proposed player needs a valid name, father name and village.';
    end if;
    if v_team.sport='Cricket' and v_mobile='' then raise exception 'Every Cricket player must have a mobile number.'; end if;
    if v_mobile<>'' and length(v_mobile) not between 10 and 15 then raise exception 'A proposed player mobile number is invalid.'; end if;

    if v_player_id is not null then
      update public.ppl_players
      set name=v_name,father_name=v_father,village=v_village,mobile=nullif(v_mobile,'')
      where id=v_player_id and team_id=v_team.id;
      if not found then raise exception 'A proposed existing player does not belong to this team.'; end if;
    else
      insert into public.ppl_players(team_id,name,father_name,village,mobile)
      values(v_team.id,v_name,v_father,v_village,nullif(v_mobile,''));
    end if;
    v_count:=v_count+1;
  end loop;

  delete from public.ppl_duplicate_flags where registration_team_id=v_team.id;
  for v_player in select * from public.ppl_players p where p.team_id=v_team.id order by p.created_at,p.id
  loop
    v_match_id:=null;
    v_match_reason:=null;

    select p.id,
      case
        when v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'[^0-9]','','g')=regexp_replace(v_player.mobile,'[^0-9]','','g')
          then 'Same mobile number'
        when lower(trim(p.name))=lower(trim(v_player.name))
          and lower(trim(p.father_name))=lower(trim(v_player.father_name))
          and lower(trim(p.village))=lower(trim(v_player.village))
          then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_match_id,v_match_reason
    from public.ppl_players p
    join public.ppl_teams other_team on other_team.id=p.team_id
    where p.team_id<>v_team.id and other_team.status<>'Rejected'
      and (
        (v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'[^0-9]','','g')=regexp_replace(v_player.mobile,'[^0-9]','','g'))
        or (lower(trim(p.name))=lower(trim(v_player.name))
          and lower(trim(p.father_name))=lower(trim(v_player.father_name))
          and lower(trim(p.village))=lower(trim(v_player.village)))
        or (similarity(lower(p.name),lower(v_player.name))>=0.72
          and similarity(lower(p.father_name),lower(v_player.father_name))>=0.72
          and lower(trim(p.village))=lower(trim(v_player.village)))
      )
    order by
      case
        when v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'[^0-9]','','g')=regexp_replace(v_player.mobile,'[^0-9]','','g') then 1
        when lower(trim(p.name))=lower(trim(v_player.name))
          and lower(trim(p.father_name))=lower(trim(v_player.father_name))
          and lower(trim(p.village))=lower(trim(v_player.village)) then 2
        else 3
      end,
      p.created_at desc
    limit 1;

    if v_match_id is null then
      select p.id into v_match_id
      from public.ppl_players p
      where p.team_id=v_team.id and (p.created_at,p.id)<(v_player.created_at,v_player.id)
        and (
          (v_player.mobile is not null and regexp_replace(coalesce(p.mobile,''),'[^0-9]','','g')=regexp_replace(v_player.mobile,'[^0-9]','','g'))
          or (lower(trim(p.name))=lower(trim(v_player.name))
            and lower(trim(p.father_name))=lower(trim(v_player.father_name))
            and lower(trim(p.village))=lower(trim(v_player.village)))
          or (similarity(lower(p.name),lower(v_player.name))>=0.72
            and similarity(lower(p.father_name),lower(v_player.father_name))>=0.72
            and lower(trim(p.village))=lower(trim(v_player.village)))
        )
      order by p.created_at,p.id limit 1;
      if v_match_id is not null then v_match_reason:='Repeated identity within this submitted roster'; end if;
    end if;

    if v_match_id is not null then
      insert into public.ppl_duplicate_flags(registration_team_id,submitted_player_id,matched_player_id,reason)
      values(v_team.id,v_player.id,v_match_id,v_match_reason);
    end if;
  end loop;

  update public.ppl_teams t
  set duplicate_review=exists (
    select 1 from public.ppl_duplicate_flags f
    where f.registration_team_id=t.id and f.resolution='Pending'
  )
  where t.id=v_team.id;

  update public.ppl_team_change_requests
  set status='Approved',reviewed_by=auth.uid(),reviewed_at=now(),review_note='Approved by organiser'
  where id=v_request.id;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'captain_team_change_approved',v_team.id,
    jsonb_build_object('request_id',v_request.id,'player_count',v_count,'team_kept_confirmed',(v_team.status='Confirmed')));

  return jsonb_build_object(
    'request_id',v_request.id,'status','Approved',
    'team_status',(select status from public.ppl_teams where id=v_team.id),
    'confirmed_at',(select confirmed_at from public.ppl_teams where id=v_team.id),
    'player_count',(select count(*)+1 from public.ppl_players where team_id=v_team.id)
  );
end;
$function$;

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
    new.captain_verified_at:=null;
    new.captain_verified_by:=null;
    new.captain_verification_method:=null;
  end if;
  if new.status is distinct from old.status and new.status='Confirmed'
     and (new.captain_verified_at is null or (new.sport<>'Volleyball-Girls' and new.payment_verified_at is null)) then
    raise exception 'Verify the captain WhatsApp number and the entry-fee payment before confirming this team.';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ppl_admin_set_status(p_team_id uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_current_status text;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status.'; end if;
  select t.status into v_current_status from public.ppl_teams t where t.id=p_team_id for update;
  if not found then raise exception 'Registration not found.'; end if;
  if v_current_status is not distinct from p_status then return; end if;
  update public.ppl_teams
  set status=p_status,
      confirmed_at=case when p_status='Confirmed' then coalesce(confirmed_at,now()) else confirmed_at end
  where id=p_team_id;
  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'registration_status_changed',p_team_id,jsonb_build_object('status',p_status));
end;
$function$;

revoke all on function public.ppl_admin_list_team_change_requests() from public,anon;
grant execute on function public.ppl_admin_list_team_change_requests() to authenticated;
revoke all on function public.ppl_admin_review_team_change(uuid,text) from public,anon;
grant execute on function public.ppl_admin_review_team_change(uuid,text) to authenticated;

update public.ppl_teams t
set confirmed_at=f.first_confirmed_at
from (
  select team_id,min(created_at) as first_confirmed_at
  from public.ppl_audit
  where action='registration_status_changed'
    and details->>'status'='Confirmed'
    and team_id is not null
  group by team_id
) f
where t.id=f.team_id
  and (t.confirmed_at is null or f.first_confirmed_at<t.confirmed_at);
