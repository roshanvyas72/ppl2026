-- Captain identity edits invalidate a previously recorded captain verification.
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
    if new.status = 'Confirmed' then
      new.status := 'Pending';
    end if;
  end if;

  if new.status is distinct from old.status
     and new.status = 'Confirmed'
     and (new.captain_verified_at is null or new.payment_verified_at is null) then
    raise exception 'Verify the captain WhatsApp number and the entry-fee payment before confirming this team.';
  end if;

  return new;
end;
$function$;
