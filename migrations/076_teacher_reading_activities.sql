-- Teacher-authored text uses the existing TTS and reading comparison paths.
BEGIN;
CREATE TABLE public.teacher_reading_activities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 section_id uuid NOT NULL REFERENCES public.class_sections(id) ON DELETE CASCADE,
 title text NOT NULL CHECK(char_length(trim(title)) BETWEEN 1 AND 120),
 level text NOT NULL CHECK(level IN('Beginner','Intermediate','Advanced')),
 activity_type text NOT NULL CHECK(activity_type IN('word','phrase','sentence')),
 delivery text NOT NULL CHECK(delivery IN('practice','homework')),
 due_at timestamptz,
 items jsonb NOT NULL CHECK(jsonb_typeof(items)='array' AND jsonb_array_length(items) BETWEEN 1 AND 30),
 revision integer NOT NULL DEFAULT 1,
 archived_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.teacher_reading_activities(section_id,created_at DESC);
CREATE TABLE public.teacher_reading_attempts (
 id uuid PRIMARY KEY,
 activity_id uuid NOT NULL REFERENCES public.teacher_reading_activities(id) ON DELETE CASCADE,
 student_id uuid NOT NULL REFERENCES public.children(id) ON DELETE CASCADE,
 item_index integer NOT NULL CHECK(item_index>=0),
 expected_text text NOT NULL,
 transcript text NOT NULL CHECK(char_length(transcript) BETWEEN 1 AND 2000),
 accuracy integer NOT NULL CHECK(accuracy BETWEEN 0 AND 100),
 correct boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.teacher_reading_attempts(activity_id,student_id,item_index);
ALTER TABLE public.teacher_reading_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_reading_attempts ENABLE ROW LEVEL SECURITY;
-- All writes and reads go through role-protected server routes.
REVOKE ALL ON public.teacher_reading_activities,public.teacher_reading_attempts FROM anon,authenticated;
GRANT ALL ON public.teacher_reading_activities,public.teacher_reading_attempts TO service_role;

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
 INSERT INTO public.teacher_reading_activities(id,teacher_id,section_id,title,level,activity_type,delivery,due_at,items)
 VALUES(p_activity,p_teacher,p_section,p_title,p_level,p_type,p_delivery,p_due,p_items)
 ON CONFLICT(id) DO NOTHING RETURNING * INTO saved;
 IF saved.id IS NULL THEN
  SELECT * INTO saved FROM public.teacher_reading_activities WHERE id=p_activity AND teacher_id=p_teacher;
  IF saved.id IS NULL OR saved.items<>p_items OR saved.section_id<>p_section OR saved.title<>p_title OR saved.level<>p_level OR saved.activity_type<>p_type OR saved.delivery<>p_delivery OR saved.due_at IS DISTINCT FROM p_due THEN RAISE EXCEPTION 'Activity conflict' USING ERRCODE='PT409'; END IF;
 END IF;
 RETURN to_jsonb(saved);
END $$;

CREATE OR REPLACE FUNCTION public.record_teacher_reading_attempt(p_id uuid,p_activity uuid,p_student uuid,p_index integer,p_expected text,p_transcript text,p_accuracy integer,p_correct boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE activity public.teacher_reading_activities; saved public.teacher_reading_attempts;
BEGIN
 SELECT a.* INTO activity FROM public.teacher_reading_activities a JOIN public.class_sections cs ON cs.id=a.section_id AND cs.adviser_id=a.teacher_id
 JOIN public.section_students ss ON ss.section_id=a.section_id AND ss.student_id=p_student
 WHERE a.id=p_activity AND a.archived_at IS NULL FOR SHARE OF a,ss;
 IF activity.id IS NULL THEN RAISE EXCEPTION 'Activity unavailable' USING ERRCODE='42501'; END IF;
 IF p_index<0 OR p_index>=jsonb_array_length(activity.items) OR activity.items->p_index->>'text' IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Activity changed' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.teacher_reading_attempts(id,activity_id,student_id,item_index,expected_text,transcript,accuracy,correct)
 VALUES(p_id,p_activity,p_student,p_index,p_expected,p_transcript,p_accuracy,p_correct) ON CONFLICT(id) DO NOTHING RETURNING * INTO saved;
 IF saved.id IS NULL THEN
  SELECT * INTO saved FROM public.teacher_reading_attempts WHERE id=p_id AND activity_id=p_activity AND student_id=p_student AND item_index=p_index AND transcript=p_transcript;
  IF saved.id IS NULL THEN RAISE EXCEPTION 'Attempt conflict' USING ERRCODE='PT409'; END IF;
 END IF;
 RETURN to_jsonb(saved);
END $$;
REVOKE ALL ON FUNCTION public.save_teacher_reading_activity(uuid,uuid,uuid,text,text,text,text,timestamptz,jsonb),public.record_teacher_reading_attempt(uuid,uuid,uuid,integer,text,text,integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_teacher_reading_activity(uuid,uuid,uuid,text,text,text,text,timestamptz,jsonb),public.record_teacher_reading_attempt(uuid,uuid,uuid,integer,text,text,integer,boolean) TO service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
