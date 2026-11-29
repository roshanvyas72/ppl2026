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
    'group_name',f.group_name,'round_name',f.round_name,'venue',f.venue,
    'team_a',coalesce(f.team_a,r.team_a),'team_b',coalesce(f.team_b,r.team_b),
    'score_a',r.score_a,'score_b',r.score_b,'result_text',r.result_text,
    'match_date',coalesce(r.match_date,f.match_date),'published',r.published
  ) order by coalesce(r.match_date,f.match_date) desc nulls last),'[]'::jsonb)
  into v_results
  from public.ppl_results r
  left join public.ppl_fixtures f on f.sport=r.sport and f.match_key=r.match_key;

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