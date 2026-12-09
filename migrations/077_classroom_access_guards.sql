BEGIN;
CREATE OR REPLACE FUNCTION public.classroom_lesson_access(p_teacher uuid,p_grade text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT CASE
 WHEN EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND role='admin') THEN true
 WHEN EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND role='teacher') THEN
   p_teacher=auth.uid() AND public.teacher_account_ready() AND EXISTS(SELECT 1 FROM public.teacher_profiles WHERE user_id=auth.uid() AND p_grade=ANY(SELECT g::text FROM unnest(grade_levels) g))
 ELSE EXISTS(SELECT 1 FROM public.children c JOIN public.teacher_student_links l ON l.student_id=c.id
   WHERE l.teacher_id=p_teacher AND c.grade_level::text=p_grade AND (c.auth_uid=auth.uid() OR c.parent_id=auth.uid()))
 END;
$$;
REVOKE ALL ON FUNCTION public.classroom_lesson_access(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.classroom_lesson_access(uuid,text) TO authenticated,service_role;
CREATE POLICY "lessons restricted to assigned classroom" ON public.lessons AS RESTRICTIVE FOR SELECT TO authenticated
 USING(public.classroom_lesson_access(teacher_id,grade_level::text));

-- Existing SECURITY DEFINER teacher RPCs bypass table RLS. Apply the same
-- pending-account gate inside those specific public entry points.
DO $$ DECLARE entry record; source text; definition text; BEGIN
 FOR entry IN SELECT p.oid,p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
  WHERE n.nspname='public' AND l.lanname='plpgsql' AND p.proname IN(
   'get_homework_roster','create_homework_assignment','get_homework_submissions','review_homework_answer','set_homework_open',
   'get_teacher_calendar','save_teacher_calendar','delete_teacher_calendar')
 LOOP
  source=regexp_replace(entry.prosrc,'\mBEGIN\M',E'BEGIN\n IF NOT public.teacher_account_ready() THEN RAISE EXCEPTION ''Teacher activation required'' USING ERRCODE=''42501''; END IF;','i');
  definition=replace(pg_get_functiondef(entry.oid),entry.prosrc,source);
  EXECUTE definition;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.validate_section_adviser() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.users u JOIN public.teacher_profiles p ON p.user_id=u.id WHERE u.id=NEW.adviser_id AND u.role='teacher' AND coalesce(u.account_status,'active') NOT IN('disabled','archived') AND NEW.grade_level=ANY(p.grade_levels))
 THEN RAISE EXCEPTION 'Adviser must be assigned to this grade' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS validate_section_adviser ON public.class_sections;
CREATE TRIGGER validate_section_adviser BEFORE INSERT OR UPDATE OF adviser_id,grade_level ON public.class_sections FOR EACH ROW EXECUTE FUNCTION public.validate_section_adviser();

CREATE OR REPLACE FUNCTION public.sync_section_roster() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP IN('DELETE','UPDATE') THEN
  DELETE FROM public.teacher_student_links l WHERE l.student_id=OLD.student_id AND NOT EXISTS(
   SELECT 1 FROM public.section_students ss JOIN public.class_sections cs ON cs.id=ss.section_id WHERE ss.student_id=l.student_id AND cs.adviser_id=l.teacher_id);
 END IF;
 IF TG_OP IN('INSERT','UPDATE') THEN
  INSERT INTO public.teacher_student_links(teacher_id,student_id) SELECT adviser_id,NEW.student_id FROM public.class_sections WHERE id=NEW.section_id ON CONFLICT DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_section_roster ON public.section_students;
CREATE TRIGGER sync_section_roster AFTER INSERT OR UPDATE OR DELETE ON public.section_students FOR EACH ROW EXECUTE FUNCTION public.sync_section_roster();
DO $$ BEGIN
 IF to_regclass('storage.objects') IS NOT NULL THEN
  EXECUTE 'CREATE POLICY "teacher activation required" ON storage.objects AS RESTRICTIVE TO authenticated USING(public.teacher_account_ready()) WITH CHECK(public.teacher_account_ready())';
 END IF;
END $$;
COMMIT;
NOTIFY pgrst,'reload schema';
