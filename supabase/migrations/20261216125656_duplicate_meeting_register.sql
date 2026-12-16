-- Add a Confirmed Duplicate resolution to the full existing-player scan.
alter table public.ppl_duplicate_scan_reviews
  drop constraint if exists ppl_duplicate_scan_reviews_resolution_check;

alter table public.ppl_duplicate_scan_reviews
  add constraint ppl_duplicate_scan_reviews_resolution_check
  check (resolution = any (array['Pending','Not Duplicate','Confirmed Duplicate']::text[]));

-- Export every registration-time duplicate alert for the organiser's meeting register.
-- This includes Pending, Confirmed Duplicate and Cleared records; private identity
-- fields are returned only after the administrator allowlist check succeeds.
create or replace function public.ppl_admin_duplicate_meeting_export()
returns table (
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
language plpgsql
security definer
set search_path to 'public'
as $function$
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
    order by t.sport, f.created_at desc, f.id;
end;
$function$;

comment on function public.ppl_admin_duplicate_meeting_export() is
  'Administrator-only export of registration-time duplicate flags and private player identity fields for the sport-wise PPL meeting register.';

revoke all on function public.ppl_admin_duplicate_meeting_export() from public, anon;
grant execute on function public.ppl_admin_duplicate_meeting_export() to authenticated;

notify pgrst, 'reload schema';
