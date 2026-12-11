-- Keep historical, pre-ledger paid teams out of the current outstanding
-- balance until the organiser enters the real dated receipts and recipient details.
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
      filter (where r.entry_status='active' and not r.legacy_payment_unreconciled),0),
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
