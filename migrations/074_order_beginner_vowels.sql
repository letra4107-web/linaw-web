-- Order the existing lessons without replacing content or student records.
BEGIN;
DO $$
DECLARE
  v_module uuid;
  v_expected text[];
BEGIN
  SELECT id INTO STRICT v_module FROM public.reading_modules
    WHERE level='Beginner' AND module_number=1 AND title='Unang mga Titik'
      AND instructional_content_type='phonetic' AND is_active FOR UPDATE;

  SELECT array_agg(content.content_text ORDER BY item.item_order) INTO v_expected
    FROM public.reading_module_items item
    JOIN public.reading_content content ON content.id=item.content_id
    WHERE item.module_id=v_module AND item.role='instruction';
  IF v_expected IS DISTINCT FROM ARRAY['A','I','O','E','U']::text[]
    OR (SELECT count(*) FROM public.reading_module_items WHERE module_id=v_module) <> 5 THEN
    RAISE EXCEPTION 'The first module does not match the expected five vowels; review before applying';
  END IF;

  -- A temporary range prevents collisions on UNIQUE(module_id,item_order).
  UPDATE public.reading_module_items SET item_order=item_order+100
    WHERE module_id=v_module;
  UPDATE public.reading_module_items item
    SET item_order=CASE content.content_text WHEN 'A' THEN 1 WHEN 'E' THEN 2
      WHEN 'I' THEN 3 WHEN 'O' THEN 4 WHEN 'U' THEN 5 END
    FROM public.reading_content content
    WHERE item.module_id=v_module AND content.id=item.content_id;
  UPDATE public.reading_modules
    SET description='Kilalanin at bigkasin ang mga patinig na A, E, I, O, at U.'
    WHERE id=v_module;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';
