-- Track unpaid entry fees accepted at an organiser's risk separately from actual receipts.
-- Existing receipts can be converted atomically into risk records without deleting audit history.

create table public.ppl_entry_organiser_risks (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.ppl_entry_reservations(id) on delete restrict,
  source_payment_id uuid unique references public.ppl_entry_payments(id) on delete restrict,
  amount numeric(10,2) not null check (amount > 0),
  settled_amount numeric(10,2) not null default 0 check (settled_amount >= 0 and settled_amount <= amount),
  responsible_organiser text not null
    check (responsible_organiser in ('Roshan Vyas','Sanjay Pushkarna')),
  status text not null default 'outstanding'
    check (status in ('outstanding','settled')),
  notes text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  settled_by uuid references auth.users(id),
  constraint ppl_entry_organiser_risk_status_consistency check (
    (status = 'outstanding' and settled_amount < amount and settled_at is null)
    or (status = 'settled' and settled_amount = amount and settled_at is not null)
  ),
  constraint ppl_entry_organiser_risk_notes_length check (notes is null or length(notes) <= 500)
);

create index ppl_entry_organiser_risks_entry_idx
  on public.ppl_entry_organiser_risks(entry_id, created_at);
create index ppl_entry_organiser_risks_status_idx
  on public.ppl_entry_organiser_risks(status, responsible_organiser);

alter table public.ppl_entry_organiser_risks enable row level security;
revoke all on table public.ppl_entry_organiser_risks from anon, authenticated;

-- An incoming genuine receipt reduces any outstanding organiser-risk commitment
-- for that entry, oldest commitment first. The receipt itself remains the only
-- item counted in collections.
create or replace function public.ppl_apply_organiser_risk_to_received_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_remaining numeric(10,2);
  v_risk public.ppl_entry_organiser_risks%rowtype;
  v_apply numeric(10,2);
  v_new_settled numeric(10,2);
begin
  if new.payment_status <> 'received' or new.entry_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.payment_status = 'received' and old.entry_id = new.entry_id then
      return new;
    end if;
    if old.entry_id is not null and old.entry_id is distinct from new.entry_id then
      return new;
    end if;
  end if;

  -- Serialize risk allocation with manual risk assignments and payment recording.
  perform 1
  from public.ppl_entry_reservations
  where id = new.entry_id
  for update;

  v_remaining := new.amount;
  for v_risk in
    select *
    from public.ppl_entry_organiser_risks
    where entry_id = new.entry_id
      and status = 'outstanding'
      and settled_amount < amount
    order by created_at, id
    for update
  loop
    exit when v_remaining <= 0;
    v_apply := least(v_remaining, v_risk.amount - v_risk.settled_amount);
    v_new_settled := v_risk.settled_amount + v_apply;

    update public.ppl_entry_organiser_risks
    set settled_amount = v_new_settled,
        status = case when v_new_settled = amount then 'settled' else 'outstanding' end,
        settled_at = case when v_new_settled = amount then now() else null end,
        settled_by = case when v_new_settled = amount then auth.uid() else null end
    where id = v_risk.id;

    insert into public.ppl_audit(admin_user, action, team_id, details)
    select auth.uid(),
      case when v_new_settled = v_risk.amount then 'organiser_risk_settled' else 'organiser_risk_partially_settled' end,
      r.linked_team_id,
      jsonb_build_object(
        'risk_id', v_risk.id,
        'entry_id', new.entry_id,
        'payment_id', new.id,
        'responsible_organiser', v_risk.responsible_organiser,
        'payment_applied', v_apply,
        'settled_amount', v_new_settled,
        'risk_amount', v_risk.amount
      )
    from public.ppl_entry_reservations r
    where r.id = new.entry_id;

    v_remaining := v_remaining - v_apply;
  end loop;

  return new;
end;
$function$;

drop trigger if exists ppl_entry_payment_apply_organiser_risk on public.ppl_entry_payments;
create trigger ppl_entry_payment_apply_organiser_risk
after insert or update of entry_id, payment_status
on public.ppl_entry_payments
for each row
execute function public.ppl_apply_organiser_risk_to_received_payment();

create or replace function public.ppl_admin_entry_add_organiser_risk(
  p_entry_id uuid,
  p_amount numeric,
  p_responsible_organiser text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.ppl_entry_reservations%rowtype;
  v_paid numeric(10,2);
  v_risk numeric(10,2);
  v_available numeric(10,2);
  v_notes text := nullif(btrim(coalesce(p_notes,'')),'');
  v_risk_id uuid;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2) then
    raise exception 'Enter an amount greater than zero, up to two decimal places.';
  end if;
  if p_responsible_organiser not in ('Roshan Vyas','Sanjay Pushkarna') then
    raise exception 'Select Roshan Vyas or Sanjay Pushkarna as the responsible organiser.';
  end if;
  if v_notes is not null and length(v_notes) > 500 then
    raise exception 'Notes must be 500 characters or fewer.';
  end if;

  select * into v_entry
  from public.ppl_entry_reservations
  where id = p_entry_id
  for update;
  if not found then raise exception 'Team entry not found.'; end if;
  if v_entry.entry_status <> 'active' then raise exception 'This team entry is not active.'; end if;
  if v_entry.entry_fee is null or v_entry.entry_fee <= 0 then
    raise exception 'This team does not have an entry fee.';
  end if;
  if v_entry.legacy_payment_unreconciled then
    raise exception 'Reconcile historical payment receipts before assigning organiser risk.';
  end if;

  select coalesce(sum(amount),0) into v_paid
  from public.ppl_entry_payments
  where entry_id = p_entry_id and payment_status = 'received';

  select coalesce(sum(amount - settled_amount),0) into v_risk
  from public.ppl_entry_organiser_risks
  where entry_id = p_entry_id and status = 'outstanding';

  v_available := greatest(v_entry.entry_fee - v_paid - v_risk,0);
  if p_amount > v_available then
    raise exception 'The amount exceeds the unassigned outstanding balance of Rs. %.', v_available;
  end if;

  insert into public.ppl_entry_organiser_risks(
    entry_id, amount, responsible_organiser, notes, recorded_by
  ) values (
    p_entry_id, p_amount, p_responsible_organiser, v_notes, auth.uid()
  ) returning id into v_risk_id;

  insert into public.ppl_audit(admin_user, action, team_id, details)
  values(auth.uid(),'organiser_risk_assigned',v_entry.linked_team_id,jsonb_build_object(
    'risk_id',v_risk_id,
    'entry_id',p_entry_id,
    'team_name',v_entry.team_name,
    'sport',v_entry.sport,
    'amount',p_amount,
    'responsible_organiser',p_responsible_organiser,
    'notes',v_notes
  ));

  return jsonb_build_object(
    'risk_id',v_risk_id,
    'entry_id',p_entry_id,
    'amount',p_amount,
    'responsible_organiser',p_responsible_organiser,
    'status','outstanding'
  );
end;
$function$;

create or replace function public.ppl_admin_entry_convert_payment_to_organiser_risk(
  p_payment_id uuid,
  p_responsible_organiser text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.ppl_entry_payments%rowtype;
  v_entry public.ppl_entry_reservations%rowtype;
  v_paid_before numeric(10,2);
  v_existing_risk numeric(10,2);
  v_balance_after_reversal numeric(10,2);
  v_notes text := nullif(btrim(coalesce(p_notes,'')),'');
  v_risk_id uuid;
  v_reason text;
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_responsible_organiser not in ('Roshan Vyas','Sanjay Pushkarna') then
    raise exception 'Select Roshan Vyas or Sanjay Pushkarna as the responsible organiser.';
  end if;
  if v_notes is not null and length(v_notes) > 500 then
    raise exception 'Notes must be 500 characters or fewer.';
  end if;

  select * into v_payment
  from public.ppl_entry_payments
  where id = p_payment_id
  for update;
  if not found then raise exception 'Payment receipt not found.'; end if;
  if v_payment.payment_status <> 'received' then
    raise exception 'Only an active received receipt can be converted.';
  end if;
  if v_payment.entry_id is null then
    raise exception 'Assign this receipt to a team entry before converting it to organiser risk.';
  end if;

  select * into v_entry
  from public.ppl_entry_reservations
  where id = v_payment.entry_id
  for update;
  if not found then raise exception 'The linked team entry was not found.'; end if;
  if v_entry.entry_status <> 'active' then raise exception 'This team entry is not active.'; end if;
  if v_entry.entry_fee is null or v_entry.entry_fee <= 0 then
    raise exception 'This team does not have an entry fee.';
  end if;
  if v_entry.legacy_payment_unreconciled then
    raise exception 'Reconcile historical payment receipts before converting this receipt.';
  end if;

  select coalesce(sum(amount),0) into v_paid_before
  from public.ppl_entry_payments
  where entry_id = v_entry.id and payment_status = 'received';

  select coalesce(sum(amount - settled_amount),0) into v_existing_risk
  from public.ppl_entry_organiser_risks
  where entry_id = v_entry.id and status = 'outstanding';

  v_balance_after_reversal := greatest(v_entry.entry_fee - (v_paid_before - v_payment.amount),0);
  if v_existing_risk + v_payment.amount > v_balance_after_reversal then
    raise exception 'This conversion exceeds the remaining entry balance after existing organiser-risk assignments.';
  end if;

  v_reason := 'Converted to organiser risk assigned to ' || p_responsible_organiser ||
    '. No money was received; original receipt excluded from collection totals.' ||
    case when v_notes is null then '' else ' Notes: ' || v_notes end;

  update public.ppl_entry_payments
  set payment_status = 'reversed',
      reversed_at = now(),
      reversed_by = auth.uid(),
      reversal_reason = left(v_reason,500)
  where id = p_payment_id and payment_status = 'received';
  if not found then raise exception 'This receipt changed while it was being converted. Refresh and retry.'; end if;

  insert into public.ppl_entry_organiser_risks(
    entry_id, source_payment_id, amount, responsible_organiser, notes, recorded_by
  ) values (
    v_entry.id, v_payment.id, v_payment.amount, p_responsible_organiser, v_notes, auth.uid()
  ) returning id into v_risk_id;

  if v_entry.linked_team_id is not null then
    update public.ppl_teams
    set payment_verified_at = null,
        payment_verified_by = null
    where id = v_entry.linked_team_id;
  end if;

  insert into public.ppl_audit(admin_user, action, team_id, details)
  values(auth.uid(),'entry_payment_converted_to_organiser_risk',v_entry.linked_team_id,jsonb_build_object(
    'risk_id',v_risk_id,
    'entry_id',v_entry.id,
    'payment_id',v_payment.id,
    'team_name',v_entry.team_name,
    'sport',v_entry.sport,
    'amount',v_payment.amount,
    'previous_payment_mode',v_payment.payment_mode,
    'previous_collector',v_payment.collector,
    'responsible_organiser',p_responsible_organiser,
    'notes',v_notes,
    'balance_after_conversion',v_balance_after_reversal
  ));

  return jsonb_build_object(
    'risk_id',v_risk_id,
    'payment_id',v_payment.id,
    'entry_id',v_entry.id,
    'amount',v_payment.amount,
    'responsible_organiser',p_responsible_organiser,
    'balance_due',v_balance_after_reversal,
    'status','outstanding'
  );
end;
$function$;

-- Preserve the existing base export, then extend its JSON with risk allocations.
alter function public.ppl_admin_entry_register_export() rename to ppl_admin_entry_register_export_base;

create or replace function public.ppl_admin_entry_register_export()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_base jsonb;
  v_entries jsonb;
  v_risks jsonb;
  v_summary jsonb;
  v_risk_total numeric(10,2);
  v_roshan_total numeric(10,2);
  v_sanjay_total numeric(10,2);
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;

  v_base := public.ppl_admin_entry_register_export_base();

  select coalesce(jsonb_agg(
    e.value || jsonb_build_object(
      'organiser_risk_total',coalesce(r.open_total,0),
      'organiser_risks',coalesce(r.open_risks,'[]'::jsonb)
    ) order by (e.value->>'created_at') desc
  ),'[]'::jsonb)
  into v_entries
  from jsonb_array_elements(coalesce(v_base->'entries','[]'::jsonb)) e(value)
  left join lateral (
    select
      coalesce(sum(x.amount - x.settled_amount),0) as open_total,
      coalesce(jsonb_agg(jsonb_build_object(
        'id',x.id,
        'amount',x.amount,
        'settled_amount',x.settled_amount,
        'outstanding_amount',x.amount - x.settled_amount,
        'responsible_organiser',x.responsible_organiser,
        'status',x.status,
        'source_payment_id',x.source_payment_id,
        'notes',x.notes,
        'created_at',x.created_at
      ) order by x.created_at),'[]'::jsonb) as open_risks
    from public.ppl_entry_organiser_risks x
    where x.entry_id = (e.value->>'id')::uuid and x.status = 'outstanding'
  ) r on true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',x.id,
    'entry_id',x.entry_id,
    'team_name',r.team_name,
    'sport',r.sport,
    'amount',x.amount,
    'settled_amount',x.settled_amount,
    'outstanding_amount',x.amount - x.settled_amount,
    'responsible_organiser',x.responsible_organiser,
    'status',x.status,
    'source_payment_id',x.source_payment_id,
    'notes',x.notes,
    'created_at',x.created_at,
    'settled_at',x.settled_at
  ) order by x.created_at desc),'[]'::jsonb)
  into v_risks
  from public.ppl_entry_organiser_risks x
  join public.ppl_entry_reservations r on r.id=x.entry_id;

  select
    coalesce(sum(amount - settled_amount),0),
    coalesce(sum(amount - settled_amount) filter (where responsible_organiser='Roshan Vyas'),0),
    coalesce(sum(amount - settled_amount) filter (where responsible_organiser='Sanjay Pushkarna'),0)
  into v_risk_total,v_roshan_total,v_sanjay_total
  from public.ppl_entry_organiser_risks
  where status='outstanding';

  v_summary := coalesce(v_base->'summary','{}'::jsonb) || jsonb_build_object(
    'organiser_risk_total',v_risk_total,
    'organiser_risk_roshan_total',v_roshan_total,
    'organiser_risk_sanjay_total',v_sanjay_total
  );

  return v_base || jsonb_build_object(
    'entries',v_entries,
    'risks',v_risks,
    'summary',v_summary
  );
end;
$function$;

grant execute on function public.ppl_admin_entry_add_organiser_risk(uuid,numeric,text,text) to authenticated;
grant execute on function public.ppl_admin_entry_convert_payment_to_organiser_risk(uuid,text,text) to authenticated;
grant execute on function public.ppl_admin_entry_register_export() to authenticated;
