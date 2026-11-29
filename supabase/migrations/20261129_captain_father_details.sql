-- PPL 2026: collect and publish the captain's father's name.
-- The existing ppl_teams.village value is retained as the captain's village.
-- Team names already include the village, so the public team heading does not repeat it.

alter table public.ppl_teams
  add column if not exists captain_father_name text;

comment on column public.ppl_teams.captain_father_name is
  'Captain father name; public directory identity field, required for all new and edited registrations.';

create or replace view public.ppl_public_teams
with (security_barrier = true) as
  select id, sport, team_name, village, captain_name, created_at, captain_father_name
  from public.ppl_teams
  where status = 'Confirmed';

grant select on public.ppl_public_teams to anon, authenticated;

-- Retire the pre-update RPC signature so older clients cannot create teams without
-- supplying the now-required captain father's name.
drop function if exists public.ppl_submit_team(text, text, text, text, text, jsonb);

create or replace function public.ppl_submit_team(
  p_sport text,
  p_team_name text,
  p_village text,
  p_captain_name text,
  p_captain_father_name text,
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
  v_edit_code text;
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
  if v_phone ~ '^[0-9]{10}$' then
    v_phone := '+91' || v_phone;
  elsif v_phone ~ '^91[0-9]{10}$' then
    v_phone := '+' || v_phone;
  end if;
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid mobile number with country code. Indian 10-digit numbers are accepted.';
  end if;
  if p_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport.'; end if;
  if length(trim(coalesce(p_team_name,''))) not between 2 and 80 then raise exception 'Team name must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_village,''))) not between 2 and 80 then raise exception 'Village must be between 2 and 80 characters.'; end if;
  if length(trim(coalesce(p_captain_name,''))) not between 2 and 100 then raise exception 'Captain name is required.'; end if;
  if length(trim(coalesce(p_captain_father_name,''))) not between 2 and 100 then raise exception 'Captain father name is required.'; end if;
  if jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) < 1 or jsonb_array_length(p_players) > 40 then
    raise exception 'A team must contain between 1 and 40 player entries. Confirm the official roster rule before launch.';
  end if;

  v_edit_code := encode(gen_random_bytes(24), 'hex');
  insert into public.ppl_teams(captain_user, sport, team_name, village, captain_name, captain_father_name, captain_phone, captain_edit_token_hash)
  values (v_uid, p_sport, trim(p_team_name), trim(p_village), trim(p_captain_name), trim(p_captain_father_name), v_phone, encode(digest(v_edit_code, 'sha256'), 'hex'))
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
    'status', 'Pending',
    'edit_code', v_edit_code
  );
end;
$$;

revoke all on function public.ppl_submit_team(text,text,text,text,text,text,jsonb) from public;
grant execute on function public.ppl_submit_team(text,text,text,text,text,text,jsonb) to anon, authenticated;

create or replace function public.ppl_captain_edit_load(p_registration_code text,p_edit_code text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_team public.ppl_teams%rowtype; v_players jsonb;
begin
  if length(coalesce(p_edit_code,''))<>48 or trim(coalesce(p_registration_code,''))='' then
    raise exception 'Enter the registration reference and private edit code.';
  end if;
  select * into v_team from public.ppl_teams t
  where 'PPL26-'||upper(substr(replace(t.id::text,'-',''),1,8))=upper(trim(p_registration_code))
    and t.captain_edit_token_hash=encode(digest(lower(trim(p_edit_code)),'sha256'),'hex')
  limit 1;
  if not found then raise exception 'Registration reference or edit code is incorrect.'; end if;
  if v_team.status='Rejected' then raise exception 'This registration is rejected. Please contact the organisers.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'name',p.name,'father_name',p.father_name,'village',p.village,'mobile',coalesce(p.mobile,'')
  ) order by p.created_at,p.id),'[]'::jsonb)
  into v_players from public.ppl_players p where p.team_id=v_team.id;
  return jsonb_build_object(
    'team',jsonb_build_object('id',v_team.id,'sport',v_team.sport,'team_name',v_team.team_name,
      'village',v_team.village,'captain_name',v_team.captain_name,'captain_father_name',v_team.captain_father_name,
      'captain_phone',v_team.captain_phone,'status',v_team.status),
    'players',v_players
  );
end;
$$;

revoke all on function public.ppl_captain_edit_load(text,text) from public;
grant execute on function public.ppl_captain_edit_load(text,text) to anon, authenticated;

create or replace function public.ppl_captain_edit_team(
  p_registration_code text,p_edit_code text,p_team jsonb,p_players jsonb
)
returns jsonb language plpgsql security definer set search_path=public,extensions
as $$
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
begin
  if length(coalesce(p_edit_code,''))<>48 or trim(coalesce(p_registration_code,''))='' then
    raise exception 'Enter the registration reference and private edit code.';
  end if;
  if jsonb_typeof(p_team)<>'object' then raise exception 'Team details are missing.'; end if;
  if jsonb_typeof(p_players)<>'array' or jsonb_array_length(p_players)<1 or jsonb_array_length(p_players)>40 then
    raise exception 'A team must contain between 1 and 40 player entries.';
  end if;

  select * into v_team from public.ppl_teams t
  where 'PPL26-'||upper(substr(replace(t.id::text,'-',''),1,8))=upper(trim(p_registration_code))
    and t.captain_edit_token_hash=encode(digest(lower(trim(p_edit_code)),'sha256'),'hex')
  for update;
  if not found then raise exception 'Registration reference or edit code is incorrect.'; end if;
  if v_team.status='Rejected' then raise exception 'This registration is rejected. Please contact the organisers.'; end if;

  v_phone:=regexp_replace(trim(coalesce(p_team->>'captain_phone','')),'[^0-9+]','','g');
  if v_phone~'^[0-9]{10}$' then v_phone:='+91'||v_phone;
  elsif v_phone~'^91[0-9]{10}$' then v_phone:='+'||v_phone; end if;
  if v_phone!~'^\+[1-9][0-9]{7,14}$' then raise exception 'Enter a valid captain mobile number.'; end if;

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
    'registration_code','PPL26-'||upper(substr(replace(v_team.id::text,'-',''),1,8)),
    'status',(select status from public.ppl_teams where id=v_team.id),
    'duplicate_review',v_duplicate,
    'player_count',(select count(*) from public.ppl_players where team_id=v_team.id)
  );
end;
$$;

revoke all on function public.ppl_captain_edit_team(text,text,jsonb,jsonb) from public;
grant execute on function public.ppl_captain_edit_team(text,text,jsonb,jsonb) to anon, authenticated;
