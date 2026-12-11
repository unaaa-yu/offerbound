-- Run on Supabase only, after `drizzle-kit migrate`. Idempotent.
-- The app connects with a role that bypasses RLS and always filters by user_id;
-- these policies are defense in depth against direct access with the anon key.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_id_auth_users_fk') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_id_auth_users_fk
      FOREIGN KEY (id) REFERENCES auth.users (id) ON DELETE CASCADE;
  END IF;
END $$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON public.profiles;
CREATE POLICY own_rows ON public.profiles
  FOR ALL TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_problems', 'problem_lists', 'list_items', 'practice_logs', 'review_schedules',
    'recommendations', 'ai_list_proposals', 'ai_calls', 'projects', 'milestones',
    'project_tasks', 'papers', 'applications', 'daily_plans', 'task_items', 'error_tags',
    'quota_hits', 'pets'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS own_rows ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY own_rows ON public.%I FOR ALL TO authenticated '
      'USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())', t);
  END LOOP;
END $$;

ALTER TABLE public.practice_log_tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON public.practice_log_tags;
CREATE POLICY own_rows ON public.practice_log_tags
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.practice_logs l WHERE l.id = log_id AND l.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.practice_logs l WHERE l.id = log_id AND l.user_id = auth.uid()));

ALTER TABLE public.ai_proposal_changes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON public.ai_proposal_changes;
CREATE POLICY own_rows ON public.ai_proposal_changes
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.ai_list_proposals p WHERE p.id = proposal_id AND p.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.ai_list_proposals p WHERE p.id = proposal_id AND p.user_id = auth.uid()));

-- Catalog tables: readable by signed-in users, written only by the seed script.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['patterns', 'problems', 'preset_lists', 'preset_list_items'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS read_all ON public.%I', t);
    EXECUTE format('CREATE POLICY read_all ON public.%I FOR SELECT TO authenticated USING (true)', t);
  END LOOP;
END $$;
