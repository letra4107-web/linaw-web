-- Add a comprehension quiz to the existing Kwento 1 without changing the
-- story, instructional completions, or any other student's progress.
BEGIN;
DO $$
DECLARE
  v_module uuid;
  v_assessment uuid;
  v_content uuid;
  v_item uuid;
  q record;
BEGIN
  SELECT id INTO STRICT v_module FROM public.reading_modules
    WHERE level = 'Advanced' AND module_number = 1 AND is_active
      AND title = 'Kwento 1: Isang Araw sa Bahay';
  IF EXISTS (SELECT 1 FROM public.reading_module_assessments WHERE module_id = v_module) THEN
    RAISE EXCEPTION 'Kwento 1 already has an assessment; review before applying';
  END IF;
  IF (SELECT count(*) FROM public.reading_module_items WHERE module_id = v_module AND role <> 'assessment') <> 4 THEN
    RAISE EXCEPTION 'Kwento 1 story differs from the expected four passages';
  END IF;
  INSERT INTO public.reading_module_assessments(module_id,title,instructions,scoring_policy,version,is_active)
  VALUES(v_module,'Pagsusulit: Isang Araw sa Bahay','Basahin ang tanong at piliin ang sagot.','full_submission_diagnostic',1,false)
  RETURNING id INTO v_assessment;
  FOR q IN SELECT * FROM (VALUES
    (1, 'Bakit maagang gumising si Ana?', '["Upang tulungan ang kaniyang ina", "Upang pumasok sa paaralan", "Upang bumili sa tindahan", "Upang maglaro sa parke"]'::jsonb),
    (2, 'Ano ang niluluto ng ina ni Ana?', '["Hapunan", "Almusal", "Merienda", "Tanghalian"]'::jsonb),
    (3, 'Sino ang mga kapatid ni Ana?', '["Lito at Mara", "Rosa at Lira", "Ben at Cathy", "Ana at Ben"]'::jsonb),
    (4, 'Saan naglakad-lakad ang pamilya pagkatapos ng almusal?', '["Sa paaralan", "Sa palengke", "Sa ilog", "Sa parke"]'::jsonb),
    (5, 'Bakit naramdaman ni Ana na masuwerte siya?', '["Dahil sa pagmamahalan ng kaniyang pamilya", "Dahil may bagong laruan siya", "Dahil walang pasok", "Dahil nanalo siya sa palaro"]'::jsonb)
  ) AS questions(n, prompt, choices) LOOP
    INSERT INTO public.reading_content(content_text,normalized_text,content_type,level,sequence_no,source_sheet,source_row,pattern_note,backend_category,is_assessment,is_active,definition_needs_review)
    VALUES(q.prompt,lower(q.prompt),'paragraph','Advanced',39000+q.n,'Kwento 1 comprehension assessment',q.n,'Pag-unawa sa binasa','advanced_story',true,true,false)
    RETURNING id INTO v_content;
    INSERT INTO public.reading_module_items(module_id,content_id,item_order,role)
    VALUES(v_module,v_content,1000+q.n,'assessment') RETURNING id INTO v_item;
    INSERT INTO public.reading_module_assessment_items(assessment_id,module_item_id,item_order,weight,is_required,answer_options,correct_answer_index)
    VALUES(v_assessment,v_item,q.n,1,true,q.choices,CASE q.n WHEN 2 THEN 1 WHEN 3 THEN 2 WHEN 4 THEN 3 ELSE 0 END);
  END LOOP;
  UPDATE public.reading_module_assessments SET is_active=true WHERE id=v_assessment;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';
