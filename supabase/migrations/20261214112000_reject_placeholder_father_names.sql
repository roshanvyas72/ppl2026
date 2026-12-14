-- Prevent father-name placeholders on new or edited team/player records.
-- NOT VALID preserves historical rows until organisers provide the actual names,
-- while enforcing the rule for every new insert or updated row.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ppl_teams'::regclass
      AND conname = 'ppl_teams_captain_father_name_meaningful_check'
  ) THEN
    ALTER TABLE public.ppl_teams
      ADD CONSTRAINT ppl_teams_captain_father_name_meaningful_check
      CHECK (
        captain_father_name IS NOT NULL
        AND length(btrim(captain_father_name)) BETWEEN 2 AND 100
        AND btrim(captain_father_name) ~ '[A-Za-zऀ-ॿ]'
        AND lower(regexp_replace(
          btrim(captain_father_name),
          '[^A-Za-zऀ-ॿ0-9]',
          '',
          'g'
        )) NOT IN (
          'na','unknown','none','nil','notapplicable','notavailable',
          'notknown','notgiven','notprovided','notdisclosed','undisclosed'
        )
      ) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ppl_players'::regclass
      AND conname = 'ppl_players_father_name_meaningful_check'
  ) THEN
    ALTER TABLE public.ppl_players
      ADD CONSTRAINT ppl_players_father_name_meaningful_check
      CHECK (
        father_name IS NOT NULL
        AND length(btrim(father_name)) BETWEEN 2 AND 100
        AND btrim(father_name) ~ '[A-Za-zऀ-ॿ]'
        AND lower(regexp_replace(
          btrim(father_name),
          '[^A-Za-zऀ-ॿ0-9]',
          '',
          'g'
        )) NOT IN (
          'na','unknown','none','nil','notapplicable','notavailable',
          'notknown','notgiven','notprovided','notdisclosed','undisclosed'
        )
      ) NOT VALID;
  END IF;
END $$;
