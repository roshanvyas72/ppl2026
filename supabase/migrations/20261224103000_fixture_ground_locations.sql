-- Add organiser-maintained venue address and map links to match fixtures.
alter table public.ppl_fixtures
  add column if not exists venue_location text,
  add column if not exists venue_maps_url text;

-- Keep the existing spreadsheet RPCs intact while extending their fixture payloads.
do $do$
declare
  v_def text;
begin
  select pg_get_functiondef('public.ppl_admin_sheet_apply(jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure)
    into v_def;

  if position($find$  v_venue text;$find$ in v_def)=0
     or position($find$    v_venue := nullif(trim(coalesce(v_change->>'venue','')),'');$find$ in v_def)=0
     or position($find$team_a,team_b,match_date,match_time,venue,next_match_key,next_slot,is_bye,published$find$ in v_def)=0
     or position($find$v_team_a,v_team_b,v_match_date,v_match_time,v_venue,v_next_match_key,v_next_slot,v_is_bye,v_published$find$ in v_def)=0
     or position($find$team_a=v_team_a,team_b=v_team_b,match_date=v_match_date,match_time=v_match_time,venue=v_venue,$find$ in v_def)=0 then
    raise exception 'Expected fixture SQL fragments not found; review the current admin spreadsheet RPC before applying this migration.';
  end if;

  v_def := replace(v_def,$old$  v_venue text;$old$,$new$  v_venue text;
  v_venue_location text;
  v_venue_maps_url text;$new$);

  v_def := replace(v_def,
    $old$    v_venue := nullif(trim(coalesce(v_change->>'venue','')),'');$old$,
    $new$    v_venue := nullif(trim(coalesce(v_change->>'venue','')),'');
    v_venue_location := nullif(trim(coalesce(v_change->>'venue_location','')),'');
    v_venue_maps_url := nullif(trim(coalesce(v_change->>'venue_maps_url','')),'');$new$);

  v_def := replace(v_def,
    $old$team_a,team_b,match_date,match_time,venue,next_match_key,next_slot,is_bye,published$old$,
    $new$team_a,team_b,match_date,match_time,venue,venue_location,venue_maps_url,next_match_key,next_slot,is_bye,published$new$);

  v_def := replace(v_def,
    $old$v_team_a,v_team_b,v_match_date,v_match_time,v_venue,v_next_match_key,v_next_slot,v_is_bye,v_published$old$,
    $new$v_team_a,v_team_b,v_match_date,v_match_time,v_venue,v_venue_location,v_venue_maps_url,v_next_match_key,v_next_slot,v_is_bye,v_published$new$);

  v_def := replace(v_def,
    $old$team_a=v_team_a,team_b=v_team_b,match_date=v_match_date,match_time=v_match_time,venue=v_venue,$old$,
    $new$team_a=v_team_a,team_b=v_team_b,match_date=v_match_date,match_time=v_match_time,venue=v_venue,
        venue_location=v_venue_location,venue_maps_url=v_venue_maps_url,$new$);

  execute v_def;

  select pg_get_functiondef('public.ppl_admin_sheet_export()'::regprocedure)
    into v_def;

  if position($find$'match_time',f.match_time,'venue',f.venue,$find$ in v_def)=0 then
    raise exception 'Expected fixture fields not found in spreadsheet export RPC.';
  end if;

  v_def := replace(v_def,
    $old$'match_time',f.match_time,'venue',f.venue,$old$,
    $new$'match_time',f.match_time,'venue',f.venue,'venue_location',f.venue_location,'venue_maps_url',f.venue_maps_url,$new$);

  execute v_def;
end
$do$;
