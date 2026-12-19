-- Let administrators remove roster entries even when doing so takes a team
-- below its normal minimum. The exception is transaction-scoped and limited
-- to the team IDs deleted through the administrator-only sheet RPC.
DO $migration$
DECLARE
  v_admin_apply text;
  v_roster_assert text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef(
    'public.ppl_admin_sheet_apply(jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure
  ) INTO v_admin_apply;

  v_old := $old_admin$
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_player_deleted',v_team_id,jsonb_build_object('player_id',v_id));
      delete from public.ppl_players where id=v_id;
$old_admin$;
  v_new := $new_admin$
      -- A minimum-roster exception is granted only inside this admin delete RPC,
      -- and only for teams whose player rows are being removed in this transaction.
      perform set_config(
        'ppl.admin_roster_minimum_bypass_team_ids',
        concat_ws(',', nullif(current_setting('ppl.admin_roster_minimum_bypass_team_ids',true),''),v_team_id::text),
        true
      );
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'spreadsheet_player_deleted',v_team_id,jsonb_build_object('player_id',v_id));
      delete from public.ppl_players where id=v_id;
$new_admin$;

  IF position(v_old in v_admin_apply)=0 THEN
    RAISE EXCEPTION 'Could not find player-delete block in ppl_admin_sheet_apply.';
  END IF;
  v_admin_apply := replace(v_admin_apply,v_old,v_new);

  SELECT pg_get_functiondef(
    'public.ppl_assert_team_roster_rules(uuid)'::regprocedure
  ) INTO v_roster_assert;

  v_old := $old_assert$
  if not (v_sport = 'Volleyball-Girls' and v_player_list_received = false)
     and v_total_member_count < v_minimum then
$old_assert$;
  v_new := $new_assert$
  if not (v_sport = 'Volleyball-Girls' and v_player_list_received = false)
     and v_total_member_count < v_minimum
     and not (
       public.ppl_is_admin()
       and position(
         ',' || p_team_id::text || ','
         in ',' || coalesce(current_setting('ppl.admin_roster_minimum_bypass_team_ids',true),'') || ','
       ) > 0
     ) then
$new_assert$;

  IF position(v_old in v_roster_assert)=0 THEN
    RAISE EXCEPTION 'Could not find minimum-roster check in ppl_assert_team_roster_rules.';
  END IF;
  v_roster_assert := replace(v_roster_assert,v_old,v_new);

  EXECUTE v_admin_apply;
  EXECUTE v_roster_assert;
END
$migration$;
