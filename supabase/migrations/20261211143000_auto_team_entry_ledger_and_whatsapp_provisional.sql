-- Automatically place every full team registration in the entry/payment ledger.
-- Matching name-only reservations are linked instead of duplicated. Older payment
-- verification flags are marked for organiser reconciliation, never converted into
-- fabricated collector/payment records.

alter table public.ppl_entry_reservations
  add column if not exists entry_source text not null default 'provisional',
  add column if not exists legacy_payment_unreconciled boolean not null default false;

alter table public.ppl_entry_reservations
  drop constraint if exists ppl_entry_reservations_entry_source_check;
alter table public.ppl_entry_reservations
  add constraint ppl_entry_reservations_entry_source_check
  check (entry_source in ('provisional','team_registration'));

-- Public team submissions are performed through a server-side function. For
-- automatically-created ledger rows there is no authenticated organiser creator.
alter table public.ppl_entry_reservations
  alter column created_by drop not null;

-- The public registration RPC already accepts the girls' volleyball category.
-- Keep the table constraint aligned with the registration and roster logic.
alter table public.ppl_teams
  drop constraint if exists ppl_teams_sport_check;
alter table public.ppl_teams
  add constraint ppl_teams_sport_check
  check (sport = any (array['Cricket','Volleyball','Shooting Ball','Volleyball-Girls']::text[]));

-- A team can have only one active ledger link. Payment history itself remains
-- attached to the ledger record if a team is later withdrawn/deleted.
create unique index if not exists ppl_entry_reservations_linked_team_uidx
  on public.ppl_entry_reservations(linked_team_id)
  where linked_team_id is not null;

-- Reconcile current full registrations. Use a matching unlinked name reservation
-- where possible; otherwise create a ledger entry tied directly to the team.
do $backfill$
declare
  v_team public.ppl_teams%rowtype;
  v_entry_id uuid;
  v_fee integer;
  v_paid numeric(10,2);
  v_last_recorder uuid;
begin
  for v_team in
    select * from public.ppl_teams order by created_at, id
  loop
    if exists (
      select 1 from public.ppl_entry_reservations r
      where r.linked_team_id = v_team.id
    ) then
      continue;
    end if;

    v_fee := case v_team.sport
      when 'Cricket' then 1100
      when 'Volleyball' then 500
      when 'Shooting Ball' then 500
      else 0
    end;

    v_entry_id := null;
    select r.id into v_entry_id
    from public.ppl_entry_reservations r
    where r.entry_status = 'active'
      and r.linked_team_id is null
      and r.sport = v_team.sport
      and lower(btrim(r.team_name)) = lower(btrim(v_team.team_name))
      and (r.village is null or lower(btrim(r.village)) = lower(btrim(v_team.village)))
    order by case when r.village is not null then 0 else 1 end, r.created_at
    limit 1
    for update;

    if v_entry_id is not null then
      update public.ppl_entry_reservations
      set linked_team_id = v_team.id,
          roster_received_at = coalesce(roster_received_at, v_team.created_at)
      where id = v_entry_id;
    else
      insert into public.ppl_entry_reservations(
        sport, team_name, village, contact_name, contact_phone, entry_fee,
        roster_received_at, linked_team_id, entry_source, created_by,
        legacy_payment_unreconciled
      )
      values(
        v_team.sport, v_team.team_name, v_team.village, v_team.captain_name,
        v_team.captain_phone, v_fee, v_team.created_at, v_team.id,
        'team_registration', null,
        (v_team.payment_verified_at is not null and v_fee > 0)
      )
      returning id into v_entry_id;
    end if;

    select coalesce(sum(p.amount),0),
           (array_agg(p.recorded_by order by p.received_at desc, p.created_at desc))[1]
    into v_paid, v_last_recorder
    from public.ppl_entry_payments p
    where p.entry_id = v_entry_id and p.payment_status = 'received';

    if v_fee > 0 and v_paid >= v_fee then
      update public.ppl_entry_reservations
      set legacy_payment_unreconciled = false
      where id = v_entry_id;

      update public.ppl_teams
      set payment_verified_at = coalesce(payment_verified_at, now()),
          payment_verified_by = coalesce(payment_verified_by, v_last_recorder)
      where id = v_team.id and status <> 'Rejected';
    elsif v_fee > 0 and v_team.payment_verified_at is not null then
      update public.ppl_entry_reservations
      set legacy_payment_unreconciled = true
      where id = v_entry_id;
    end if;
  end loop;
end;
$backfill$;

create or replace function public.ppl_sync_team_entry_to_ledger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry_id uuid;
  v_fee integer;
  v_paid numeric(10,2);
  v_last_recorder uuid;
begin
  v_fee := case new.sport
    when 'Cricket' then 1100
    when 'Volleyball' then 500
    when 'Shooting Ball' then 500
    else 0
  end;

  -- Prefer a precise village match. A reservation without a village is also
  -- eligible, so organisers do not have to know the village at reservation time.
  select r.id into v_entry_id
  from public.ppl_entry_reservations r
  where r.entry_status = 'active'
    and r.linked_team_id is null
    and r.sport = new.sport
    and lower(btrim(r.team_name)) = lower(btrim(new.team_name))
    and (r.village is null or lower(btrim(r.village)) = lower(btrim(new.village)))
  order by case when r.village is not null then 0 else 1 end, r.created_at
  limit 1
  for update;

  if v_entry_id is null then
    insert into public.ppl_entry_reservations(
      sport, team_name, village, contact_name, contact_phone, entry_fee,
      roster_received_at, linked_team_id, entry_source, created_by,
      legacy_payment_unreconciled
    )
    values(
      new.sport, new.team_name, new.village, new.captain_name, new.captain_phone,
      v_fee, coalesce(new.created_at, now()), new.id, 'team_registration', null,
      (new.payment_verified_at is not null and v_fee > 0)
    )
    returning id into v_entry_id;
  else
    update public.ppl_entry_reservations
    set linked_team_id = new.id,
        roster_received_at = coalesce(roster_received_at, new.created_at, now())
    where id = v_entry_id;
  end if;

  select coalesce(sum(p.amount),0),
         (array_agg(p.recorded_by order by p.received_at desc, p.created_at desc))[1]
  into v_paid, v_last_recorder
  from public.ppl_entry_payments p
  where p.entry_id = v_entry_id and p.payment_status = 'received';

  if v_fee > 0 and v_paid >= v_fee then
    update public.ppl_entry_reservations
    set legacy_payment_unreconciled = false
    where id = v_entry_id;

    update public.ppl_teams
    set payment_verified_at = coalesce(payment_verified_at, now()),
        payment_verified_by = coalesce(payment_verified_by, v_last_recorder)
    where id = new.id and status <> 'Rejected';
  elsif v_fee > 0 and new.payment_verified_at is not null then
    update public.ppl_entry_reservations
    set legacy_payment_unreconciled = true
    where id = v_entry_id;
  end if;

  return new;
end;
$function$;

drop trigger if exists trg_ppl_sync_team_entry_to_ledger on public.ppl_teams;
create trigger trg_ppl_sync_team_entry_to_ledger
after insert on public.ppl_teams
for each row execute function public.ppl_sync_team_entry_to_ledger();

revoke all on function public.ppl_sync_team_entry_to_ledger() from public, anon, authenticated;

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
      'sport',r.sport,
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
  join public.ppl_entry_reservations r on r.id=p.entry_id;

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
    'collected_total',coalesce(sum(coalesce(p.total_received,0)) filter (where r.entry_status='active'),0),
    'outstanding_total',coalesce(sum(greatest(r.entry_fee-coalesce(p.total_received,0),0))
      filter (where r.entry_status='active'),0),
    'collector_totals',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'collector',x.collector,'total_received',x.total_received,'payment_count',x.payment_count
      ) order by x.collector),'[]'::jsonb)
      from (
        select ep.collector,sum(ep.amount) as total_received,count(*) as payment_count
        from public.ppl_entry_payments ep
        join public.ppl_entry_reservations er on er.id=ep.entry_id
        where ep.payment_status='received' and er.entry_status='active'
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

create or replace function public.ppl_admin_entry_record_payment(
  p_entry_id uuid,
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
  v_entry public.ppl_entry_reservations%rowtype;
  v_payment_id uuid;
  v_paid numeric(10,2);
  v_new_total numeric(10,2);
  v_reference text := nullif(btrim(coalesce(p_transaction_reference,'')),'');
  v_notes text := nullif(btrim(coalesce(p_notes,'')),'');
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then
    raise exception 'Enter a payment amount greater than zero, up to two decimal places.';
  end if;
  if p_collector not in ('Roshan Vyas','Sanjay Pushkarna') then
    raise exception 'Select Roshan Vyas or Sanjay Pushkarna as the person who received the payment.';
  end if;
  if p_payment_mode not in ('UPI','Cash','Bank Transfer','Other') then
    raise exception 'Select a valid payment mode.';
  end if;
  if v_reference is not null and length(v_reference)>120 then raise exception 'Transaction reference must be 120 characters or fewer.'; end if;
  if v_notes is not null and length(v_notes)>1000 then raise exception 'Payment notes must be 1000 characters or fewer.'; end if;
  if p_received_at is null or p_received_at>now()+interval '5 minutes' then
    raise exception 'Enter a valid payment date and time.';
  end if;

  select * into v_entry
  from public.ppl_entry_reservations
  where id=p_entry_id
  for update;
  if not found then raise exception 'Entry not found.'; end if;
  if v_entry.entry_status<>'active' then raise exception 'This entry is not active.'; end if;
  if v_entry.entry_fee<=0 then raise exception 'This sport does not have an entry fee.'; end if;

  select coalesce(sum(amount),0) into v_paid
  from public.ppl_entry_payments
  where entry_id=p_entry_id and payment_status='received';

  if v_paid+p_amount>v_entry.entry_fee then
    raise exception 'This payment is higher than the remaining balance of Rs. %.',
      (v_entry.entry_fee-v_paid);
  end if;

  insert into public.ppl_entry_payments(
    entry_id,amount,collector,payment_mode,transaction_reference,received_at,recorded_by,notes
  ) values (
    p_entry_id,p_amount,p_collector,p_payment_mode,v_reference,coalesce(p_received_at,now()),auth.uid(),v_notes
  )
  returning id into v_payment_id;

  v_new_total:=v_paid+p_amount;

  if v_new_total>=v_entry.entry_fee then
    update public.ppl_entry_reservations
    set legacy_payment_unreconciled=false
    where id=p_entry_id;

    if v_entry.linked_team_id is not null then
      update public.ppl_teams
      set payment_verified_at=coalesce(payment_verified_at,now()),
          payment_verified_by=coalesce(payment_verified_by,auth.uid())
      where id=v_entry.linked_team_id and status<>'Rejected';
      insert into public.ppl_audit(admin_user,action,team_id,details)
      values(auth.uid(),'entry_fee_verified_from_ledger',v_entry.linked_team_id,
        jsonb_build_object('entry_id',p_entry_id,'payment_id',v_payment_id,'total_received',v_new_total));
    end if;
  end if;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'provisional_entry_payment_received',v_entry.linked_team_id,jsonb_build_object(
    'entry_id',p_entry_id,'payment_id',v_payment_id,'team_name',v_entry.team_name,
    'amount',p_amount,'collector',p_collector,'payment_mode',p_payment_mode,
    'transaction_reference',v_reference,'total_received',v_new_total,'entry_fee',v_entry.entry_fee
  ));

  return jsonb_build_object(
    'payment_id',v_payment_id,
    'entry_id',p_entry_id,
    'total_received',v_new_total,
    'balance_due',greatest(v_entry.entry_fee-v_new_total,0),
    'payment_status',case when v_new_total>=v_entry.entry_fee then 'paid' else 'partial' end
  );
end;
$function$;

revoke all on function public.ppl_admin_entry_register_export() from public, anon;
revoke all on function public.ppl_admin_entry_record_payment(uuid,numeric,text,text,text,timestamptz,text) from public, anon;
grant execute on function public.ppl_admin_entry_register_export() to authenticated;
grant execute on function public.ppl_admin_entry_record_payment(uuid,numeric,text,text,text,timestamptz,text) to authenticated;
