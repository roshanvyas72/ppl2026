-- PPL-2026: organiser verification of captain phone and entry-fee payment.
-- A team may only move to Confirmed after both checks are recorded.

alter table public.ppl_teams
  add column if not exists captain_verified_at timestamptz,
  add column if not exists captain_verified_by uuid references auth.users(id),
  add column if not exists captain_verification_method text,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists payment_verified_by uuid references auth.users(id);

alter table public.ppl_teams
  drop constraint if exists ppl_teams_captain_verification_method_check;

alter table public.ppl_teams
  add constraint ppl_teams_captain_verification_method_check
  check (
    captain_verification_method is null
    or captain_verification_method in ('whatsapp','phone','in_person','community_reference','other')
  );

create or replace function public.ppl_enforce_team_confirmation_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  -- If the captain's identity/contact changes, the previous captain verification
  -- is no longer valid. A previously confirmed team returns to Pending.
  if new.captain_phone is distinct from old.captain_phone
     or new.captain_name is distinct from old.captain_name then
    new.captain_verified_at := null;
    new.captain_verified_by := null;
    new.captain_verification_method := null;
    if new.status = 'Confirmed' then
      new.status := 'Pending';
    end if;
  end if;

  if new.status = 'Confirmed'
     and (new.captain_verified_at is null or new.payment_verified_at is null) then
    raise exception 'Verify the captain WhatsApp number and the entry-fee payment before confirming this team.';
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_ppl_enforce_team_confirmation_verification on public.ppl_teams;
create trigger trg_ppl_enforce_team_confirmation_verification
before update on public.ppl_teams
for each row execute function public.ppl_enforce_team_confirmation_verification();

create or replace function public.ppl_admin_set_captain_verification(
  p_team_id uuid,
  p_verified boolean,
  p_method text default 'whatsapp'
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_team public.ppl_teams%rowtype;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  select * into v_team
  from public.ppl_teams
  where id = p_team_id
  for update;

  if not found then
    raise exception 'Team registration not found.';
  end if;

  if coalesce(p_verified, false) then
    if p_method not in ('whatsapp','phone','in_person','community_reference','other') then
      raise exception 'Choose a valid captain verification method.';
    end if;

    update public.ppl_teams
    set captain_verified_at = now(),
        captain_verified_by = auth.uid(),
        captain_verification_method = p_method
    where id = p_team_id;

    insert into public.ppl_audit(admin_user, action, team_id, details)
    values (
      auth.uid(),
      'captain_verified',
      p_team_id,
      jsonb_build_object('method', p_method, 'captain_phone', v_team.captain_phone)
    );
  else
    update public.ppl_teams
    set captain_verified_at = null,
        captain_verified_by = null,
        captain_verification_method = null,
        status = case when status = 'Confirmed' then 'Pending' else status end
    where id = p_team_id;

    insert into public.ppl_audit(admin_user, action, team_id, details)
    values (auth.uid(), 'captain_verification_reset', p_team_id, '{}'::jsonb);
  end if;
end;
$function$;

create or replace function public.ppl_admin_set_payment_verification(
  p_team_id uuid,
  p_verified boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $function$
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  if not exists (select 1 from public.ppl_teams where id = p_team_id) then
    raise exception 'Team registration not found.';
  end if;

  if coalesce(p_verified, false) then
    update public.ppl_teams
    set payment_verified_at = now(),
        payment_verified_by = auth.uid()
    where id = p_team_id;

    insert into public.ppl_audit(admin_user, action, team_id, details)
    values (auth.uid(), 'entry_fee_verified', p_team_id, '{}'::jsonb);
  else
    update public.ppl_teams
    set payment_verified_at = null,
        payment_verified_by = null,
        status = case when status = 'Confirmed' then 'Pending' else status end
    where id = p_team_id;

    insert into public.ppl_audit(admin_user, action, team_id, details)
    values (auth.uid(), 'entry_fee_verification_reset', p_team_id, '{}'::jsonb);
  end if;
end;
$function$;

revoke all on function public.ppl_admin_set_captain_verification(uuid, boolean, text) from public, anon;
grant execute on function public.ppl_admin_set_captain_verification(uuid, boolean, text) to authenticated;
revoke all on function public.ppl_admin_set_payment_verification(uuid, boolean) from public, anon;
grant execute on function public.ppl_admin_set_payment_verification(uuid, boolean) to authenticated;

create or replace function public.ppl_admin_sheet_export()
returns jsonb
language plpgsql
security definer
set search_path = public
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
