-- Add the organiser-entered team name as a reference for payments collected before registration.
-- It does not create or link a team entry; assignment remains a separate organiser action.
alter table public.ppl_entry_payments
  add column if not exists team_name text;

drop function if exists public.ppl_admin_entry_record_unassigned_payment(
  text,numeric,text,text,text,timestamptz,text
);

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
      'team_name',coalesce(r.team_name,p.team_name),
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
  p_team_name text,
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
  v_team_name text := nullif(btrim(coalesce(p_team_name,'')),'');
  v_reference text := nullif(btrim(coalesce(p_transaction_reference,'')),'');
  v_notes text := nullif(btrim(coalesce(p_notes,'')),'');
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  if p_sport is null or p_sport not in ('Cricket','Volleyball','Shooting Ball') then
    raise exception 'Select Cricket, Volleyball or Shooting Ball for an unassigned payment.';
  end if;
  if v_team_name is null or char_length(v_team_name) < 2 or char_length(v_team_name) > 100 then
    raise exception 'Enter the team name (2 to 100 characters) to help identify this receipt later.';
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
    entry_id,sport,team_name,amount,collector,payment_mode,transaction_reference,received_at,recorded_by,notes
  ) values (
    null,p_sport,v_team_name,p_amount,p_collector,p_payment_mode,v_reference,p_received_at,auth.uid(),v_notes
  )
  returning id into v_payment_id;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'unassigned_entry_payment_received',null,jsonb_build_object(
    'payment_id',v_payment_id,
    'sport',p_sport,
    'team_name',v_team_name,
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
    'team_name',v_team_name,
    'amount',p_amount,
    'payment_status','unassigned'
  );
end;
$function$;

revoke all on function public.ppl_admin_entry_record_unassigned_payment(
  text,text,numeric,text,text,text,timestamptz,text
) from public, anon;
grant execute on function public.ppl_admin_entry_record_unassigned_payment(
  text,text,numeric,text,text,text,timestamptz,text
) to authenticated;
