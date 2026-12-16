-- Panel revisions: pending teacher onboarding and classroom-scoped access.
BEGIN;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;
DO $$ DECLARE constraint_row record; BEGIN
  FOR constraint_row IN SELECT conname FROM pg_constraint WHERE conrelid='public.users'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%account_status%' LOOP
    EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT %I',constraint_row.conname);
  END LOOP;
END $$;
ALTER TABLE public.users ADD CONSTRAINT users_account_status_check CHECK(account_status IS NULL OR account_status IN('active','pending','disabled','archived'));

CREATE OR REPLACE FUNCTION public.protect_teacher_activation() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.role()='authenticated' AND (NEW.must_change_password IS DISTINCT FROM OLD.must_change_password OR NEW.password_changed_at IS DISTINCT FROM OLD.password_changed_at OR (OLD.role='teacher' AND NEW.account_status IS DISTINCT FROM OLD.account_status)) THEN
  RAISE EXCEPTION 'Account activation is managed by the server' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_teacher_activation ON public.users;
CREATE TRIGGER protect_teacher_activation BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.protect_teacher_activation();

-- Preserve an audit snapshot before restricting historical grade-wide links.
CREATE TABLE IF NOT EXISTS public.roster_scope_migration_archive (
 link_id uuid PRIMARY KEY, teacher_id uuid, student_id uuid, archived_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.roster_scope_migration_archive ENABLE ROW LEVEL SECURITY;
INSERT INTO public.roster_scope_migration_archive(link_id,teacher_id,student_id)
 SELECT l.id,l.teacher_id,l.student_id FROM public.teacher_student_links l
 WHERE NOT EXISTS(SELECT 1 FROM public.section_students ss JOIN public.class_sections cs ON cs.id=ss.section_id WHERE ss.student_id=l.student_id AND cs.adviser_id=l.teacher_id)
 ON CONFLICT DO NOTHING;
DELETE FROM public.teacher_student_links l WHERE NOT EXISTS(
 SELECT 1 FROM public.section_students ss JOIN public.class_sections cs ON cs.id=ss.section_id WHERE ss.student_id=l.student_id AND cs.adviser_id=l.teacher_id);
INSERT INTO public.teacher_student_links(teacher_id,student_id)
 SELECT DISTINCT cs.adviser_id,ss.student_id FROM public.section_students ss JOIN public.class_sections cs ON cs.id=ss.section_id ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.validate_teacher_student_link() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.section_students ss JOIN public.class_sections cs ON cs.id=ss.section_id WHERE ss.student_id=NEW.student_id AND cs.adviser_id=NEW.teacher_id)
 THEN RAISE EXCEPTION 'Student must belong to an assigned section' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
DROP POLICY IF EXISTS "Teachers manage own roster" ON public.teacher_student_links;
CREATE POLICY "Teachers read own classroom roster" ON public.teacher_student_links FOR SELECT TO authenticated USING(teacher_id=auth.uid());
CREATE OR REPLACE FUNCTION public.sync_section_roster() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM public.teacher_student_links l WHERE l.student_id=OLD.student_id AND NOT EXISTS(
   SELECT 1 FROM public.section_students ss JOIN public.class_sections cs ON cs.id=ss.section_id WHERE ss.student_id=l.student_id AND cs.adviser_id=l.teacher_id);
 ELSE
  INSERT INTO public.teacher_student_links(teacher_id,student_id) SELECT adviser_id,NEW.student_id FROM public.class_sections WHERE id=NEW.section_id ON CONFLICT DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS sync_section_roster ON public.section_students;
CREATE TRIGGER sync_section_roster AFTER INSERT OR DELETE ON public.section_students FOR EACH ROW EXECUTE FUNCTION public.sync_section_roster();

-- Pending teachers may read their identity but cannot use direct RLS APIs to
-- bypass the web/API onboarding guard. SECURITY DEFINER avoids policy recursion.
CREATE OR REPLACE FUNCTION public.teacher_account_ready() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.users WHERE id=auth.uid() AND role='teacher' AND (account_status='pending' OR must_change_password));
$$;
REVOKE ALL ON FUNCTION public.teacher_account_ready() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.teacher_account_ready() TO authenticated,service_role;
DO $$ DECLARE table_row record; BEGIN
 FOR table_row IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND rowsecurity AND tablename <> 'users' LOOP
  EXECUTE format('CREATE POLICY "teacher activation required" ON public.%I AS RESTRICTIVE TO authenticated USING(public.teacher_account_ready()) WITH CHECK(public.teacher_account_ready())',table_row.tablename);
 END LOOP;
END $$;
COMMIT;
NOTIFY pgrst,'reload schema';
