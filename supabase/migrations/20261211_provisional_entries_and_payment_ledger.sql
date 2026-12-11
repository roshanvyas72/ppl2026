-- PPL 2026: private provisional entries and auditable entry-fee payment ledger.
-- Provisional entries are deliberately separate from ppl_teams so incomplete rosters
-- never enter the public directory and never run the minimum-roster constraint triggers.

create table if not exists public.ppl_entry_reservations (
  id uuid primary key default gen_random_uuid(),
  sport text not null check (sport in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls')),
  team_name text not null check (length(btrim(team_name)) between 2 and 80),
  village text,
  contact_name text,
  contact_phone text,
  notes text,
  entry_fee integer generated always as (
    case sport
      when 'Cricket' then 1100
      when 'Volleyball' then 500
      when 'Shooting Ball' then 500
      when 'Volleyball-Girls' then 0
    end
  ) stored,
  roster_due_date date not null default date '2026-12-15',
  roster_received_at timestamptz,
  linked_team_id uuid references public.ppl_teams(id) on delete set null,
  entry_status text not null default 'active'
    check (entry_status in ('active','withdrawn')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint ppl_entry_reservations_village_length
    check (village is null or length(btrim(village)) <= 80),
  constraint ppl_entry_reservations_contact_name_length
    check (contact_name is null or length(btrim(contact_name)) <= 100),
  constraint ppl_entry_reservations_contact_phone_length
    check (contact_phone is null or length(btrim(contact_phone)) <= 30),
  constraint ppl_entry_reservations_notes_length
    check (notes is null or length(notes) <= 1000)
);

create unique index if not exists ppl_entry_reservations_linked_team_uidx
  on public.ppl_entry_reservations(linked_team_id)
  where linked_team_id is not null;
create index if not exists ppl_entry_reservations_status_created_idx
  on public.ppl_entry_reservations(entry_status, created_at desc);
create index if not exists ppl_entry_reservations_sport_idx
  on public.ppl_entry_reservations(sport);

create table if not exists public.ppl_entry_payments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.ppl_entry_reservations(id) on delete restrict,
  amount numeric(10,2) not null check (amount > 0 and amount = round(amount,2)),
  collector text not null check (collector in ('Roshan Vyas','Sanjay Pushkarna')),
  payment_mode text not null check (payment_mode in ('UPI','Cash','Bank Transfer','Other')),
  transaction_reference text,
  received_at timestamptz not null default now(),
  recorded_by uuid not null references auth.users(id),
  notes text,
  payment_status text not null default 'received'
    check (payment_status in ('received','reversed')),
  reversed_at timestamptz,
  reversed_by uuid references auth.users(id),
  reversal_reason text,
  created_at timestamptz not null default now(),
  constraint ppl_entry_payments_reference_length
    check (transaction_reference is null or length(btrim(transaction_reference)) <= 120),
  constraint ppl_entry_payments_notes_length
    check (notes is null or length(notes) <= 1000),
  constraint ppl_entry_payments_reversal_consistency
    check (
      (payment_status = 'received' and reversed_at is null and reversed_by is null and reversal_reason is null)
      or
      (payment_status = 'reversed' and reversed_at is not null and reversed_by is not null
       and length(btrim(coalesce(reversal_reason,''))) >= 3)
    )
);

create index if not exists ppl_entry_payments_entry_received_idx
  on public.ppl_entry_payments(entry_id, received_at desc);
create index if not exists ppl_entry_payments_collector_received_idx
  on public.ppl_entry_payments(collector, received_at desc);
create unique index if not exists ppl_entry_payments_reference_uidx
  on public.ppl_entry_payments(lower(btrim(transaction_reference)))
  where transaction_reference is not null and btrim(transaction_reference) <> '';

alter table public.ppl_entry_reservations enable row level security;
alter table public.ppl_entry_payments enable row level security;

drop policy if exists ppl_entry_reservations_admin_select on public.ppl_entry_reservations;
create policy ppl_entry_reservations_admin_select
  on public.ppl_entry_reservations
  for select to authenticated
  using ((select public.ppl_is_admin()));

drop policy if exists ppl_entry_payments_admin_select on public.ppl_entry_payments;
create policy ppl_entry_payments_admin_select
  on public.ppl_entry_payments
  for select to authenticated
  using ((select public.ppl_is_admin()));

revoke all on table public.ppl_entry_reservations from public, anon, authenticated;
revoke all on table public.ppl_entry_payments from public, anon, authenticated;
grant select on table public.ppl_entry_reservations to authenticated;
grant select on table public.ppl_entry_payments to authenticated;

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

create or replace function public.ppl_admin_entry_create(
  p_sport text,
  p_team_name text,
  p_village text default null,
  p_contact_name text default null,
  p_contact_phone text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_village text := nullif(btrim(coalesce(p_village,'')),'');
  v_contact_name text := nullif(btrim(coalesce(p_contact_name,'')),'');
  v_contact_phone text := nullif(btrim(coalesce(p_contact_phone,'')),'');
  v_notes text := nullif(btrim(coalesce(p_notes,'')),'');
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if p_sport not in ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls') then
    raise exception 'Select a valid sport.';
  end if;
  if length(btrim(coalesce(p_team_name,''))) not between 2 and 80 then
    raise exception 'Team name must be between 2 and 80 characters.';
  end if;
  if v_village is not null and length(v_village)>80 then raise exception 'Village must be 80 characters or fewer.'; end if;
  if v_contact_name is not null and length(v_contact_name)>100 then raise exception 'Contact name must be 100 characters or fewer.'; end if;
  if v_contact_phone is not null and length(v_contact_phone)>30 then raise exception 'Contact number must be 30 characters or fewer.'; end if;
  if v_notes is not null and length(v_notes)>1000 then raise exception 'Notes must be 1000 characters or fewer.'; end if;

  if exists (
    select 1 from public.ppl_entry_reservations r
    where r.entry_status='active'
      and r.sport=p_sport
      and lower(btrim(r.team_name))=lower(btrim(p_team_name))
      and lower(coalesce(btrim(r.village),''))=lower(coalesce(v_village,''))
  ) then
    raise exception 'An active provisional entry with this team name, sport and village already exists.';
  end if;

  insert into public.ppl_entry_reservations(
    sport,team_name,village,contact_name,contact_phone,notes,created_by
  ) values (
    p_sport,btrim(p_team_name),v_village,v_contact_name,v_contact_phone,v_notes,auth.uid()
  )
  returning id into v_id;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'provisional_entry_created',null,jsonb_build_object(
    'entry_id',v_id,'sport',p_sport,'team_name',btrim(p_team_name),
    'village',v_village,'entry_fee',case p_sport
      when 'Cricket' then 1100 when 'Volleyball' then 500
      when 'Shooting Ball' then 500 else 0 end
  ));

  return v_id;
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
  if not found then raise exception 'Provisional entry not found.'; end if;
  if v_entry.entry_status<>'active' then raise exception 'This provisional entry is not active.'; end if;
  if v_entry.entry_fee<=0 then raise exception 'This sport does not have an entry fee.';
  end if;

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

  if v_entry.linked_team_id is not null then
    if v_new_total>=v_entry.entry_fee then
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
  if v_team.status<>'Pending' then raise exception 'Only a Pending full team registration can be linked here.'; end if;
  if v_team.payment_verified_at is not null then
    raise exception 'This team already has a legacy payment verification. Reconcile that record before linking it to the new payment ledger.';
  end if;

  select coalesce(sum(amount),0) into v_paid
  from public.ppl_entry_payments
  where entry_id=p_entry_id and payment_status='received';

  update public.ppl_entry_reservations
  set linked_team_id=p_team_id,
      roster_received_at=coalesce(roster_received_at,now())
  where id=p_entry_id;

  if v_entry.entry_fee>0 and v_paid>=v_entry.entry_fee then
    update public.ppl_teams
    set payment_verified_at=now(),payment_verified_by=auth.uid()
    where id=p_team_id;
  else
    update public.ppl_teams
    set payment_verified_at=null,payment_verified_by=null
    where id=p_team_id;
  end if;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'provisional_entry_roster_linked',p_team_id,jsonb_build_object(
    'entry_id',p_entry_id,'provisional_team_name',v_entry.team_name,
    'registered_team_name',v_team.team_name,'sport',v_entry.sport,
    'payment_received_total',v_paid,'entry_fee',v_entry.entry_fee
  ));

  return jsonb_build_object('entry_id',p_entry_id,'team_id',p_team_id,'payment_received_total',v_paid);
end;
$function$;

create or replace function public.ppl_admin_entry_reverse_payment(
  p_payment_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.ppl_entry_payments%rowtype;
  v_entry public.ppl_entry_reservations%rowtype;
  v_remaining numeric(10,2);
begin
  if not public.ppl_is_admin() then raise exception 'Administrator access required.'; end if;
  if length(btrim(coalesce(p_reason,'')))<3 then raise exception 'Enter a reason of at least 3 characters.'; end if;
  if length(btrim(p_reason))>500 then raise exception 'The reversal reason must be 500 characters or fewer.'; end if;

  select * into v_payment from public.ppl_entry_payments where id=p_payment_id for update;
  if not found then raise exception 'Payment record not found.'; end if;
  if v_payment.payment_status='reversed' then raise exception 'This payment has already been reversed.'; end if;

  select * into v_entry from public.ppl_entry_reservations where id=v_payment.entry_id for update;
  select coalesce(sum(amount),0)-v_payment.amount into v_remaining
  from public.ppl_entry_payments
  where entry_id=v_payment.entry_id and payment_status='received';

  if v_entry.linked_team_id is not null and v_entry.entry_fee>0 and v_remaining<v_entry.entry_fee then
    if exists (
      select 1 from public.ppl_teams
      where id=v_entry.linked_team_id and status='Confirmed'
    ) then
      raise exception 'This reversal would make a Confirmed team underpaid. Move the team back to Pending before reversing the receipt.';
    end if;
  end if;

  update public.ppl_entry_payments
  set payment_status='reversed',
      reversed_at=now(),
      reversed_by=auth.uid(),
      reversal_reason=btrim(p_reason)
  where id=p_payment_id;

  if v_entry.linked_team_id is not null then
    if v_entry.entry_fee>0 and v_remaining<v_entry.entry_fee then
      update public.ppl_teams
      set payment_verified_at=null,payment_verified_by=null
      where id=v_entry.linked_team_id and status<>'Confirmed';
    end if;
  end if;

  insert into public.ppl_audit(admin_user,action,team_id,details)
  values(auth.uid(),'provisional_entry_payment_reversed',v_entry.linked_team_id,jsonb_build_object(
    'entry_id',v_entry.id,'payment_id',p_payment_id,'amount',v_payment.amount,
    'collector',v_payment.collector,'reason',btrim(p_reason),'remaining_received',v_remaining
  ));

  return jsonb_build_object(
    'payment_id',p_payment_id,
    'entry_id',v_entry.id,
    'total_received_after_reversal',v_remaining,
    'balance_due',greatest(v_entry.entry_fee-v_remaining,0)
  );
end;
$function$;

-- Once a full registration is linked to the ledger, its payment must be verified
-- through recorded receipts rather than the legacy one-click payment toggle.
create or replace function public.ppl_admin_set_payment_verification(
  p_team_id uuid,
  p_verified boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  if not exists (select 1 from public.ppl_teams where id = p_team_id) then
    raise exception 'Team registration not found.';
  end if;

  if exists (
    select 1 from public.ppl_entry_reservations r
    where r.linked_team_id=p_team_id
  ) then
    raise exception 'This team is connected to the entry-payment ledger. Record or reverse receipts in Entry & Payments instead.';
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

revoke all on function public.ppl_admin_entry_register_export() from public, anon;
revoke all on function public.ppl_admin_entry_create(text,text,text,text,text,text) from public, anon;
revoke all on function public.ppl_admin_entry_record_payment(uuid,numeric,text,text,text,timestamptz,text) from public, anon;
revoke all on function public.ppl_admin_entry_link_team(uuid,uuid) from public, anon;
revoke all on function public.ppl_admin_entry_reverse_payment(uuid,text) from public, anon;
revoke all on function public.ppl_admin_set_payment_verification(uuid,boolean) from public, anon;

grant execute on function public.ppl_admin_entry_register_export() to authenticated;
grant execute on function public.ppl_admin_entry_create(text,text,text,text,text,text) to authenticated;
grant execute on function public.ppl_admin_entry_record_payment(uuid,numeric,text,text,text,timestamptz,text) to authenticated;
grant execute on function public.ppl_admin_entry_link_team(uuid,uuid) to authenticated;
grant execute on function public.ppl_admin_entry_reverse_payment(uuid,text) to authenticated;
grant execute on function public.ppl_admin_set_payment_verification(uuid,boolean) to authenticated;
