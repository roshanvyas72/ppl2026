create table if not exists public.ppl_whatsapp_notification_log (
  team_id uuid primary key references public.ppl_teams(id) on delete cascade,
  status text not null default 'processing'
    check (status in ('processing', 'sent', 'failed')),
  provider_message_id text,
  error_message text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

alter table public.ppl_whatsapp_notification_log enable row level security;
revoke all on table public.ppl_whatsapp_notification_log from anon, authenticated;
grant all on table public.ppl_whatsapp_notification_log to service_role;
