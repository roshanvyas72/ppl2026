-- Persist organiser decisions for potential duplicates found by the full player scan.
-- These decisions are independent of registration-time duplicate flags.

create table public.ppl_duplicate_scan_reviews (
  pair_key text primary key,
  sport text not null
    check (sport = any (array['Cricket','Volleyball','Shooting Ball','Volleyball-Girls'])),
  left_record_key text not null,
  right_record_key text not null,
  resolution text not null default 'Not Duplicate'
    check (resolution = any (array['Not Duplicate','Pending'])),
  reviewed_by uuid not null default auth.uid()
    references auth.users(id),
  reviewed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint ppl_duplicate_scan_reviews_record_keys_valid
    check (
      left_record_key ~ '^(player|captain):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and right_record_key ~ '^(player|captain):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and left_record_key < right_record_key
      and pair_key = left_record_key || '|' || right_record_key
    )
);

comment on table public.ppl_duplicate_scan_reviews is
  'Organiser-only persistent decisions for potential duplicate player pairs from the full duplicate scan.';

alter table public.ppl_duplicate_scan_reviews enable row level security;

-- The new table is reachable only to signed-in organisers through the Data API.
revoke all on table public.ppl_duplicate_scan_reviews from anon, public;
grant select, insert, update on table public.ppl_duplicate_scan_reviews to authenticated;

create policy ppl_duplicate_scan_reviews_admin_select
  on public.ppl_duplicate_scan_reviews
  for select
  to authenticated
  using ((select public.ppl_is_admin()));

create policy ppl_duplicate_scan_reviews_admin_insert
  on public.ppl_duplicate_scan_reviews
  for insert
  to authenticated
  with check ((select public.ppl_is_admin()));

create policy ppl_duplicate_scan_reviews_admin_update
  on public.ppl_duplicate_scan_reviews
  for update
  to authenticated
  using ((select public.ppl_is_admin()))
  with check ((select public.ppl_is_admin()));

notify pgrst, 'reload schema';
