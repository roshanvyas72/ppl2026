-- Treat all teams from Mehro Ka Guda as fee-exempt during confirmation.
-- Captain verification remains mandatory. Non-exempt teams still require
-- explicit payment verification before the organiser can confirm them.

create or replace function public.ppl_enforce_team_confirmation_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if new.captain_phone is distinct from old.captain_phone
     or new.captain_name is distinct from old.captain_name
     or new.captain_father_name is distinct from old.captain_father_name then
    new.captain_verified_at := null;
    new.captain_verified_by := null;
    new.captain_verification_method := null;
  end if;

  if new.status is distinct from old.status
     and new.status = 'Confirmed'
     and (
       new.captain_verified_at is null
       or (
         new.sport <> 'Volleyball-Girls'
         and not public.ppl_is_aayojak_village(new.village)
         and new.payment_verified_at is null
       )
     ) then
    raise exception 'Verify the captain WhatsApp number and the entry-fee payment before confirming this team.';
  end if;

  return new;
end;
$function$;

revoke all on function public.ppl_enforce_team_confirmation_verification()
  from public, anon, authenticated;

notify pgrst, 'reload schema';
