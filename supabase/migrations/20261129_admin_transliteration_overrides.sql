-- PPL 2026: organiser-managed transliteration overrides.
-- Overrides are private and take precedence over automatic Sarvam cache entries.

create table if not exists public.ppl_public_transliteration_overrides (
  source_hash text primary key check (source_hash ~ '^[0-9a-f]{64}$'),
  source_text text not null check (length(source_text) between 1 and 250),
  target_language text not null check (target_language in ('hi','en')),
  translated_text text not null check (length(translated_text) between 1 and 500),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.ppl_public_transliteration_overrides enable row level security;
revoke all on table public.ppl_public_transliteration_overrides from public, anon, authenticated;
grant all on table public.ppl_public_transliteration_overrides to service_role;

comment on table public.ppl_public_transliteration_overrides is
  'Private organiser-approved transliteration overrides. Overrides are prioritised over the automatic transliteration cache.';

create or replace function public.ppl_admin_list_transliterations()
returns table (
  source_text text,
  hindi_text text,
  english_text text,
  hindi_is_override boolean,
  english_is_override boolean
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $function$
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  return query
  with source_values as (
    select team_name as value from public.ppl_public_teams
    union all select captain_name from public.ppl_public_teams
    union all select captain_father_name from public.ppl_public_teams
    union all select village from public.ppl_public_teams
    union all select name from public.ppl_public_players
    union all select father_name from public.ppl_public_players
    union all select village from public.ppl_public_players
  ),
  source_names as (
    select distinct btrim(regexp_replace(value, E'[\\r\\n]+', ' ', 'g')) as source_text
    from source_values
    where value is not null and btrim(value) <> ''
  )
  select
    s.source_text,
    coalesce(
      oh.translated_text,
      ch.translated_text,
      case when s.source_text ~ '[ऀ-ॿ]' and s.source_text !~ '[A-Za-z]' then s.source_text end
    ) as hindi_text,
    coalesce(
      oe.translated_text,
      ce.translated_text,
      case when s.source_text ~ '[A-Za-z]' and s.source_text !~ '[ऀ-ॿ]' then s.source_text end
    ) as english_text,
    (oh.source_hash is not null) as hindi_is_override,
    (oe.source_hash is not null) as english_is_override
  from source_names s
  left join public.ppl_public_transliteration_overrides oh
    on oh.source_hash = encode(extensions.digest(
      convert_to('hi','UTF8') || decode('00','hex') || convert_to(s.source_text,'UTF8'),
      'sha256'
    ), 'hex')
  left join public.ppl_public_transliteration_cache ch
    on ch.source_hash = encode(extensions.digest(
      convert_to('hi','UTF8') || decode('00','hex') || convert_to(s.source_text,'UTF8'),
      'sha256'
    ), 'hex')
  left join public.ppl_public_transliteration_overrides oe
    on oe.source_hash = encode(extensions.digest(
      convert_to('en','UTF8') || decode('00','hex') || convert_to(s.source_text,'UTF8'),
      'sha256'
    ), 'hex')
  left join public.ppl_public_transliteration_cache ce
    on ce.source_hash = encode(extensions.digest(
      convert_to('en','UTF8') || decode('00','hex') || convert_to(s.source_text,'UTF8'),
      'sha256'
    ), 'hex')
  order by s.source_text;
end;
$function$;

create or replace function public.ppl_admin_save_transliteration(
  p_source_text text,
  p_target_language text,
  p_translated_text text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $function$
declare
  v_source text;
  v_translation text;
  v_hash text;
begin
  if not public.ppl_is_admin() then
    raise exception 'Administrator access required.';
  end if;

  v_source := btrim(regexp_replace(coalesce(p_source_text,''), E'[\\r\\n]+', ' ', 'g'));
  v_translation := btrim(coalesce(p_translated_text,''));

  if v_source = '' or length(v_source) > 250 then
    raise exception 'Original name must contain between 1 and 250 characters.';
  end if;
  if p_target_language not in ('hi','en') then
    raise exception 'Target language must be hi or en.';
  end if;
  if v_translation = '' or length(v_translation) > 500 then
    raise exception 'Corrected transliteration must contain between 1 and 500 characters.';
  end if;

  v_hash := encode(extensions.digest(
    convert_to(p_target_language,'UTF8') || decode('00','hex') || convert_to(v_source,'UTF8'),
    'sha256'
  ), 'hex');

  insert into public.ppl_public_transliteration_overrides (
    source_hash, source_text, target_language, translated_text, updated_at, updated_by
  ) values (
    v_hash, v_source, p_target_language, v_translation, now(), auth.uid()
  )
  on conflict (source_hash) do update set
    source_text = excluded.source_text,
    translated_text = excluded.translated_text,
    updated_at = now(),
    updated_by = auth.uid();

  insert into public.ppl_public_transliteration_cache (
    source_hash, source_text, target_language, translated_text, created_at
  ) values (
    v_hash, v_source, p_target_language, v_translation, now()
  )
  on conflict (source_hash) do update set
    source_text = excluded.source_text,
    translated_text = excluded.translated_text,
    created_at = now();

  return jsonb_build_object(
    'source_text', v_source,
    'target_language', p_target_language,
    'translated_text', v_translation,
    'saved', true
  );
end;
$function$;

revoke all on function public.ppl_admin_list_transliterations() from public, anon;
grant execute on function public.ppl_admin_list_transliterations() to authenticated;

revoke all on function public.ppl_admin_save_transliteration(text,text,text) from public, anon;
grant execute on function public.ppl_admin_save_transliteration(text,text,text) to authenticated;
