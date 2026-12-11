-- Allow complete, reconciled payment-ledger records to be linked to previously verified
-- registrations, including Confirmed teams. Do not permit underpaid legacy-verified teams.

create or replace function public.ppl_admin_entry_link_team(
  p_entry_id uuid,
  p_team_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.ppl_entry_reservations%rowtype;
  v_team public.ppl_teams%rowtype;
  v_paid numeric(10,2);
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;

  select * into v_entry
  from public.ppl_entry_reservations where id=p_entry_id for update;
  if not found then raise exception 'Provisional entry not found.'; end if;
  if v_entry.entry_status<>'active' then raise exception 'This provisional entry is not active.'; end if;
  if v_entry.linked_team_id is not null then raise exception 'A full team registration is already linked to this provisional entry.'; end if;

  select * into v_team
  from public.ppl_teams where id=p_team_id for update;
  if not found then raise exception 'Full team registration not found.'; end if;
  if v_team.sport<>v_entry.sport then raise exception 'The sport of this team does not match the provisional entry.'; end if;
  if v_team.status not in ('Pending','Confirmed') then
    raise exception 'Only a Pending or Confirmed full team registration can be linked here.';
  end if;

  select coalesce(sum(amount),0) into v_paid
  from public.ppl_entry_payments
  where entry_id=p_entry_id and payment_status='received';

  -- An existing legacy payment verification or Confirmed status must be backed
  -- by a fully reconciled ledger before the registration can be linked.
  if v_entry.entry_fee>0
     and (v_team.status='Confirmed' or v_team.payment_verified_at is not null)
     and v_paid<v_entry.entry_fee then
    raise exception 'This team was already payment-verified. Record the complete entry fee in this ledger before linking it.';
  end if;

  update public.ppl_entry_reservations
  set linked_team_id=p_team_id,
      roster_received_at=coalesce(roster_received_at,now())
  where id=p_entry_id;

  if v_entry.entry_fee>0 then
    if v_paid>=v_entry.entry_fee then
      update public.ppl_teams
      set payment_verified_at=coalesce(payment_verified_at,now()),
          payment_verified_by=coalesce(payment_verified_by,auth.uid())
      where id=p_team_id;
    else
      update public.ppl_teams
      set payment_verified_at=null,payment_verified_by=null
      where id=p_team_id;
    end if;
  end if;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'provisional_entry_roster_linked',p_team_id,jsonb_build_object(
    'entry_id',p_entry_id,'provisional_team_name',v_entry.team_name,
    'registered_team_name',v_team.team_name,'sport',v_entry.sport,
    'payment_received_total',v_paid,'entry_fee',v_entry.entry_fee,
    'team_status_at_link',v_team.status
  ));

  return jsonb_build_object(
    'entry_id',p_entry_id,
    'team_id',p_team_id,
    'payment_received_total',v_paid,
    'team_status',v_team.status
  );
end;
$function$;

revoke all on function public.ppl_admin_entry_link_team(uuid,uuid) from public, anon;
grant execute on function public.ppl_admin_entry_link_team(uuid,uuid) to authenticated;
