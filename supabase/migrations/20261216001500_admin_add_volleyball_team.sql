-- Allow the organiser to create a complete regular Volleyball team after
-- public registration closes. The team is created as Pending, and the normal
-- roster, duplicate-player, payment-ledger and verification rules still apply.

create or replace function public.ppl_admin_create_volleyball_team(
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
as $function$
declare
  v_phone text;
  v_team_name text;
  v_village text;
  v_captain_name text;
  v_captain_father_name text;
  v_team_id uuid;
  v_registration_ref text;
  v_players_result jsonb;
  v_entry_fee integer;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  v_team_name := btrim(coalesce(p_team_name, ''));
  v_village := btrim(coalesce(p_village, ''));
  v_captain_name := btrim(coalesce(p_captain_name, ''));
  v_captain_father_name := btrim(coalesce(p_captain_father_name, ''));

  v_phone := regexp_replace(trim(coalesce(p_captain_phone, '')), '[^0-9+]', '', 'g');
  if v_phone ~ '^[6-9][0-9]{9}$' then
    v_phone := '+91' || v_phone;
  elsif v_phone ~ '^91[6-9][0-9]{9}$' then
    v_phone := '+' || v_phone;
  end if;

  if length(v_team_name) not between 2 and 80 then
    raise exception 'Team name must be between 2 and 80 characters.';
  end if;
  if length(v_village) not between 2 and 80 then
    raise exception 'Village must be between 2 and 80 characters.';
  end if;
  if length(v_captain_name) not between 2 and 100 then
    raise exception 'Captain name is required.';
  end if;
  if length(v_captain_father_name) not between 2 and 100 then
    raise exception 'Captain father name is required.';
  end if;
  if v_phone !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10-digit Indian captain mobile number.';
  end if;

  if jsonb_typeof(p_players) <> 'array'
     or jsonb_array_length(p_players) < 5
     or jsonb_array_length(p_players) > 40 then
    raise exception 'A Volleyball team needs at least five player entries plus the captain. Add between 5 and 40 players.';
  end if;

  if exists (
    select 1
    from public.ppl_teams t
    where t.sport = 'Volleyball'
      and t.status <> 'Rejected'
      and lower(regexp_replace(btrim(t.team_name), '[[:space:]-]+', '', 'g'))
          = lower(regexp_replace(v_team_name, '[[:space:]-]+', '', 'g'))
  ) then
    raise exception 'A Volleyball team with this name already exists. Search the team list before creating another entry.';
  end if;

  insert into public.ppl_teams(
    captain_user,
    sport,
    team_name,
    village,
    captain_name,
    captain_father_name,
    captain_phone,
    captain_edit_token_hash,
    status,
    player_list_received
  )
  values (
    null,
    'Volleyball',
    v_team_name,
    v_village,
    v_captain_name,
    v_captain_father_name,
    v_phone,
    encode(extensions.digest(
      convert_to(right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 10), 'UTF8'),
      'sha256'
    ), 'hex'),
    'Pending',
    true
  )
  returning id, registration_ref
  into v_team_id, v_registration_ref;

  -- Reuse the established admin player workflow for validation, duplicate
  -- detection, player rows and its separate audit record.
  v_players_result := public.ppl_admin_add_players_to_team(v_team_id, p_players);

  select r.entry_fee
    into v_entry_fee
  from public.ppl_entry_reservations r
  where r.linked_team_id = v_team_id
  order by r.created_at desc
  limit 1;

  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (
    auth.uid(),
    'admin_volleyball_team_created',
    v_team_id,
    jsonb_build_object(
      'sport', 'Volleyball',
      'team_name', v_team_name,
      'village', v_village,
      'status', 'Pending',
      'player_count', jsonb_array_length(p_players),
      'entry_fee', coalesce(v_entry_fee, 500)
    )
  );

  return jsonb_build_object(
    'team_id', v_team_id,
    'registration_ref', v_registration_ref,
    'status', 'Pending',
    'sport', 'Volleyball',
    'entry_fee', coalesce(v_entry_fee, 500),
    'added_count', coalesce((v_players_result->>'added_count')::integer, 0),
    'player_count', coalesce((v_players_result->>'player_count')::integer, 0)
  );
end;
$function$;

revoke all on function public.ppl_admin_create_volleyball_team(text,text,text,text,text,jsonb)
  from public, anon;
grant execute on function public.ppl_admin_create_volleyball_team(text,text,text,text,text,jsonb)
  to authenticated;

notify pgrst, 'reload schema';
