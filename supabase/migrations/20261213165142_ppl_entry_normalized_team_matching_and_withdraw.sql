-- Safely close duplicate provisional reservations and match team names
-- when punctuation/spacing differs (for example, "Kanpur B" / "Kanpur-B").

create or replace function public.ppl_sync_team_entry_to_ledger()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  v_entry_id uuid;
  v_fee integer;
  v_paid numeric(10,2);
  v_last_recorder uuid;
  v_team_name_key text;
  v_village_key text;
begin
  v_fee := case new.sport when 'Cricket' then 1100 when 'Volleyball' then 500
    when 'Shooting Ball' then 500 else 0 end;
  v_team_name_key := lower(regexp_replace(btrim(new.team_name), '[[:space:]-]+', '', 'g'));
  v_village_key := lower(regexp_replace(coalesce(btrim(new.village), ''), '[[:space:]-]+', '', 'g'));

  select r.id into v_entry_id
  from public.ppl_entry_reservations r
  where r.entry_status='active' and r.linked_team_id is null
    and r.sport=new.sport
    and lower(regexp_replace(btrim(r.team_name), '[[:space:]-]+', '', 'g'))=v_team_name_key
    and (r.village is null or
      lower(regexp_replace(coalesce(btrim(r.village), ''), '[[:space:]-]+', '', 'g'))=v_village_key)
  order by case when lower(btrim(r.team_name))=lower(btrim(new.team_name)) then 0 else 1 end,
    case when r.village is not null then 0 else 1 end, r.created_at
  limit 1 for update;

  if v_entry_id is null then
    insert into public.ppl_entry_reservations(
      sport,team_name,village,contact_name,contact_phone,roster_received_at,
      linked_team_id,entry_source,created_by,legacy_payment_unreconciled
    ) values (
      new.sport,new.team_name,new.village,new.captain_name,new.captain_phone,
      coalesce(new.created_at,now()),new.id,'team_registration',null,
      (new.payment_verified_at is not null and v_fee>0)
    ) returning id into v_entry_id;
  else
    update public.ppl_entry_reservations
    set linked_team_id=new.id,roster_received_at=coalesce(roster_received_at,new.created_at,now())
    where id=v_entry_id;
  end if;

  select coalesce(sum(p.amount),0),
    (array_agg(p.recorded_by order by p.received_at desc,p.created_at desc))[1]
  into v_paid,v_last_recorder
  from public.ppl_entry_payments p
  where p.entry_id=v_entry_id and p.payment_status='received';

  if v_fee>0 and v_paid>=v_fee then
    update public.ppl_entry_reservations set legacy_payment_unreconciled=false where id=v_entry_id;
    update public.ppl_teams
    set payment_verified_at=coalesce(payment_verified_at,now()),
        payment_verified_by=coalesce(payment_verified_by,v_last_recorder)
    where id=new.id and status<>'Rejected';
  elsif v_fee>0 and new.payment_verified_at is not null then
    update public.ppl_entry_reservations set legacy_payment_unreconciled=true where id=v_entry_id;
  end if;
  return new;
end;
$function$;

create or replace function public.ppl_admin_entry_withdraw(p_entry_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_entry public.ppl_entry_reservations%rowtype;
  v_received numeric(10,2);
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if length(btrim(coalesce(p_reason,'')))<3 then raise exception 'Enter a reason of at least 3 characters.'; end if;
  if length(btrim(p_reason))>500 then raise exception 'The reason must be 500 characters or fewer.'; end if;

  select * into v_entry from public.ppl_entry_reservations where id=p_entry_id for update;
  if not found then raise exception 'Provisional reservation not found.'; end if;
  if v_entry.entry_status<>'active' then raise exception 'This reservation is not active.'; end if;
  if v_entry.entry_source<>'provisional' then raise exception 'Only provisional reservations can be closed here.'; end if;
  if v_entry.linked_team_id is not null then raise exception 'This reservation is already linked to a full team.'; end if;

  select coalesce(sum(amount),0) into v_received
  from public.ppl_entry_payments where entry_id=p_entry_id and payment_status='received';
  if v_received>0 then
    raise exception 'This reservation has a received payment. Link the reservation to the team instead of closing it.';
  end if;

  update public.ppl_entry_reservations set entry_status='withdrawn' where id=p_entry_id;
  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'provisional_entry_withdrawn',null,jsonb_build_object(
    'entry_id',p_entry_id,'team_name',v_entry.team_name,'sport',v_entry.sport,
    'reason',btrim(p_reason),'received_total_at_withdrawal',v_received
  ));
  return jsonb_build_object('entry_id',p_entry_id,'entry_status','withdrawn','received_total',v_received);
end;
$function$;

revoke all on function public.ppl_admin_entry_withdraw(uuid,text) from public;
revoke all on function public.ppl_admin_entry_withdraw(uuid,text) from anon;
grant execute on function public.ppl_admin_entry_withdraw(uuid,text) to authenticated;
