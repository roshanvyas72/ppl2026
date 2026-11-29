
ALTER TABLE public.ppl_fixtures
  ADD COLUMN IF NOT EXISTS group_name text,
  ADD COLUMN IF NOT EXISTS round_order integer,
  ADD COLUMN IF NOT EXISTS match_number integer,
  ADD COLUMN IF NOT EXISTS match_key text,
  ADD COLUMN IF NOT EXISTS next_match_key text,
  ADD COLUMN IF NOT EXISTS next_slot text,
  ADD COLUMN IF NOT EXISTS is_bye boolean NOT NULL DEFAULT false;

ALTER TABLE public.ppl_fixtures
  ADD CONSTRAINT ppl_fixtures_group_name_check
    CHECK (group_name IS NULL OR group_name IN ('A','B','Knockout','Final')),
  ADD CONSTRAINT ppl_fixtures_next_slot_check
    CHECK (next_slot IS NULL OR next_slot IN ('A','B'));

CREATE UNIQUE INDEX IF NOT EXISTS ppl_fixtures_sport_match_key_uidx
  ON public.ppl_fixtures(sport,match_key) WHERE match_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS ppl_fixtures_public_bracket_idx
  ON public.ppl_fixtures(sport,group_name,round_order,match_number)
  WHERE published = true;

ALTER TABLE public.ppl_results
  ADD COLUMN IF NOT EXISTS match_key text,
  ADD COLUMN IF NOT EXISTS winner_team text;

CREATE UNIQUE INDEX IF NOT EXISTS ppl_results_sport_match_key_uidx
  ON public.ppl_results(sport,match_key) WHERE match_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ppl_advance_bye()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_advancing_team text;
BEGIN
  IF NOT NEW.is_bye OR NEW.next_match_key IS NULL OR NEW.next_slot IS NULL THEN
    RETURN NEW;
  END IF;
  v_advancing_team := COALESCE(NULLIF(NEW.team_a,''),NULLIF(NEW.team_b,''));
  IF v_advancing_team IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.team_a IS NOT NULL AND NEW.team_b IS NOT NULL THEN
    RAISE EXCEPTION 'A BYE fixture can contain only one advancing team.';
  END IF;
  IF NEW.next_slot = 'A' THEN
    UPDATE public.ppl_fixtures
       SET team_a = v_advancing_team
     WHERE sport = NEW.sport AND match_key = NEW.next_match_key;
  ELSE
    UPDATE public.ppl_fixtures
       SET team_b = v_advancing_team
     WHERE sport = NEW.sport AND match_key = NEW.next_match_key;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS ppl_fixtures_advance_bye ON public.ppl_fixtures;
CREATE TRIGGER ppl_fixtures_advance_bye
AFTER INSERT OR UPDATE OF team_a,team_b,is_bye,next_match_key,next_slot
ON public.ppl_fixtures
FOR EACH ROW EXECUTE FUNCTION public.ppl_advance_bye();

CREATE OR REPLACE FUNCTION public.ppl_advance_match_result()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_sport text;
  v_match_key text;
  v_winner text;
  v_fixture public.ppl_fixtures%ROWTYPE;
  v_advance_key text;
  v_advance_slot text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_sport := OLD.sport;
    v_match_key := OLD.match_key;
    v_winner := NULL;
  ELSE
    v_sport := NEW.sport;
    v_match_key := NEW.match_key;
    v_winner := NEW.winner_team;
  END IF;
  IF v_match_key IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  SELECT * INTO v_fixture
    FROM public.ppl_fixtures
   WHERE sport = v_sport AND match_key = v_match_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fixture match key % was not found for %.',v_match_key,v_sport;
  END IF;

  IF v_winner IS NOT NULL AND v_winner NOT IN (v_fixture.team_a,v_fixture.team_b) THEN
    RAISE EXCEPTION 'Winner must match Team A or Team B for match %.',v_match_key;
  END IF;
  v_advance_key := v_fixture.next_match_key;
  v_advance_slot := v_fixture.next_slot;
  IF v_advance_key IS NOT NULL AND v_advance_slot IS NOT NULL THEN
    IF v_advance_slot = 'A' THEN
      UPDATE public.ppl_fixtures SET team_a = v_winner
       WHERE sport = v_sport AND match_key = v_advance_key;
    ELSE
      UPDATE public.ppl_fixtures SET team_b = v_winner
       WHERE sport = v_sport AND match_key = v_advance_key;
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$function$;

DROP TRIGGER IF EXISTS ppl_results_advance_match ON public.ppl_results;
CREATE TRIGGER ppl_results_advance_match
AFTER INSERT OR UPDATE OF sport,match_key,winner_team OR DELETE
ON public.ppl_results
FOR EACH ROW EXECUTE FUNCTION public.ppl_advance_match_result();

REVOKE ALL ON FUNCTION public.ppl_advance_bye() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ppl_advance_match_result() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.ppl_admin_sheet_apply(p_team_changes jsonb DEFAULT '[]'::jsonb, p_player_changes jsonb DEFAULT '[]'::jsonb, p_fixture_changes jsonb DEFAULT '[]'::jsonb, p_result_changes jsonb DEFAULT '[]'::jsonb, p_announcement_changes jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_change jsonb;
  v_action text;
  v_id uuid;
  v_team_id uuid;
  v_sport text;
  v_team_name text;
  v_village text;
  v_captain_name text;
  v_captain_father_name text;
  v_captain_phone text;
  v_status text;
  v_name text;
  v_father_name text;
  v_mobile text;
  v_title text;
  v_body text;
  v_team_a text;
  v_team_b text;
  v_round_name text;
  v_venue text;
  v_score_a text;
  v_score_b text;
  v_result_text text;
  v_match_date timestamptz;
  v_group_name text;
  v_round_order integer;
  v_match_number integer;
  v_match_key text;
  v_next_match_key text;
  v_next_slot text;
  v_is_bye boolean;
  v_winner_team text;
  v_published boolean;
  v_team_count integer := 0;
  v_player_count integer := 0;
  v_fixture_count integer := 0;
  v_result_count integer := 0;
  v_announcement_count integer := 0;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;

  if jsonb_typeof(coalesce(p_team_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_player_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_fixture_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_result_changes,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_announcement_changes,'[]'::jsonb)) <> 'array' then
    raise exception 'Changes must be supplied as JSON arrays.';
  end if;

  -- Teams: update/delete existing registrations. New registrations use the public form.
  for v_change in select value from jsonb_array_elements(coalesce(p_team_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    if v_id is null then raise exception 'Team ID is required for spreadsheet team changes.'; end if;

    if v_action = 'DELETE' then
      select id,team_name,sport into v_team_id,v_team_name,v_sport
      from public.ppl_teams where id=v_id for update;
      if not found then raise exception 'Team % was not found.',v_id; end if;
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_team_deleted',null,
        jsonb_build_object('team_id',v_id,'team_name',v_team_name,'sport',v_sport));
      delete from public.ppl_teams where id=v_id;
      v_team_count := v_team_count+1;

    elsif v_action = 'UPDATE' then
      v_sport := trim(coalesce(v_change->>'sport',''));
      v_team_name := trim(coalesce(v_change->>'team_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_captain_name := trim(coalesce(v_change->>'captain_name',''));
      v_captain_father_name := trim(coalesce(v_change->>'captain_father_name',''));
      -- Older connector copies may not send this field; preserve the database value.
      if v_captain_father_name = '' then
        select captain_father_name into v_captain_father_name
        from public.ppl_teams where id=v_id;
      end if;
      v_captain_phone := regexp_replace(trim(coalesce(v_change->>'captain_phone','')),'[^0-9+]','','g');
      if v_captain_phone ~ '^[6-9][0-9]{9}$' then
        v_captain_phone := '+91' || v_captain_phone;
      elsif v_captain_phone ~ '^91[6-9][0-9]{9}$' then
        v_captain_phone := '+' || v_captain_phone;
      end if;
      if v_captain_phone !~ '^\+91[6-9][0-9]{9}$' then
        raise exception 'Captain mobile must be a valid 10-digit Indian number for team %.',v_id;
      end if;
      v_status := trim(coalesce(v_change->>'status',''));
      if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Invalid sport for team %.',v_id; end if;
      if length(v_team_name) not between 2 and 80 then raise exception 'Invalid team name for team %.',v_id; end if;
      if length(v_village) not between 2 and 80 then raise exception 'Invalid village for team %.',v_id; end if;
      if length(v_captain_name) not between 2 and 100 then raise exception 'Invalid captain name for team %.',v_id; end if;
      if length(coalesce(v_captain_father_name,'')) not between 2 and 100 then
        raise exception 'Invalid captain father name for team %.',v_id;
      end if;
      if v_captain_phone='' then raise exception 'Captain mobile is required for team %.',v_id; end if;
      if v_status not in ('Pending','Confirmed','Rejected') then raise exception 'Invalid status for team %.',v_id; end if;
      update public.ppl_teams
      set sport=v_sport,team_name=v_team_name,village=v_village,
          captain_name=v_captain_name,captain_father_name=v_captain_father_name,
          captain_phone=v_captain_phone,
          captain_edit_token_hash=encode(digest(right(regexp_replace(v_captain_phone,'\D','','g'),10),'sha256'),'hex'),
          status=v_status
      where id=v_id;
      if not found then raise exception 'Team % was not found.',v_id; end if;
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_team_updated',v_id,
        jsonb_build_object('sport',v_sport,'team_name',v_team_name,'status',v_status));
      v_team_count := v_team_count+1;
    else
      raise exception 'Invalid team Action for %: use UPDATE or DELETE.',v_id;
    end if;
  end loop;

  -- Players: update/delete existing roster rows. Team ID remains a fixed relationship.
  for v_change in select value from jsonb_array_elements(coalesce(p_player_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    if v_id is null then raise exception 'Player ID is required for spreadsheet player changes.'; end if;
    select team_id into v_team_id from public.ppl_players where id=v_id for update;
    if not found then raise exception 'Player % was not found.',v_id; end if;

    if v_action = 'DELETE' then
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_player_deleted',v_team_id,jsonb_build_object('player_id',v_id));
      delete from public.ppl_players where id=v_id;
      v_player_count := v_player_count+1;

    elsif v_action = 'UPDATE' then
      v_name := trim(coalesce(v_change->>'name',''));
      v_father_name := trim(coalesce(v_change->>'father_name',''));
      v_village := trim(coalesce(v_change->>'village',''));
      v_mobile := nullif(trim(coalesce(v_change->>'mobile','')),'');
      if length(v_name) not between 2 and 100 then raise exception 'Invalid player name for player %.',v_id; end if;
      if length(v_father_name) not between 2 and 100 then raise exception 'Invalid father name for player %.',v_id; end if;
      if length(v_village) not between 2 and 80 then raise exception 'Invalid player village for player %.',v_id; end if;
      if v_mobile is not null and length(regexp_replace(v_mobile,'\D','','g')) not between 10 and 15 then
        raise exception 'Invalid player mobile for player %.',v_id;
      end if;
      update public.ppl_players set name=v_name,father_name=v_father_name,village=v_village,mobile=v_mobile where id=v_id;
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_player_updated',v_team_id,jsonb_build_object('player_id',v_id,'name',v_name));
      v_player_count := v_player_count+1;
    else
      raise exception 'Invalid player Action for %: use UPDATE or DELETE.',v_id;
    end if;

    update public.ppl_teams t
    set duplicate_review=exists(
      select 1 from public.ppl_duplicate_flags f
      where f.registration_team_id=t.id and f.resolution='Pending'
    )
    where t.id=v_team_id;
  end loop;

  -- Fixtures: add/update/delete.
  for v_change in select value from jsonb_array_elements(coalesce(p_fixture_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    v_sport := trim(coalesce(v_change->>'sport',''));
    v_round_name := nullif(trim(coalesce(v_change->>'round_name','')),'');
    v_group_name := nullif(trim(coalesce(v_change->>'group_name','')),'');
    v_round_order := nullif(v_change->>'round_order','')::integer;
    v_match_number := nullif(v_change->>'match_number','')::integer;
    v_match_key := nullif(trim(coalesce(v_change->>'match_key','')),'');
    v_next_match_key := nullif(trim(coalesce(v_change->>'next_match_key','')),'');
    v_next_slot := nullif(trim(coalesce(v_change->>'next_slot','')),'');
    v_is_bye := coalesce((v_change->>'is_bye')::boolean,false);
    v_team_a := nullif(trim(coalesce(v_change->>'team_a','')),'');
    v_team_b := nullif(trim(coalesce(v_change->>'team_b','')),'');
    v_match_date := nullif(v_change->>'match_date','')::timestamptz;
    v_venue := nullif(trim(coalesce(v_change->>'venue','')),'');
    v_published := coalesce((v_change->>'published')::boolean,false);
    if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport for fixture.'; end if;

    if v_action='ADD' then
      insert into public.ppl_fixtures(
        sport,round_name,group_name,round_order,match_number,match_key,
        team_a,team_b,match_date,venue,next_match_key,next_slot,is_bye,published
      )
      values(
        v_sport,v_round_name,v_group_name,v_round_order,v_match_number,v_match_key,
        v_team_a,v_team_b,v_match_date,v_venue,v_next_match_key,v_next_slot,v_is_bye,v_published
      )
      returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Fixture ID is required for update.'; end if;
      update public.ppl_fixtures set
        sport=v_sport,round_name=v_round_name,group_name=v_group_name,
        round_order=v_round_order,match_number=v_match_number,match_key=v_match_key,
        team_a=v_team_a,team_b=v_team_b,match_date=v_match_date,venue=v_venue,
        next_match_key=v_next_match_key,next_slot=v_next_slot,is_bye=v_is_bye,published=v_published
      where id=v_id;
      if not found then raise exception 'Fixture % was not found.',v_id; end if;
    elsif v_action='DELETE' then
      if v_id is null then raise exception 'Fixture ID is required for delete.'; end if;
      delete from public.ppl_fixtures where id=v_id;
      if not found then raise exception 'Fixture % was not found.',v_id; end if;
    else raise exception 'Invalid fixture Action: use ADD, UPDATE or DELETE.'; end if;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'spreadsheet_fixture_'||lower(v_action),null,jsonb_build_object('fixture_id',v_id,'sport',v_sport));
    v_fixture_count := v_fixture_count+1;
  end loop;

  -- Re-run BYE advancement after all fixture rows are inserted, because their
  -- destination match may appear later in the same spreadsheet batch.
  UPDATE public.ppl_fixtures
     SET team_a = team_a
   WHERE is_bye = true AND team_a IS NOT NULL
     AND next_match_key IS NOT NULL AND next_slot IS NOT NULL;

  -- Results: add/update/delete.
  for v_change in select value from jsonb_array_elements(coalesce(p_result_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    v_sport := trim(coalesce(v_change->>'sport',''));
    v_team_a := nullif(trim(coalesce(v_change->>'team_a','')),'');
    v_team_b := nullif(trim(coalesce(v_change->>'team_b','')),'');
    v_score_a := nullif(trim(coalesce(v_change->>'score_a','')),'');
    v_score_b := nullif(trim(coalesce(v_change->>'score_b','')),'');
    v_result_text := nullif(trim(coalesce(v_change->>'result_text','')),'');
    v_match_key := nullif(trim(coalesce(v_change->>'match_key','')),'');
    v_winner_team := nullif(trim(coalesce(v_change->>'winner_team','')),'');
    v_match_date := nullif(v_change->>'match_date','')::timestamptz;
    v_published := coalesce((v_change->>'published')::boolean,false);
    if v_sport not in ('Cricket','Volleyball','Shooting Ball') then raise exception 'Select a valid sport for result.'; end if;

    if v_action='ADD' then
      insert into public.ppl_results(
        sport,team_a,team_b,score_a,score_b,result_text,match_date,published,match_key,winner_team
      )
      values(
        v_sport,v_team_a,v_team_b,v_score_a,v_score_b,v_result_text,v_match_date,v_published,v_match_key,v_winner_team
      )
      returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Result ID is required for update.'; end if;
      update public.ppl_results set sport=v_sport,team_a=v_team_a,team_b=v_team_b,
        score_a=v_score_a,score_b=v_score_b,result_text=v_result_text,match_date=v_match_date,
        published=v_published,match_key=v_match_key,winner_team=v_winner_team
      where id=v_id;
      if not found then raise exception 'Result % was not found.',v_id; end if;
    elsif v_action='DELETE' then
      if v_id is null then raise exception 'Result ID is required for delete.'; end if;
      delete from public.ppl_results where id=v_id;
      if not found then raise exception 'Result % was not found.',v_id; end if;
    else raise exception 'Invalid result Action: use ADD, UPDATE or DELETE.'; end if;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'spreadsheet_result_'||lower(v_action),null,jsonb_build_object('result_id',v_id,'sport',v_sport));
    v_result_count := v_result_count+1;
  end loop;

  -- Announcements: add/update/delete.
  for v_change in select value from jsonb_array_elements(coalesce(p_announcement_changes,'[]'::jsonb))
  loop
    v_action := upper(trim(coalesce(v_change->>'action','')));
    v_id := nullif(v_change->>'id','')::uuid;
    v_title := trim(coalesce(v_change->>'title',''));
    v_body := trim(coalesce(v_change->>'body',''));
    v_published := coalesce((v_change->>'published')::boolean,false);

    if v_action='ADD' then
      if length(v_title)<2 or v_body='' then raise exception 'Announcement title and body are required.'; end if;
      insert into public.ppl_announcements(title,body,published) values(v_title,v_body,v_published) returning id into v_id;
    elsif v_action='UPDATE' then
      if v_id is null then raise exception 'Announcement ID is required for update.'; end if;
      if length(v_title)<2 or v_body='' then raise exception 'Announcement title and body are required.'; end if;
      update public.ppl_announcements set title=v_title,body=v_body,published=v_published where id=v_id;
      if not found then raise exception 'Announcement % was not found.',v_id; end if;
    elsif v_action='DELETE' then
      if v_id is null then raise exception 'Announcement ID is required for delete.'; end if;
      delete from public.ppl_announcements where id=v_id;
      if not found then raise exception 'Announcement % was not found.',v_id; end if;
    else raise exception 'Invalid announcement Action: use ADD, UPDATE or DELETE.'; end if;

    insert into public.ppl_audit(admin_user,action,team_id,details)
    values(auth.uid(),'spreadsheet_announcement_'||lower(v_action),null,
      jsonb_build_object('announcement_id',v_id,'title',v_title));
    v_announcement_count := v_announcement_count+1;
  end loop;

  return jsonb_build_object(
    'teams_changed',v_team_count,
    'players_changed',v_player_count,
    'fixtures_changed',v_fixture_count,
    'results_changed',v_result_count,
    'announcements_changed',v_announcement_count
  );
end;
$function$;


CREATE OR REPLACE FUNCTION public.ppl_admin_sheet_export()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_teams jsonb;
  v_players jsonb;
  v_fixtures jsonb;
  v_results jsonb;
  v_announcements jsonb;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'sport',t.sport,'team_name',t.team_name,'village',t.village,
    'captain_name',t.captain_name,'captain_father_name',t.captain_father_name,
    'captain_phone',t.captain_phone,'registration_ref',t.registration_ref,
    'status',t.status,'duplicate_review',t.duplicate_review,'created_at',t.created_at,
    'player_count',(select count(*) from public.ppl_players p where p.team_id=t.id)
  ) order by t.created_at desc),'[]'::jsonb)
  into v_teams from public.ppl_teams t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'team_id',p.team_id,'team_name',t.team_name,'sport',t.sport,
    'name',p.name,'father_name',p.father_name,'village',p.village,
    'mobile',p.mobile,'created_at',p.created_at
  ) order by t.sport,t.team_name,p.name),'[]'::jsonb)
  into v_players from public.ppl_players p join public.ppl_teams t on t.id=p.team_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'sport',f.sport,'round_name',f.round_name,'group_name',f.group_name,
    'round_order',f.round_order,'match_number',f.match_number,'match_key',f.match_key,
    'team_a',f.team_a,'team_b',f.team_b,'match_date',f.match_date,'venue',f.venue,
    'next_match_key',f.next_match_key,'next_slot',f.next_slot,'is_bye',f.is_bye,'published',f.published
  ) order by f.match_date nulls last),'[]'::jsonb)
  into v_fixtures from public.ppl_fixtures f;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'sport',r.sport,'match_key',r.match_key,'winner_team',r.winner_team,
    'team_a',r.team_a,'team_b',r.team_b,'score_a',r.score_a,'score_b',r.score_b,
    'result_text',r.result_text,'match_date',r.match_date,'published',r.published
  ) order by r.match_date desc nulls last),'[]'::jsonb)
  into v_results from public.ppl_results r;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'title',a.title,'body',a.body,'published',a.published,'created_at',a.created_at
  ) order by a.created_at desc),'[]'::jsonb)
  into v_announcements from public.ppl_announcements a;

  return jsonb_build_object(
    'teams',v_teams,'players',v_players,'fixtures',v_fixtures,
    'results',v_results,'announcements',v_announcements
  );
end;
$function$;