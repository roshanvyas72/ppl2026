-- Allow organisers to record a receipt before a team registration exists,
-- then attach that same receipt to the automatically-created team-registration ledger row.
-- This migration does not create provisional team entries and does not change team statuses.

alter table public.ppl_entry_payments
  alter column entry_id drop not null,
  add column if not exists sport text;

update public.ppl_entry_payments p
set sport = r.sport
from public.ppl_entry_reservations r
where r.id = p.entry_id
  and p.sport is null;

do $constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.ppl_entry_payments'::regclass
      and conname = 'ppl_entry_payments_sport_valid'
  ) then
    alter table public.ppl_entry_payments
      add constraint ppl_entry_payments_sport_valid
      check (sport is null or sport in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls'));
  end if;
end;
$constraint$;

create index if not exists ppl_entry_payments_unassigned_received_idx
  on public.ppl_entry_payments(received_at desc)
  where entry_id is null and payment_status = 'received';

create or replace function public.ppl_admin_entry_register_export()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entries jsonb;
  v_payments jsonb;
  v_summary jsonb;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',r.id,
      'sport',r.sport,
      'team_name',r.team_name,
      'village',r.village,
      'contact_name',r.contact_name,
      'contact_phone',r.contact_phone,
      'notes',r.notes,
      'entry_fee',r.entry_fee,
      'entry_source',r.entry_source,
      'legacy_payment_unreconciled',r.legacy_payment_unreconciled,
      'roster_due_date',r.roster_due_date,
      'roster_received_at',r.roster_received_at,
      'linked_team_id',r.linked_team_id,
      'linked_team_name',t.team_name,
      'linked_team_status',t.status,
      'entry_status',r.entry_status,
      'created_at',r.created_at,
      'payment_received_total',coalesce(p.total_received,0),
      'balance_due',greatest(r.entry_fee - coalesce(p.total_received,0),0),
      'payment_status',case
        when r.entry_status = 'withdrawn' then 'withdrawn'
        when r.entry_fee = 0 then 'not_required'
        when r.legacy_payment_unreconciled then 'legacy_unreconciled'
        when coalesce(p.total_received,0) = 0 then 'unpaid'
        when coalesce(p.total_received,0) < r.entry_fee then 'partial'
        else 'paid'
      end
    ) order by r.created_at desc
  ),'[]'::jsonb)
  into v_entries
  from public.ppl_entry_reservations r
  left join public.ppl_teams t on t.id=r.linked_team_id
  left join lateral (
    select coalesce(sum(ep.amount),0) as total_received
    from public.ppl_entry_payments ep
    where ep.entry_id=r.id and ep.payment_status='received'
  ) p on true;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',p.id,
      'entry_id',p.entry_id,
      'team_name',r.team_name,
      'sport',coalesce(p.sport,r.sport),
      'amount',p.amount,
      'collector',p.collector,
      'payment_mode',p.payment_mode,
      'transaction_reference',p.transaction_reference,
      'received_at',p.received_at,
      'recorded_by',p.recorded_by,
      'notes',p.notes,
      'payment_status',p.payment_status,
      'reversed_at',p.reversed_at,
      'reversed_by',p.reversed_by,
      'reversal_reason',p.reversal_reason
    ) order by p.received_at desc,p.created_at desc
  ),'[]'::jsonb)
  into v_payments
  from public.ppl_entry_payments p
  left join public.ppl_entry_reservations r on r.id=p.entry_id;

  select jsonb_build_object(
    'entry_count',count(*) filter (where r.entry_status='active'),
    'roster_pending_count',count(*) filter (
      where r.entry_status='active' and r.linked_team_id is null
    ),
    'roster_received_count',count(*) filter (
      where r.entry_status='active' and r.linked_team_id is not null
    ),
    'legacy_unreconciled_count',count(*) filter (
      where r.entry_status='active' and r.legacy_payment_unreconciled
    ),
    'legacy_unreconciled_total',coalesce(sum(r.entry_fee) filter (
      where r.entry_status='active' and r.legacy_payment_unreconciled
    ),0),
    'expected_total',coalesce(sum(r.entry_fee) filter (where r.entry_status='active'),0),
    'collected_total',(select coalesce(sum(ep.amount),0)
      from public.ppl_entry_payments ep where ep.payment_status='received'),
    'outstanding_total',coalesce(sum(greatest(r.entry_fee-coalesce(p.total_received,0),0))
      filter (where r.entry_status='active' and not r.legacy_payment_unreconciled),0),
    'collector_totals',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'collector',x.collector,'total_received',x.total_received,'payment_count',x.payment_count
      ) order by x.collector),'[]'::jsonb)
      from (
        select ep.collector,sum(ep.amount) as total_received,count(*) as payment_count
        from public.ppl_entry_payments ep
        where ep.payment_status='received'
        group by ep.collector
      ) x
    )
  )
  into v_summary
  from public.ppl_entry_reservations r
  left join lateral (
    select coalesce(sum(ep.amount),0) as total_received
    from public.ppl_entry_payments ep
    where ep.entry_id=r.id and ep.payment_status='received'
  ) p on true;

  return jsonb_build_object(
    'entries',v_entries,
    'payments',v_payments,
    'summary',coalesce(v_summary,'{}'::jsonb)
  );
end;
$function$;

create or replace function public.ppl_admin_entry_record_unassigned_payment(
  p_sport text,
  p_amount numeric,
  p_collector text,
  p_payment_mode text,
  p_transaction_reference text default null,
  p_received_at timestamptz default now(),
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment_id uuid;
  v_entry_fee integer;
  v_reference text := nullif(btrim(coalesce(p_transaction_reference,'')),'');
  v_notes text := nullif(btrim(coalesce(p_notes,'')),'');
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  if p_sport is null or p_sport not in ('Cricket','Volleyball','Shooting Ball') then
    raise exception 'Select Cricket, Volleyball or Shooting Ball for an unassigned payment.';
  end if;
  v_entry_fee := case p_sport when 'Cricket' then 1100 else 500 end;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2) or p_amount > v_entry_fee then
    raise exception 'Enter a payment amount greater than zero and not above the sport entry fee.';
  end if;
  if p_collector is null or p_collector not in ('Roshan Vyas','Sanjay Pushkarna') then
    raise exception 'Select Roshan Vyas or Sanjay Pushkarna as the person who received the payment.';
  end if;
  if p_payment_mode is null or p_payment_mode not in ('UPI','Cash','Bank Transfer','Other') then
    raise exception 'Select a valid payment mode.';
  end if;
  if v_reference is not null and length(v_reference) > 120 then
    raise exception 'Transaction reference must be 120 characters or fewer.';
  end if;
  if v_notes is not null and length(v_notes) > 1000 then
    raise exception 'Payment notes must be 1000 characters or fewer.';
  end if;
  if p_received_at is null or p_received_at > now() + interval '5 minutes' then
    raise exception 'Enter a valid payment date and time.';
  end if;

  insert into public.ppl_entry_payments(
    entry_id,sport,amount,collector,payment_mode,transaction_reference,received_at,recorded_by,notes
  ) values (
    null,p_sport,p_amount,p_collector,p_payment_mode,v_reference,p_received_at,auth.uid(),v_notes
  )
  returning id into v_payment_id;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'unassigned_entry_payment_received',null,jsonb_build_object(
    'payment_id',v_payment_id,
    'sport',p_sport,
    'amount',p_amount,
    'collector',p_collector,
    'payment_mode',p_payment_mode,
    'transaction_reference',v_reference,
    'received_at',p_received_at
  ));

  return jsonb_build_object(
    'payment_id',v_payment_id,
    'entry_id',null,
    'sport',p_sport,
    'amount',p_amount,
    'payment_status','unassigned'
  );
end;
$function$;

create or replace function public.ppl_admin_entry_assign_unassigned_payment(
  p_payment_id uuid,
  p_entry_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.ppl_entry_payments%rowtype;
  v_entry public.ppl_entry_reservations%rowtype;
  v_team public.ppl_teams%rowtype;
  v_already_received numeric(10,2);
  v_new_total numeric(10,2);
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  select * into v_payment
  from public.ppl_entry_payments
  where id = p_payment_id
  for update;
  if not found then raise exception 'Payment receipt not found.'; end if;
  if v_payment.payment_status <> 'received' then
    raise exception 'Only an active received payment can be assigned.';
  end if;
  if v_payment.entry_id is not null then
    raise exception 'This payment has already been assigned to a team entry.';
  end if;
  if v_payment.sport is null then
    raise exception 'The payment has no sport recorded and cannot be assigned safely.';
  end if;

  select * into v_entry
  from public.ppl_entry_reservations
  where id = p_entry_id
  for update;
  if not found then raise exception 'Team registration ledger entry not found.'; end if;
  if v_entry.entry_status <> 'active' then
    raise exception 'This team registration is not active.';
  end if;
  if v_entry.entry_source <> 'team_registration' or v_entry.linked_team_id is null then
    raise exception 'Select a full team registration submitted through the portal.';
  end if;
  if v_entry.sport <> v_payment.sport then
    raise exception 'The payment sport does not match the registered team sport.';
  end if;
  if v_entry.legacy_payment_unreconciled then
    raise exception 'Reconcile this team legacy payment record before assigning another receipt.';
  end if;
  if v_entry.entry_fee <= 0 then
    raise exception 'This sport does not have an entry fee.';
  end if;

  select * into v_team
  from public.ppl_teams
  where id = v_entry.linked_team_id
  for update;
  if not found then raise exception 'The linked portal team was not found.'; end if;
  if v_team.status <> 'Pending' then
    raise exception 'Only a Pending full team registration can receive an unassigned payment.';
  end if;
  if v_team.payment_verified_at is not null then
    raise exception 'This team already has a verified payment. Reconcile its payment record before assigning another receipt.';
  end if;

  select coalesce(sum(amount),0) into v_already_received
  from public.ppl_entry_payments
  where entry_id = p_entry_id and payment_status = 'received';

  if v_already_received + v_payment.amount > v_entry.entry_fee then
    raise exception 'This receipt exceeds the remaining team entry balance of Rs. %.',
      (v_entry.entry_fee - v_already_received);
  end if;

  update public.ppl_entry_payments
  set entry_id = p_entry_id,
      sport = v_entry.sport
  where id = p_payment_id and entry_id is null;

  if not found then
    raise exception 'This payment was assigned by another organiser. Refresh the payment register.';
  end if;

  v_new_total := v_already_received + v_payment.amount;

  if v_new_total >= v_entry.entry_fee then
    update public.ppl_entry_reservations
    set legacy_payment_unreconciled = false
    where id = p_entry_id;

    update public.ppl_teams
    set payment_verified_at = coalesce(payment_verified_at,now()),
        payment_verified_by = coalesce(payment_verified_by,auth.uid())
    where id = v_entry.linked_team_id and status = 'Pending';
  end if;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'unassigned_entry_payment_assigned',v_entry.linked_team_id,jsonb_build_object(
    'payment_id',p_payment_id,
    'entry_id',p_entry_id,
    'team_name',v_team.team_name,
    'sport',v_entry.sport,
    'amount',v_payment.amount,
    'collector',v_payment.collector,
    'previously_received',v_already_received,
    'total_received',v_new_total,
    'balance_due',greatest(v_entry.entry_fee-v_new_total,0)
  ));

  return jsonb_build_object(
    'payment_id',p_payment_id,
    'entry_id',p_entry_id,
    'team_id',v_entry.linked_team_id,
    'total_received',v_new_total,
    'balance_due',greatest(v_entry.entry_fee-v_new_total,0),
    'payment_status',case when v_new_total >= v_entry.entry_fee then 'paid' else 'partial' end
  );
end;
$function$;

revoke all on function public.ppl_admin_entry_record_unassigned_payment(text,numeric,text,text,text,timestamptz,text) from public, anon;
revoke all on function public.ppl_admin_entry_assign_unassigned_payment(uuid,uuid) from public, anon;
grant execute on function public.ppl_admin_entry_record_unassigned_payment(text,numeric,text,text,text,timestamptz,text) to authenticated;
grant execute on function public.ppl_admin_entry_assign_unassigned_payment(uuid,uuid) to authenticated;
