-- Add players to an existing PPL team from the organiser panel.
-- This mirrors the public registration duplicate-review rules and preserves
-- the deferred roster validation, audit trail, and confirmation workflow.

create or replace function public.ppl_admin_add_players_to_team(
  p_team_id uuid,
  p_players jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_team public.ppl_teams%rowtype;
  v_change jsonb;
  v_player_id uuid;
  v_mobile text;
  v_name text;
  v_father text;
  v_village text;
  v_match_id uuid;
  v_match_reason text;
  v_duplicate boolean := false;
  v_added_count integer := 0;
  v_existing_player_count integer := 0;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  if p_team_id is null then
    raise exception 'Select a team before adding players.';
  end if;
  if jsonb_typeof(p_players) <> 'array'
     or jsonb_array_length(p_players) < 1
     or jsonb_array_length(p_players) > 40 then
    raise exception 'Add between 1 and 40 players in one save.';
  end if;

  select *
    into v_team
  from public.ppl_teams
  where id = p_team_id
  for update;

  if not found then
    raise exception 'The selected team was not found.';
  end if;
  if v_team.status = 'Rejected' then
    raise exception 'Players cannot be added to a rejected team.';
  end if;

  select count(*)::integer
    into v_existing_player_count
  from public.ppl_players
  where team_id = v_team.id;

  if v_existing_player_count + jsonb_array_length(p_players) > 40 then
    raise exception 'A team can have a maximum of 40 player entries.';
  end if;

  for v_change in
    select value from jsonb_array_elements(p_players)
  loop
    v_name := trim(coalesce(v_change->>'name',''));
    v_father := trim(coalesce(v_change->>'father_name',''));
    v_village := trim(coalesce(v_change->>'village',''));
    v_mobile := regexp_replace(coalesce(v_change->>'mobile',''), '\D', '', 'g');

    if length(v_name) not between 2 and 100
       or length(v_father) not between 2 and 100
       or length(v_village) not between 2 and 80 then
      raise exception 'Each player needs a valid name, father name and village.';
    end if;

    if v_team.sport = 'Cricket' and v_mobile = '' then
      raise exception 'Every Cricket player must have a mobile number.';
    end if;
    if v_mobile <> '' and length(v_mobile) not between 10 and 15 then
      raise exception 'Enter a valid player mobile number (10 to 15 digits).';
    end if;
    if v_mobile <> '' and (
      v_mobile ~ '^([0-9])\1+$'
      or v_mobile in ('0123456789','1234567890')
      or left(v_mobile,1) = '0'
      or (length(v_mobile)=10 and v_mobile !~ '^[6-9][0-9]{9}$')
    ) then
      raise exception 'Enter a real valid mobile number. Repeated-digit or placeholder numbers are not accepted.';
    end if;

    insert into public.ppl_players(team_id,name,father_name,village,mobile)
    values (v_team.id,v_name,v_father,v_village,nullif(v_mobile,''))
    returning id into v_player_id;

    -- Check for a possible match in another non-rejected team.
    v_match_id := null;
    v_match_reason := null;

    select p.id,
      case
        when v_mobile <> ''
          and regexp_replace(coalesce(p.mobile,''),'\D','','g') = v_mobile
          then 'Same mobile number'
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
          then 'Exact name, father name and village'
        else 'Similar name and father name in same village'
      end
    into v_match_id,v_match_reason
    from public.ppl_players p
    join public.ppl_teams other_team on other_team.id = p.team_id
    where p.team_id <> v_team.id
      and other_team.status <> 'Rejected'
      and (
        (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''),'\D','','g') = v_mobile)
        or (
          lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village)
        )
        or (
          similarity(lower(p.name),lower(v_name)) >= 0.72
          and similarity(lower(p.father_name),lower(v_father)) >= 0.72
          and lower(trim(p.village)) = lower(v_village)
        )
      )
    order by
      case
        when v_mobile <> '' and regexp_replace(coalesce(p.mobile,''),'\D','','g') = v_mobile then 1
        when lower(trim(p.name)) = lower(v_name)
          and lower(trim(p.father_name)) = lower(v_father)
          and lower(trim(p.village)) = lower(v_village) then 2
        else 3
      end,
      p.created_at desc
    limit 1;

    -- If no cross-team match exists, check against this team's existing roster.
    if v_match_id is null then
      select p.id,
        case
          when v_mobile <> ''
            and regexp_replace(coalesce(p.mobile,''),'\D','','g') = v_mobile
            then 'Same mobile number'
          when lower(trim(p.name)) = lower(v_name)
            and lower(trim(p.father_name)) = lower(v_father)
            and lower(trim(p.village)) = lower(v_village)
            then 'Exact name, father name and village'
          else 'Repeated identity within this submitted roster'
        end
      into v_match_id,v_match_reason
      from public.ppl_players p
      where p.team_id = v_team.id
        and p.id <> v_player_id
        and (
          (v_mobile <> '' and regexp_replace(coalesce(p.mobile,''),'\D','','g') = v_mobile)
          or (
            lower(trim(p.name)) = lower(v_name)
            and lower(trim(p.father_name)) = lower(v_father)
            and lower(trim(p.village)) = lower(v_village)
          )
          or (
            similarity(lower(p.name),lower(v_name)) >= 0.72
            and similarity(lower(p.father_name),lower(v_father)) >= 0.72
            and lower(trim(p.village)) = lower(v_village)
          )
        )
      order by p.created_at,p.id
      limit 1;
      if v_match_id is not null and v_match_reason not in (
        'Same mobile number','Exact name, father name and village'
      ) then
        v_match_reason := 'Repeated identity within this submitted roster';
      end if;
    end if;

    if v_match_id is not null then
      v_duplicate := true;
      insert into public.ppl_duplicate_flags(
        registration_team_id,submitted_player_id,matched_player_id,reason
      ) values (
        v_team.id,v_player_id,v_match_id,v_match_reason
      );
    end if;

    v_added_count := v_added_count + 1;
  end loop;

  -- Any roster amendment to an already-confirmed team returns it to Pending
  -- so the organiser can review the updated roster before reconfirming.
  update public.ppl_teams t
  set status = case when t.status = 'Confirmed' then 'Pending' else t.status end,
      duplicate_review = exists (
        select 1 from public.ppl_duplicate_flags f
        where f.registration_team_id = t.id and f.resolution = 'Pending'
      )
  where t.id = v_team.id;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values (
    auth.uid(),
    'admin_players_added',
    v_team.id,
    jsonb_build_object('added_count',v_added_count,'sport',v_team.sport)
  );

  return jsonb_build_object(
    'team_id',v_team.id,
    'added_count',v_added_count,
    'status',(select status from public.ppl_teams where id=v_team.id),
    'duplicate_review',(select duplicate_review from public.ppl_teams where id=v_team.id),
    'player_count',(select count(*) from public.ppl_players where team_id=v_team.id)
  );
end;
$function$;

revoke all on function public.ppl_admin_add_players_to_team(uuid,jsonb) from public, anon;
grant execute on function public.ppl_admin_add_players_to_team(uuid,jsonb) to authenticated;
