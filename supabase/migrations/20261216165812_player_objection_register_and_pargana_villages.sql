-- PPL 2026 organiser-only Pargana map and player objection register.
CREATE TABLE IF NOT EXISTS public.ppl_pargana_village_map (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pargana_code text NOT NULL,
  pargana_name_en text NOT NULL,
  pargana_name_hi text NOT NULL,
  subdivision_en text,
  subdivision_hi text,
  village_name_hi text NOT NULL,
  village_aliases text[] NOT NULL DEFAULT '{}',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ppl_pargana_village_map_code_idx ON public.ppl_pargana_village_map(pargana_code,sort_order);
ALTER TABLE public.ppl_pargana_village_map ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppl_pargana_village_map FROM PUBLIC,anon;
GRANT SELECT ON public.ppl_pargana_village_map TO authenticated;
DROP POLICY IF EXISTS ppl_pargana_village_map_admin_select ON public.ppl_pargana_village_map;
CREATE POLICY ppl_pargana_village_map_admin_select ON public.ppl_pargana_village_map
  FOR SELECT TO authenticated USING (public.ppl_is_admin());

INSERT INTO public.ppl_pargana_village_map
(pargana_code,pargana_name_en,pargana_name_hi,subdivision_en,subdivision_hi,village_name_hi,village_aliases,sort_order)
VALUES
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'बिलोदा', ARRAY['Biloda','बिलोदा'], 1),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'मगलवाड़', ARRAY['Magalwad','Maglwadh','Manglawad','Manglwadh','मंगलवाड़'], 2),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'मंगलवाड़ चौराहा', ARRAY['Manglawad Chauraha','Magalwad Chauraha'], 3),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'अरनोद', ARRAY['Arnod','Arned','ARNED','Arned’s','Arned''s','अरनेड़','अरनेड'], 4),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'बड़वाई', ARRAY['Badwai','Bafwai','बड़वाई'], 5),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'सालोदा', ARRAY['Saloda'], 6),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'कानोड़', ARRAY['Kanod','Kanore','कानोड़'], 7),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'मादड़ा', ARRAY['Madada','Madda','मादडा','मदडा'], 8),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'किशन करेरी', ARRAY['Kishan Kareri','Kishan Kareeri','Kishan kareri'], 9),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'भानाखेड़ी', ARRAY['Bhanakhedi'], 10),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'गरावला', ARRAY['Garawala','GARAWALA'], 11),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'पिराणा', ARRAY['Pirana','पिराना'], 12),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'देवली', ARRAY['Devli','Deoli'], 13),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'नौगामा', ARRAY['Naugama','Nougama'], 14),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'जनताई', ARRAY['Jantai','Jantayi'], 15),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'पुनावली', ARRAY['Punavali','Punawali','पुनावाली','पूनवली','पूनवावली'], 16),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'निकुंभ', ARRAY['Nikumbh','Nikumb','निकुम्भ'], 17),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'अरनीखेड़ा', ARRAY['Arnikheda','Arni Kheda'], 18),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'खरखेदला', ARRAY['Kharkhedla','Khar Khedla'], 19),
  ('CHA', 'Chaudai (Biloda)', 'चवदाई (बिलोदा)', NULL, NULL, 'डूंगला', ARRAY['Dungla'], 20),
  ('NAV', 'Navaniya', 'नवानिया', NULL, NULL, 'नवानिया', ARRAY['Navaniya','Navania','NAVANIA','Nvaniya'], 21),
  ('NAV', 'Navaniya', 'नवानिया', NULL, NULL, 'खेरोदा', ARRAY['Kheroda'], 22),
  ('NAV', 'Navaniya', 'नवानिया', NULL, NULL, 'खड़ोदा', ARRAY['Khadoda','KHADODA','खडोदा'], 23),
  ('NAV', 'Navaniya', 'नवानिया', NULL, NULL, 'खेड़ली', ARRAY['Khedli','खेडली'], 24),
  ('NAV', 'Navaniya', 'नवानिया', NULL, NULL, 'ईंटाली', ARRAY['Intali','INTALI','इन्टाली'], 25),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'मदुण', ARRAY['Madun'], 26),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'कानपुर', ARRAY['Kanpur'], 27),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'लकड़वास', ARRAY['Lakadwas','LAKADWAS','लकडवास'], 28),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'कलड़वास', ARRAY['Kaladwas','कलडवास'], 29),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'बेडवास', ARRAY['Bedwas','bedwas'], 30),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'सवीना', ARRAY['Savina'], 31),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'पायड़ा', ARRAY['Payda','Payada'], 32),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'मंदार', ARRAY['Mandar'], 33),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'सुखेर', ARRAY['Sukher','SUKHER'], 34),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'मेहरो का गुड़ा', ARRAY['Mehro ka guda','Mehro ka Guda','Mehro ka huda','Mehro ka gudq'], 35),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'डिकली', ARRAY['Dikli'], 36),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'डबोक', ARRAY['Dabok'], 37),
  ('GIR', 'Girwa', 'गिर्वा', NULL, NULL, 'ओरडी', ARRAY['Ordi'], 38),
  ('BOH', 'Boheda', 'बोहेड़ा', NULL, NULL, 'बोहेड़ा', ARRAY['Boheda','बोहेडा'], 39),
  ('BOH', 'Boheda', 'बोहेड़ा', NULL, NULL, 'बड़वाल', ARRAY['Badwal','BADWAL','बडवाल'], 40),
  ('BOH', 'Boheda', 'बोहेड़ा', NULL, NULL, 'अमीरामा', ARRAY['Amirama'], 41),
  ('BOH', 'Boheda', 'बोहेड़ा', NULL, NULL, 'जियाखेड़ी', ARRAY['Jiyakhedi'], 42),
  ('BOH', 'Boheda', 'बोहेड़ा', NULL, NULL, 'विनायका', ARRAY['Vinayaka','Binayaka','विनायक'], 43),
  ('BOH', 'Boheda', 'बोहेड़ा', NULL, NULL, 'भीयाणा', ARRAY['Bhiyana'], 44),
  ('REW', 'Rewara', 'रेवाड़ा', NULL, NULL, 'भदो का रेवाड़ा', ARRAY['Bhado ka Rewara','Bhado ka Rewada','Rewara','रेवाड़ा','रेवारा'], 45),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'मोठा', ARRAY['Mohta','Motha'], 46),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'बामणिया', ARRAY['Bamniya','Bamaniya'], 47),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'अरलीयापंथ', ARRAY['Arniyapanth','Araliya Panth'], 48),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'निंबाहेड़ा', ARRAY['Nimbahera','निम्बाहेड़ा'], 49),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'भट्ट कोटड़ी', ARRAY['Bhatt Kotri','Bhatt kotri','भट्ट कोटडी','भट्टकोटडी','भट्टकोटड़ी'], 50),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'भूतिया', ARRAY['Bhutiya'], 51),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'सुआखेड़ा', ARRAY['Suakheda','Sua Kheda'], 52),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'पालसोड़ा', ARRAY['Palasoda'], 53),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'निमच', ARRAY['Nimach','Neemuch'], 54),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'जमलावदा', ARRAY['Jamalawada','Jamla wada'], 55),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'मालावदा', ARRAY['Malawada'], 56),
  ('MOH', 'Mohta', 'मोठा', NULL, NULL, 'छोटी सादड़ी', ARRAY['Chhoti Sadri','Chhoti sadri','छोटी सदड़ी'], 57),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'पालसोड़ा', ARRAY['Palasoda'], 58),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'पछेड़', ARRAY['Pached','Pachhed'], 59),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'सेजावता', ARRAY['Sejawata','Sejhawata'], 60),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'नौगामा पलतनु', ARRAY['Naugama Paltanu','Nougama Paltanu'], 61),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'उसरगार', ARRAY['Usargar'], 62),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'रतलाम', ARRAY['Ratlam'], 63),
  ('MAL', 'Malwa', 'मालवा', 'Dhamnod', 'धामनोद', 'बड़ोदा', ARRAY['Baroda','Badoda','बडोदा'], 64),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'खेताखेड़ा', ARRAY['Khetakheda','Kheta Kheda'], 65),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'आक्या', ARRAY['Aakya','Akya'], 66),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'चुपना', ARRAY['Chupna'], 67),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'नागदी', ARRAY['Nagdi'], 68),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'मावता', ARRAY['Mavta','Mawta'], 69),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'खोराणा', ARRAY['Khorana'], 70),
  ('MAL', 'Malwa', 'मालवा', 'Behpur', 'बेहपुर', 'सेमलखेड़ी', ARRAY['Semalkhedi','Semal Khedi'], 71),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'भुवास्या', ARRAY['Bhuvasya'], 72),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'दमाखेड़ी', ARRAY['Damakhedi'], 73),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'साकरिया', ARRAY['Sakariya','Sakaria'], 74),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'प्रतापगढ़', ARRAY['Pratapgarh'], 75),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'झांसड़ी', ARRAY['Jhansadi','Jhansri'], 76),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'धमोतर', ARRAY['Dhamotar'], 77),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'डाबड़ा', ARRAY['Dabda'], 78),
  ('MAL', 'Malwa', 'मालवा', 'Amlavad', 'अमलावद', 'बसाड़', ARRAY['Basad'], 79)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ppl_player_objections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES public.ppl_teams(id) ON DELETE SET NULL,
  player_id uuid REFERENCES public.ppl_players(id) ON DELETE SET NULL,
  record_type text NOT NULL CHECK (record_type IN ('player','captain')),
  sport text NOT NULL CHECK (sport IN ('Cricket','Volleyball','Shooting Ball','Volleyball-Girls')),
  team_name text NOT NULL,
  team_village text NOT NULL,
  player_name text NOT NULL,
  father_name text,
  player_village text NOT NULL,
  player_mobile text,
  objection_type text NOT NULL CHECK (objection_type IN ('pargana_mismatch','wrong_team_village','other_rule','rule_change_fairness','other')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','automatic')),
  objection_reason text NOT NULL CHECK (length(btrim(objection_reason)) >= 5 AND length(objection_reason) <= 1500),
  status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Under Review','Cleared','Violation Confirmed','Exception Granted')),
  committee_decision text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((record_type='player' AND player_id IS NOT NULL) OR (record_type='captain' AND player_id IS NULL))
);
CREATE INDEX IF NOT EXISTS ppl_player_objections_team_idx ON public.ppl_player_objections(team_id);
CREATE INDEX IF NOT EXISTS ppl_player_objections_sport_status_idx ON public.ppl_player_objections(sport,status);
CREATE INDEX IF NOT EXISTS ppl_player_objections_created_idx ON public.ppl_player_objections(created_at DESC);
ALTER TABLE public.ppl_player_objections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ppl_player_objections FROM PUBLIC,anon;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.ppl_player_objections TO authenticated;
DROP POLICY IF EXISTS ppl_player_objections_admin_select ON public.ppl_player_objections;
DROP POLICY IF EXISTS ppl_player_objections_admin_insert ON public.ppl_player_objections;
DROP POLICY IF EXISTS ppl_player_objections_admin_update ON public.ppl_player_objections;
DROP POLICY IF EXISTS ppl_player_objections_admin_delete ON public.ppl_player_objections;
CREATE POLICY ppl_player_objections_admin_select ON public.ppl_player_objections
  FOR SELECT TO authenticated USING (public.ppl_is_admin());
CREATE POLICY ppl_player_objections_admin_insert ON public.ppl_player_objections
  FOR INSERT TO authenticated WITH CHECK (public.ppl_is_admin() AND created_by=auth.uid());
CREATE POLICY ppl_player_objections_admin_update ON public.ppl_player_objections
  FOR UPDATE TO authenticated USING (public.ppl_is_admin()) WITH CHECK (public.ppl_is_admin());
CREATE POLICY ppl_player_objections_admin_delete ON public.ppl_player_objections
  FOR DELETE TO authenticated USING (public.ppl_is_admin());
