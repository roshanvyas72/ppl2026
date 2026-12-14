create index if not exists ppl_team_change_requests_submitted_by_idx
  on public.ppl_team_change_requests(submitted_by);
create index if not exists ppl_team_change_requests_reviewed_by_idx
  on public.ppl_team_change_requests(reviewed_by);
