-- Allow the four independent tournament groups used by Cricket and Volleyball.
-- Knockout and Final remain separate playoff stages.
alter table public.ppl_fixtures
  drop constraint if exists ppl_fixtures_group_name_check;

alter table public.ppl_fixtures
  add constraint ppl_fixtures_group_name_check
  check (
    group_name is null
    or group_name = any (array['A','B','C','D','Knockout','Final']::text[])
  );
