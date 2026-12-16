-- Teacher encouragement notes tied to a learner's reading difficulty.
BEGIN;
CREATE TABLE IF NOT EXISTS public.teacher_compliments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('needs_support','developing','confident')),
  message TEXT NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS teacher_compliments_student_created
  ON public.teacher_compliments(student_id, created_at DESC);
ALTER TABLE public.teacher_compliments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Teachers manage own compliments" ON public.teacher_compliments;
CREATE POLICY "Teachers manage own compliments" ON public.teacher_compliments
  FOR ALL TO authenticated
  USING (teacher_id = auth.uid())
  WITH CHECK (
    teacher_id = auth.uid() AND EXISTS (
      SELECT 1 FROM public.teacher_student_links l
      WHERE l.teacher_id = auth.uid() AND l.student_id = teacher_compliments.student_id
    )
  );
DROP POLICY IF EXISTS "Students and parents read compliments" ON public.teacher_compliments;
CREATE POLICY "Students and parents read compliments" ON public.teacher_compliments
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.children c WHERE c.id = student_id AND (c.auth_uid = auth.uid() OR c.parent_id = auth.uid()))
  );

-- The original activity RPC was insert-only. Keep the same server contract,
-- but let the owning teacher edit an existing activity.
CREATE OR REPLACE FUNCTION public.save_teacher_reading_activity(p_teacher uuid,p_activity uuid,p_section uuid,p_title text,p_level text,p_type text,p_delivery text,p_due timestamptz,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE saved public.teacher_reading_activities; item jsonb;
BEGIN
 PERFORM 1 FROM public.class_sections WHERE id=p_section AND adviser_id=p_teacher FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Assigned section required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Invalid items' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(item->'text')<>'string' OR char_length(trim(item->>'text')) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Invalid text' USING ERRCODE='22023'; END IF;
 END LOOP;
 INSERT INTO public.teacher_reading_activities(id,teacher_id,section_id,title,level,activity_type,delivery,due_at,items,revision)
 VALUES(p_activity,p_teacher,p_section,p_title,p_level,p_type,p_delivery,p_due,p_items,1)
 ON CONFLICT(id) DO UPDATE SET section_id=EXCLUDED.section_id,title=EXCLUDED.title,level=EXCLUDED.level,activity_type=EXCLUDED.activity_type,delivery=EXCLUDED.delivery,due_at=EXCLUDED.due_at,items=EXCLUDED.items,revision=public.teacher_reading_activities.revision+1
 WHERE public.teacher_reading_activities.teacher_id=p_teacher AND public.teacher_reading_activities.archived_at IS NULL
 RETURNING * INTO saved;
 IF saved.id IS NULL THEN RAISE EXCEPTION 'Activity unavailable' USING ERRCODE='42501'; END IF;
 RETURN to_jsonb(saved);
END $$;
REVOKE ALL ON FUNCTION public.save_teacher_reading_activity(uuid,uuid,uuid,text,text,text,text,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_teacher_reading_activity(uuid,uuid,uuid,text,text,text,text,timestamptz,jsonb) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
