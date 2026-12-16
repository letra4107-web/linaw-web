-- Provide comprehension flashcards for the four remaining Advanced stories.
-- Existing lesson content, completions, and assessment attempts are retained.
BEGIN;
DO $$
DECLARE
  m record; q record; v_module uuid; v_assessment uuid; v_content uuid; v_item uuid;
BEGIN
  FOR m IN SELECT * FROM (VALUES
    (2, 'Kwento 2: Ang Aking Paaralan'),
    (3, 'Kwento 3: Magkaibigang Tapat'),
    (4, 'Kwento 4: Alaga sa Kalikasan'),
    (5, 'Kwento 5: Sama-samang Bayanihan')
  ) AS stories(n, title) LOOP
    SELECT id INTO STRICT v_module FROM public.reading_modules
      WHERE level='Advanced' AND module_number=m.n AND title=m.title AND is_active
        AND instructional_content_type='paragraph';
    IF EXISTS (SELECT 1 FROM public.reading_module_assessments WHERE module_id=v_module) THEN
      RAISE EXCEPTION 'An assessment already exists for %; review before applying', m.title;
    END IF;
    IF (SELECT count(*) FROM public.reading_module_items WHERE module_id=v_module AND role<>'assessment') <> 2 THEN
      RAISE EXCEPTION 'Story content differs from the expected two passages for %', m.title;
    END IF;
    INSERT INTO public.reading_module_assessments(module_id,title,instructions,scoring_policy,version,is_active)
    VALUES(v_module,'Pagsusulit: ' || m.title,'Basahin ang tanong at piliin ang sagot.','full_submission_diagnostic',1,false)
    RETURNING id INTO v_assessment;
    FOR q IN SELECT * FROM (VALUES
      (2,1,'Saan maagang dumating si Ana?','["Sa kaniyang paaralan","Sa palengke","Sa parke","Sa ospital"]'::jsonb,0),
      (2,2,'Sino ang binati ni Ana?','["Ang mga kapitbahay","Ang guro at mga kaklase","Ang mga tindero","Ang kaniyang mga pinsan"]'::jsonb,1),
      (2,3,'Ano ang natutuhan ni Ana sa silid-aralan?','["Magtanim ng gulay","Magluto ng almusal","Magbasa nang may tiwala sa sarili","Lumangoy sa ilog"]'::jsonb,2),
      (3,1,'Sino ang magkaibigan sa kuwento?','["Ana at Ben","Rosa at Lira","Ben at Cathy","Lito at Mara"]'::jsonb,3),
      (3,2,'Saan nagkakaisa sina Lito at Mara?','["Sa pag-aaral at paglalaro","Sa pagluluto lamang","Sa pagtitinda","Sa paglangoy"]'::jsonb,0),
      (3,3,'Ano ang ginagawa ng magkaibigan kapag may nahihirapan?','["Nag-aaway sila","Nagtutulungan sila","Umuuwi sila agad","Nagtatago sila"]'::jsonb,1),
      (4,1,'Saan naglinis ang mga bata?','["Sa silid-aralan","Sa hardin","Sa tabi ng ilog","Sa palengke"]'::jsonb,2),
      (4,2,'Saan inilagay ng mga bata ang mga kalat?','["Sa ilog","Sa daan","Sa ilalim ng puno","Sa tamang basurahan"]'::jsonb,3),
      (4,3,'Ano ang natutuhan ng mga bata?','["Mahalaga ang pag-aalaga sa kalikasan","Magtapon ng kalat sa ilog","Iwan ang kalat sa daan","Umiwas sa pagtutulungan"]'::jsonb,0),
      (5,1,'Sino ang nagtipon sa kuwento?','["Mga guro","Mga kapitbahay","Mga tindero","Mga manlalaro"]'::jsonb,1),
      (5,2,'Ano ang inayos ng mga kapitbahay?','["Isang silid-aralan","Isang tindahan","Isang maliit na hardin","Isang tulay"]'::jsonb,2),
      (5,3,'Ano ang naging bunga ng kanilang pagtutulungan?','["Naging marumi ang ilog","Nagsara ang paaralan","Nawala ang kanilang hardin","Naging mas maaliwalas at masaya ang pamayanan"]'::jsonb,3)
    ) AS questions(story,n,prompt,choices,answer_index) WHERE story=m.n ORDER BY n LOOP
      INSERT INTO public.reading_content(content_text,normalized_text,content_type,level,sequence_no,source_sheet,source_row,pattern_note,backend_category,is_assessment,is_active,definition_needs_review)
      VALUES(q.prompt,lower(q.prompt),'paragraph','Advanced',39000+m.n*10+q.n,'Kwento ' || m.n || ' comprehension assessment',q.n,'Pag-unawa sa binasa','advanced_story',true,true,false)
      RETURNING id INTO v_content;
      INSERT INTO public.reading_module_items(module_id,content_id,item_order,role)
      VALUES(v_module,v_content,1000+q.n,'assessment') RETURNING id INTO v_item;
      INSERT INTO public.reading_module_assessment_items(assessment_id,module_item_id,item_order,weight,is_required,answer_options,correct_answer_index)
      VALUES(v_assessment,v_item,q.n,1,true,q.choices,q.answer_index);
    END LOOP;
    UPDATE public.reading_module_assessments SET is_active=true WHERE id=v_assessment;
  END LOOP;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';
