create table if not exists public.ppl_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fcm_token text not null unique
    check (length(btrim(fcm_token)) between 50 and 4096),
  device_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index if not exists ppl_push_subscriptions_user_id_idx
  on public.ppl_push_subscriptions (user_id);

alter table public.ppl_push_subscriptions enable row level security;
revoke all on table public.ppl_push_subscriptions from public, anon, authenticated;
grant all on table public.ppl_push_subscriptions to service_role;

create table if not exists public.ppl_push_notification_log (
  team_id uuid primary key references public.ppl_teams(id) on delete cascade,
  status text not null default 'processing'
    check (status in ('processing', 'sent', 'partial', 'failed')),
  success_count integer not null default 0,
  failure_count integer not null default 0,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.ppl_push_notification_log enable row level security;
revoke all on table public.ppl_push_notification_log from public, anon, authenticated;
grant all on table public.ppl_push_notification_log to service_role;
