-- Remove M and S only from Beginner's first module. Preserve the underlying
-- reading content, existing completions, assessment questions, and attempts.
BEGIN;
DO $$
DECLARE
  v_module uuid;
  v_remove uuid[];
  v_expected text[];
BEGIN
  SELECT id INTO STRICT v_module FROM public.reading_modules
    WHERE level='Beginner' AND module_number=1 AND title='Unang mga Titik'
      AND instructional_content_type='phonetic' AND is_active FOR UPDATE;

  SELECT array_agg(content.content_text ORDER BY item.item_order)
    INTO v_expected
    FROM public.reading_module_items item
    JOIN public.reading_content content ON content.id=item.content_id
    WHERE item.module_id=v_module AND item.role<>'assessment';
  IF v_expected IS DISTINCT FROM ARRAY['M','S','A','I','O','E','U']::text[] THEN
    RAISE EXCEPTION 'The first module does not match the expected seven lessons; review before applying';
  END IF;
  IF (SELECT count(*) FROM public.reading_module_items WHERE module_id=v_module) <> 7 THEN
    RAISE EXCEPTION 'The first module has additional items; review before applying';
  END IF;

  SELECT array_agg(item.id) INTO v_remove
    FROM public.reading_module_items item
    JOIN public.reading_content content ON content.id=item.content_id
    WHERE item.module_id=v_module AND item.role='instruction'
      AND content.content_text IN ('M','S');
  IF cardinality(v_remove) <> 2 OR EXISTS (
    SELECT 1 FROM public.reading_module_assessment_items WHERE module_item_id=ANY(v_remove)
  ) THEN
    RAISE EXCEPTION 'M or S has unexpected references; no lessons were removed';
  END IF;

  DELETE FROM public.reading_module_items WHERE id=ANY(v_remove);
  -- Move through a temporary range to avoid unique (module_id,item_order)
  -- conflicts regardless of the order in which PostgreSQL updates rows.
  UPDATE public.reading_module_items SET item_order=item_order+100
    WHERE module_id=v_module AND role<>'assessment';
  UPDATE public.reading_module_items SET item_order=item_order-102
    WHERE module_id=v_module AND role<>'assessment';
  UPDATE public.reading_modules
    SET description='Kilalanin at bigkasin ang mga patinig na A, I, O, E, at U.'
    WHERE id=v_module;
END $$;
COMMIT;
NOTIFY pgrst, 'reload schema';
