-- PPL 2026: publish player father names alongside player names and villages.
-- Mobile numbers and other private contact fields remain excluded from the public view.
create or replace view public.ppl_public_players
with (security_barrier = true)
as
select
  p.team_id,
  p.name,
  p.village,
  p.father_name
from public.ppl_players p
join public.ppl_teams t on t.id = p.team_id
where t.status = 'Confirmed'::text;
