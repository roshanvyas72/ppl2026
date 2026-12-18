-- A registration-time duplicate alert can outlive its matched player.
-- The matched_player_id FK uses ON DELETE SET NULL; a one-sided alert must
-- never be exported as a confirmed duplicate or included in the confirmed PDF.
CREATE OR REPLACE FUNCTION public.ppl_admin_duplicate_meeting_export()
RETURNS TABLE (
  flag_id uuid,
  resolution text,
  reason text,
  created_at timestamptz,
  reviewed_at timestamptz,
  sport text,
  submitted_player_id uuid,
  submitted_name text,
  submitted_father_name text,
  submitted_village text,
  submitted_mobile text,
  submitted_team_id uuid,
  submitted_team_name text,
  submitted_team_status text,
  matched_player_id uuid,
  matched_name text,
  matched_father_name text,
  matched_village text,
  matched_mobile text,
  matched_team_id uuid,
  matched_team_name text,
  matched_team_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  return query
    select
      f.id,
      f.resolution::text,
      f.reason,
      f.created_at,
      f.reviewed_at,
      t.sport::text,
      sp.id,
      sp.name,
      sp.father_name,
      sp.village,
      sp.mobile,
      st.id,
      st.team_name,
      st.status::text,
      mp.id,
      mp.name,
      mp.father_name,
      mp.village,
      mp.mobile,
      mt.id,
      mt.team_name,
      mt.status::text
    from public.ppl_duplicate_flags f
    join public.ppl_teams t on t.id = f.registration_team_id
    join public.ppl_players sp on sp.id = f.submitted_player_id
    left join public.ppl_teams st on st.id = sp.team_id
    left join public.ppl_players mp on mp.id = f.matched_player_id
    left join public.ppl_teams mt on mt.id = mp.team_id
    where f.resolution in ('Pending','Confirmed Duplicate','Cleared')
      and (mp.id is null or mt.sport is null or mt.sport = t.sport)
      and (
        f.resolution <> 'Confirmed Duplicate'
        or (
          f.matched_player_id is not null
          and mp.id is not null
          and mt.id is not null
          and mt.sport = t.sport
        )
      )
    order by t.sport, f.created_at desc, f.id;
end;
$function$;

COMMENT ON FUNCTION public.ppl_admin_duplicate_meeting_export() IS
  'Administrator-only export of registration-time duplicate alerts. Confirmed duplicate exports require both submitted and matched players to still exist in the same sport.';
