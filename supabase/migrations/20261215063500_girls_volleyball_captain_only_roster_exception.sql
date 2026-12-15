-- Girls Volleyball teams may be confirmed with the captain recorded while the
-- player list is still pending. Once the organiser marks the list as received,
-- the normal minimum of six members (captain + five player entries) is required.
-- All other sports retain their existing minimum roster and mobile rules.
 
create or replace function public.ppl_assert_team_roster_rules(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sport text;
  v_captain_name text;
  v_captain_phone text;
  v_captain_mobile text;
  v_player_list_received boolean;
  v_minimum integer;
  v_player_count integer;
  v_total_member_count integer;
  v_missing_mobile_count integer;
  v_invalid_mobile_count integer;
begin
  select
    t.sport,
    t.captain_name,
    t.captain_phone,
    t.player_list_received
  into
    v_sport,
    v_captain_name,
    v_captain_phone,
    v_player_list_received
  from public.ppl_teams t
  where t.id = p_team_id;

  -- The team may have been deleted in the same transaction.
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

  select
    count(*)::integer,
    count(*) filter (
      where nullif(regexp_replace(coalesce(p.mobile, ''), '\\D', '', 'g'), '') is null
    )::integer,
    count(*) filter (
      where nullif(regexp_replace(coalesce(p.mobile, ''), '\\D', '', 'g'), '') is not null
        and length(regexp_replace(coalesce(p.mobile, ''), '\\D', '', 'g')) not between 10 and 15
    )::integer
  into v_player_count, v_missing_mobile_count, v_invalid_mobile_count
  from public.ppl_players p
  where p.team_id = p_team_id;

  -- The captain is stored on ppl_teams, separately from ppl_players.
  v_total_member_count := v_player_count + 1;
  v_captain_mobile := regexp_replace(coalesce(v_captain_phone, ''), '\\D', '', 'g');

  -- Only Girls Volleyball may bypass the minimum, and only while its player
  -- list is explicitly pending. The captain record is still mandatory.
  if not (v_sport = 'Volleyball-Girls' and v_player_list_received = false)
     and v_total_member_count < v_minimum then
    raise exception '% teams require at least % total members, including the captain. This team has % player entries plus the captain (% total).',
      v_sport, v_minimum, v_player_count, v_total_member_count;
  end if;

  if v_sport = 'Cricket' and length(v_captain_mobile) not between 10 and 15 then
    raise exception 'The Cricket captain must have a valid 10 to 15 digit mobile number.';
  end if;

  if v_sport = 'Cricket' and v_missing_mobile_count > 0 then
    raise exception 'Every Cricket player must have a mobile number. % player(s) are missing one.',
      v_missing_mobile_count;
  end if;

  if v_invalid_mobile_count > 0 then
    raise exception 'Player mobile numbers must contain 10 to 15 digits.';
  end if;
end;
$$;

create or replace function public.ppl_enforce_team_roster_rules_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'ppl_teams' then
    if tg_op = 'INSERT' then
      perform public.ppl_assert_team_roster_rules(new.id);
    elsif new.sport is distinct from old.sport
       or new.captain_name is distinct from old.captain_name
       or new.captain_phone is distinct from old.captain_phone
       or new.player_list_received is distinct from old.player_list_received
       or (new.status = 'Confirmed' and old.status is distinct from new.status) then
      perform public.ppl_assert_team_roster_rules(new.id);
    end if;
  elsif tg_table_name = 'ppl_players' then
    if tg_op = 'DELETE' then
      perform public.ppl_assert_team_roster_rules(old.team_id);
    elsif tg_op = 'UPDATE' then
      perform public.ppl_assert_team_roster_rules(old.team_id);
      if new.team_id is distinct from old.team_id then
        perform public.ppl_assert_team_roster_rules(new.team_id);
      end if;
    else
      perform public.ppl_assert_team_roster_rules(new.team_id);
    end if;
  end if;

  return null;
end;
$$;

drop trigger if exists ppl_team_roster_rules_check on public.ppl_teams;
create constraint trigger ppl_team_roster_rules_check
after insert or update on public.ppl_teams
deferrable initially deferred
for each row
execute function public.ppl_enforce_team_roster_rules_trigger();

drop trigger if exists ppl_player_roster_rules_check on public.ppl_players;
create constraint trigger ppl_player_roster_rules_check
after insert or update or delete on public.ppl_players
deferrable initially deferred
for each row
execute function public.ppl_enforce_team_roster_rules_trigger();

revoke all on function public.ppl_assert_team_roster_rules(uuid)
  from public, anon, authenticated;
revoke all on function public.ppl_enforce_team_roster_rules_trigger()
  from public, anon, authenticated;

notify pgrst, 'reload schema';
