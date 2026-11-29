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

  v_captain_mobile := regexp_replace(coalesce(v_captain_phone, ''), '\D', '', 'g');
  if length(v_captain_mobile) = 12 and left(v_captain_mobile, 2) = '91' then
    v_captain_mobile := right(v_captain_mobile, 10);
  end if;

  if length(v_captain_mobile) not between 10 and 15
     or v_captain_mobile ~ '^([0-9])\1+$'
     or v_captain_mobile in ('0123456789','1234567890','9876543210')
     or (length(v_captain_mobile) = 10 and left(v_captain_mobile, 1) not between '6' and '9') then
    raise exception 'Enter a valid captain mobile number. Placeholder numbers such as 0000000000 are not accepted.';
  end if;

  select
    count(*)::integer,
    count(*) filter (
      where nullif(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), '') is null
    )::integer,
    count(*) filter (
      where nullif(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), '') is not null
        and (
          length(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')) not between 10 and 15
          or (
            length(case
              when length(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')) = 12
                and left(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 2) = '91'
              then right(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 10)
              else regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')
            end) = 10
            and left(case
              when length(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')) = 12
                and left(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 2) = '91'
              then right(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 10)
              else regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')
            end, 1) not between '6' and '9'
          )
          or (
            case
              when length(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')) = 12
                and left(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 2) = '91'
              then right(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 10)
              else regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')
            end) ~ '^([0-9])\1+$'
          )
          or regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g') in ('0123456789','1234567890','9876543210')
          or left(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), 1) = '0'
        )
    )::integer
  into v_player_count, v_missing_mobile_count, v_invalid_mobile_count
  from public.ppl_players p
  where p.team_id = p_team_id;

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
