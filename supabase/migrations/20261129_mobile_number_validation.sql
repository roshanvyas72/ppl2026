-- PPL 2026: reject placeholder and repeated mobile numbers within a team.
-- Cross-team matches continue to be recorded for organiser review because a player
-- may legitimately participate in more than one sport.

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

  if length(v_captain_raw) not between 10 and 15
     or v_captain_raw ~ '^([0-9])\1+$'
     or v_captain_mobile ~ '^([0-9])\1+$'
     or v_captain_raw in ('0123456789','1234567890','9876543210')
     or v_captain_mobile in ('0123456789','1234567890','9876543210')
     or (length(v_captain_mobile) = 10 and v_captain_mobile !~ '^[6-9][0-9]{9}$')
     or left(v_captain_raw, 1) = '0' then
    raise exception 'Enter a valid captain mobile number. Placeholder numbers such as 0000000000 are not accepted.';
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
          or digits in ('0123456789','1234567890','9876543210')
          or canonical in ('0123456789','1234567890','9876543210')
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
$$;

revoke all on function public.ppl_assert_team_roster_rules(uuid) from public, anon, authenticated;

-- Recreate the deferred triggers with captain-phone update coverage.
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

revoke all on function public.ppl_assert_team_roster_rules(uuid) from public, anon, authenticated;
revoke all on function public.ppl_enforce_team_roster_rules_trigger() from public, anon, authenticated;
