-- Add an auditable per-entry fee waiver override while retaining the
-- village-based Aayojak exemption and sport-specific standard fees.

alter table public.ppl_entry_reservations
  add column fee_waived_override boolean not null default false,
  add column fee_waiver_reason text;

alter table public.ppl_entry_reservations
  add constraint ppl_entry_reservations_fee_waiver_reason_check
  check (
    (not fee_waived_override and fee_waiver_reason is null)
    or
    (fee_waived_override and length(btrim(coalesce(fee_waiver_reason,''))) between 3 and 250)
  );

-- entry_fee is a stored generated column. Recreate it so an explicitly
-- approved one-off waiver takes precedence without changing the village.
alter table public.ppl_entry_reservations
  drop column entry_fee;

alter table public.ppl_entry_reservations
  add column entry_fee integer
  generated always as (
    case
      when fee_waived_override or public.ppl_is_aayojak_village(village) then 0
      when sport = 'Cricket' then 1100
      when sport = 'Volleyball' then 500
      when sport = 'Shooting Ball' then 500
      when sport = 'Volleyball-Girls' then 0
      else null
    end
  ) stored;

notify pgrst, 'reload schema';
