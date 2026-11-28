-- PPL 2026: sport-specific minimum squad sizes and Cricket player mobile requirement.
-- Run after the management/spreadsheet and captain-edit migrations.
-- Deferred constraint triggers validate the final state at transaction commit, so a
-- multi-row registration or spreadsheet batch can add/remove players atomically.

create or replace function public.ppl_assert_team_roster_rules(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sport text;
  v_minimum integer;
  v_player_count integer;
  v_missing_mobile_count integer;
  v_invalid_mobile_count integer;
begin
  select t.sport into v_sport
  from public.ppl_teams t
  where t.id = p_team_id;

  -- Team may have been deleted in the same transaction (for example, cascade delete).
  if not found then return; end if;

  v_minimum := case v_sport
    when 'Cricket' then 11
    when 'Volleyball' then 6
    when 'Shooting Ball' then 7
    else null
  end;

  if v_minimum is null then
    raise exception 'Team % has an invalid sport.', p_team_id;
  end if;

  select
    count(*)::integer,
    count(*) filter (
      where nullif(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), '') is null
    )::integer,
    count(*) filter (
      where nullif(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g'), '') is not null
        and length(regexp_replace(coalesce(p.mobile, ''), '\D', '', 'g')) not between 10 and 15
    )::integer
  into v_player_count, v_missing_mobile_count, v_invalid_mobile_count
  from public.ppl_players p
  where p.team_id = p_team_id;

  if v_player_count < v_minimum then
    raise exception '% teams require at least % players. This team currently has %.',
      v_sport, v_minimum, v_player_count;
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
