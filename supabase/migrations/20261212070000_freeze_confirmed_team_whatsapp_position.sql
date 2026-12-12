-- Freeze the WhatsApp entry-list position when a team is confirmed.
-- Admin-added roster rows must not change the confirmation milestone.

alter table public.ppl_teams
  add column if not exists confirmed_at timestamptz;

-- Backfill the current confirmed teams from their first Confirmed status event
-- after the most recent non-Confirmed status event. Use the roster/payment
-- readiness milestone only as a fallback for any legacy row without an audit.
update public.ppl_teams t
set confirmed_at = coalesce(
  (
    select min(a.created_at)
    from public.ppl_audit a
    where a.team_id = t.id
      and a.action = 'registration_status_changed'
      and a.details->>'status' = 'Confirmed'
      and a.created_at > coalesce(
        (
          select max(previous_status.created_at)
          from public.ppl_audit previous_status
          where previous_status.team_id = t.id
            and previous_status.action = 'registration_status_changed'
            and previous_status.details->>'status' <> 'Confirmed'
        ),
        '-infinity'::timestamptz
      )
  ),
  greatest(
    t.created_at,
    coalesce(t.payment_verified_at, t.created_at),
    coalesce(
      (select max(p.created_at) from public.ppl_players p where p.team_id = t.id),
      t.created_at
    )
  )
)
where t.status = 'Confirmed'
  and t.confirmed_at is null;

update public.ppl_teams
set confirmed_at = null
where status <> 'Confirmed'
  and confirmed_at is not null;

create index if not exists ppl_audit_registration_status_team_time_idx
  on public.ppl_audit(team_id, created_at)
  where action = 'registration_status_changed';

-- Repeatedly clicking the already-selected status is a no-op: it must not
-- generate a new audit event or shift a team's frozen confirmation time.
create or replace function public.ppl_admin_set_status(
  p_team_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_current_status text;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  if p_status not in ('Pending','Confirmed','Rejected') then
    raise exception 'Invalid status.';
  end if;

  select t.status
    into v_current_status
  from public.ppl_teams t
  where t.id = p_team_id
  for update;

  if not found then
    raise exception 'Registration not found.';
  end if;

  if v_current_status is not distinct from p_status then
    return;
  end if;

  update public.ppl_teams
  set status = p_status,
      confirmed_at = case when p_status = 'Confirmed' then now() else null end
  where id = p_team_id;

  insert into public.ppl_audit(admin_user, action, team_id, details)
  values (auth.uid(), 'registration_status_changed', p_team_id, jsonb_build_object('status', p_status));
end;
$function$;

-- Include the stable confirmation timestamp in the organiser export.
create or replace function public.ppl_admin_sheet_export()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_teams jsonb;
  v_players jsonb;
  v_fixtures jsonb;
  v_results jsonb;
  v_announcements jsonb;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,
    'sport',t.sport,
    'team_name',t.team_name,
    'village',t.village,
    'captain_name',t.captain_name,
    'captain_father_name',t.captain_father_name,
    'captain_phone',t.captain_phone,
    'registration_ref',t.registration_ref,
    'status',t.status,
    'duplicate_review',t.duplicate_review,
    'captain_verified_at',t.captain_verified_at,
    'captain_verified_by',t.captain_verified_by,
    'captain_verification_method',t.captain_verification_method,
    'payment_verified_at',t.payment_verified_at,
    'payment_verified_by',t.payment_verified_by,
    'confirmed_at',t.confirmed_at,
    'created_at',t.created_at,
    'player_count',(select count(*) from public.ppl_players p where p.team_id=t.id)
  ) order by t.created_at desc),'[]'::jsonb)
  into v_teams from public.ppl_teams t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'team_id',p.team_id,'team_name',t.team_name,'sport',t.sport,
    'name',p.name,'father_name',p.father_name,'village',p.village,
    'mobile',p.mobile,'created_at',p.created_at
  ) order by t.sport,t.team_name,p.name),'[]'::jsonb)
  into v_players
  from public.ppl_players p
  join public.ppl_teams t on t.id=p.team_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'sport',f.sport,'round_name',f.round_name,'group_name',f.group_name,
    'round_order',f.round_order,'match_number',f.match_number,'match_key',f.match_key,
    'team_a',f.team_a,'team_b',f.team_b,'match_date',f.match_date,'match_time',f.match_time,'venue',f.venue,
    'next_match_key',f.next_match_key,'next_slot',f.next_slot,'is_bye',f.is_bye,'published',f.published
  ) order by f.match_date nulls last),'[]'::jsonb)
  into v_fixtures from public.ppl_fixtures f;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'sport',r.sport,'match_key',r.match_key,'winner_team',r.winner_team,
    'group_name',f.group_name,'round_name',f.round_name,'venue',f.venue,
    'team_a',coalesce(f.team_a,r.team_a),'team_b',coalesce(f.team_b,r.team_b),
    'score_a',r.score_a,'score_b',r.score_b,'result_text',r.result_text,
    'match_date',coalesce(r.match_date,f.match_date),'match_time',f.match_time,'published',r.published
  ) order by coalesce(r.match_date,f.match_date) desc nulls last),'[]'::jsonb)
  into v_results
  from public.ppl_results r
  left join public.ppl_fixtures f on f.sport=r.sport and f.match_key=r.match_key;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'title',a.title,'body',a.body,'published',a.published,'created_at',a.created_at
  ) order by a.created_at desc),'[]'::jsonb)
  into v_announcements from public.ppl_announcements a;

  return jsonb_build_object(
    'teams',v_teams,
    'players',v_players,
    'fixtures',v_fixtures,
    'results',v_results,
    'announcements',v_announcements
  );
end;
$function$;
