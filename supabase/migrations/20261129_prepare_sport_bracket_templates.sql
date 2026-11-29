-- Pre-create an empty Group A semi-final, Group B semi-final and Final for each sport.
-- The organiser spreadsheet replaces/expands these templates from the sport-wise
-- Tournament Setup tabs once teams are assigned to Group A or Group B.

INSERT INTO public.ppl_fixtures (
  sport, round_name, group_name, round_order, match_number, match_key,
  team_a, team_b, next_match_key, next_slot, is_bye, published
)
VALUES
  ('Cricket','Group Semi-final','A',90,1,'BR-CRI-A-R90-M01',NULL,NULL,'BR-CRI-FINAL-R100-M01','A',false,true),
  ('Cricket','Group Semi-final','B',90,1,'BR-CRI-B-R90-M01',NULL,NULL,'BR-CRI-FINAL-R100-M01','B',false,true),
  ('Cricket','Final','Final',100,1,'BR-CRI-FINAL-R100-M01',NULL,NULL,NULL,NULL,false,true),
  ('Volleyball','Group Semi-final','A',90,1,'BR-VOL-A-R90-M01',NULL,NULL,'BR-VOL-FINAL-R100-M01','A',false,true),
  ('Volleyball','Group Semi-final','B',90,1,'BR-VOL-B-R90-M01',NULL,NULL,'BR-VOL-FINAL-R100-M01','B',false,true),
  ('Volleyball','Final','Final',100,1,'BR-VOL-FINAL-R100-M01',NULL,NULL,NULL,NULL,false,true),
  ('Shooting Ball','Group Semi-final','A',90,1,'BR-SHO-A-R90-M01',NULL,NULL,'BR-SHO-FINAL-R100-M01','A',false,true),
  ('Shooting Ball','Group Semi-final','B',90,1,'BR-SHO-B-R90-M01',NULL,NULL,'BR-SHO-FINAL-R100-M01','B',false,true),
  ('Shooting Ball','Final','Final',100,1,'BR-SHO-FINAL-R100-M01',NULL,NULL,NULL,NULL,false,true)
ON CONFLICT (sport,match_key) WHERE match_key IS NOT NULL DO NOTHING;
