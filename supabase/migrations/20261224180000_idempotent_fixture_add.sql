
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef(
    'public.ppl_admin_sheet_apply(jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure
  ) into v_def;

  v_old := $old$
    if v_action='ADD' then
      insert into public.ppl_fixtures(
        sport,round_name,group_name,round_order,match_number,match_key,
        team_a,team_b,match_date,match_time,venue,venue_location,venue_maps_url,next_match_key,next_slot,is_bye,published
      )
      values(
        v_sport,v_round_name,v_group_name,v_round_order,v_match_number,v_match_key,
        v_team_a,v_team_b,v_match_date,v_match_time,v_venue,v_venue_location,v_venue_maps_url,v_next_match_key,v_next_slot,v_is_bye,v_published
      )
      returning id into v_id;
    elsif v_action='UPDATE' then
$old$;

  v_new := $new$
    if v_action='ADD' then
      -- Make a repeated ADD idempotent for the sport/match key. Keep the
      -- existing fixture ID and update its editable fixture fields.
      insert into public.ppl_fixtures(
        sport,round_name,group_name,round_order,match_number,match_key,
        team_a,team_b,match_date,match_time,venue,venue_location,venue_maps_url,next_match_key,next_slot,is_bye,published
      )
      values(
        v_sport,v_round_name,v_group_name,v_round_order,v_match_number,v_match_key,
        v_team_a,v_team_b,v_match_date,v_match_time,v_venue,v_venue_location,v_venue_maps_url,v_next_match_key,v_next_slot,v_is_bye,v_published
      )
      on conflict (sport,match_key) where match_key is not null
      do update set
        round_name=excluded.round_name,
        group_name=excluded.group_name,
        round_order=excluded.round_order,
        match_number=excluded.match_number,
        team_a=excluded.team_a,
        team_b=excluded.team_b,
        match_date=excluded.match_date,
        match_time=excluded.match_time,
        venue=excluded.venue,
        venue_location=excluded.venue_location,
        venue_maps_url=excluded.venue_maps_url,
        next_match_key=excluded.next_match_key,
        next_slot=excluded.next_slot,
        is_bye=excluded.is_bye,
        published=excluded.published
      returning id into v_id;
    elsif v_action='UPDATE' then
$new$;

  if position(v_old in v_def)=0 then
    raise exception 'Expected fixture ADD insert block was not found; no function change applied.';
  end if;

  v_def := replace(v_def,v_old,v_new);
  execute v_def;
end
$migration$;
