-- PPL 2026: private cache of public roster text converted between Devanagari and Roman script.
-- Only the server-side transliteration Edge Function may read or write this table.

create table if not exists public.ppl_public_transliteration_cache (
  source_hash text primary key check (source_hash ~ '^[0-9a-f]{64}$'),
  source_text text not null check (length(source_text) between 1 and 250),
  target_language text not null check (target_language in ('hi','en')),
  translated_text text not null check (length(translated_text) between 1 and 500),
  created_at timestamptz not null default now()
);

alter table public.ppl_public_transliteration_cache enable row level security;
revoke all on table public.ppl_public_transliteration_cache from public, anon, authenticated;
grant all on table public.ppl_public_transliteration_cache to service_role;

comment on table public.ppl_public_transliteration_cache is
  'Private cache for transliterated public PPL team/player names; only the server-side Edge Function uses it.';
