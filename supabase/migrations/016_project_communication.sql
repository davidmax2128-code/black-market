-- Secure one-to-one project conversations, message visibility, and Realtime.

CREATE TABLE IF NOT EXISTS public.project_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL UNIQUE REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  worker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_conversations_customer
  ON public.project_conversations(customer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS project_conversations_worker
  ON public.project_conversations(worker_id, updated_at DESC);

ALTER TABLE public.project_messages
  ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'CUSTOMER_VISIBLE',
  ADD COLUMN IF NOT EXISTS client_message_id UUID;

UPDATE public.project_messages
SET visibility = CASE message_type
  WHEN 'CUSTOMER' THEN 'CUSTOMER_VISIBLE'
  WHEN 'ADMIN_WORKER' THEN 'ADMIN_WORKER_INTERNAL'
  ELSE 'ADMIN_INTERNAL'
END;

ALTER TABLE public.project_messages
  DROP CONSTRAINT IF EXISTS project_messages_visibility_check;
ALTER TABLE public.project_messages
  ADD CONSTRAINT project_messages_visibility_check
    CHECK (visibility IN ('CUSTOMER_VISIBLE', 'ADMIN_WORKER_INTERNAL', 'ADMIN_INTERNAL')),
  ADD CONSTRAINT project_messages_client_message_id_key
    UNIQUE (sender_id, client_message_id);
CREATE INDEX IF NOT EXISTS project_messages_visibility_time
  ON public.project_messages(project_id, visibility, created_at DESC);

CREATE TABLE IF NOT EXISTS public.project_message_rate_limits (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  window_start TIMESTAMPTZ NOT NULL,
  message_count INTEGER NOT NULL CHECK (message_count > 0),
  PRIMARY KEY (user_id, project_id)
);
ALTER TABLE public.project_message_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_message_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.project_message_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.consume_project_message_rate_limit(
  p_user_id UUID,
  p_project_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_window_start TIMESTAMPTZ := date_trunc('minute', NOW());
  v_message_count INTEGER;
BEGIN
  INSERT INTO public.project_message_rate_limits(user_id, project_id, window_start, message_count)
  VALUES (p_user_id, p_project_id, v_window_start, 1)
  ON CONFLICT (user_id, project_id) DO UPDATE SET
    window_start = CASE
      WHEN public.project_message_rate_limits.window_start < v_window_start THEN v_window_start
      ELSE public.project_message_rate_limits.window_start
    END,
    message_count = CASE
      WHEN public.project_message_rate_limits.window_start < v_window_start THEN 1
      ELSE public.project_message_rate_limits.message_count + 1
    END
  RETURNING message_count INTO v_message_count;
  RETURN v_message_count <= 30;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_project_message_rate_limit(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_project_message_rate_limit(UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.set_project_message_visibility()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.visibility := CASE NEW.message_type
    WHEN 'CUSTOMER' THEN 'CUSTOMER_VISIBLE'
    WHEN 'ADMIN_WORKER' THEN 'ADMIN_WORKER_INTERNAL'
    ELSE 'ADMIN_INTERNAL'
  END;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_set_project_message_visibility ON public.project_messages;
CREATE TRIGGER trg_set_project_message_visibility
  BEFORE INSERT OR UPDATE OF message_type ON public.project_messages
  FOR EACH ROW EXECUTE FUNCTION public.set_project_message_visibility();

CREATE OR REPLACE FUNCTION public.sync_project_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.project_conversations (
    project_id, order_id, customer_id, worker_id, admin_id, updated_at
  )
  VALUES (
    NEW.id, NEW.order_id, NEW.customer_id, NEW.assigned_worker_id, NEW.assigned_by, NOW()
  )
  ON CONFLICT (project_id) DO UPDATE SET
    order_id = EXCLUDED.order_id,
    customer_id = EXCLUDED.customer_id,
    worker_id = EXCLUDED.worker_id,
    admin_id = EXCLUDED.admin_id,
    updated_at = NOW();
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sync_project_conversation ON public.worker_projects;
CREATE TRIGGER trg_sync_project_conversation
  AFTER INSERT OR UPDATE OF order_id, customer_id, assigned_worker_id, assigned_by
  ON public.worker_projects
  FOR EACH ROW EXECUTE FUNCTION public.sync_project_conversation();

INSERT INTO public.project_conversations (
  project_id, order_id, customer_id, worker_id, admin_id
)
SELECT id, order_id, customer_id, assigned_worker_id, assigned_by
FROM public.worker_projects
ON CONFLICT (project_id) DO UPDATE SET
  order_id = EXCLUDED.order_id,
  customer_id = EXCLUDED.customer_id,
  worker_id = EXCLUDED.worker_id,
  admin_id = EXCLUDED.admin_id,
  updated_at = NOW();

CREATE OR REPLACE FUNCTION public.touch_project_conversation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.project_conversations
  SET updated_at = NEW.created_at
  WHERE project_id = NEW.project_id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_touch_project_conversation ON public.project_messages;
CREATE TRIGGER trg_touch_project_conversation
  AFTER INSERT ON public.project_messages
  FOR EACH ROW EXECUTE FUNCTION public.touch_project_conversation();

ALTER TABLE public.project_conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS project_conversations_participant_select ON public.project_conversations;
CREATE POLICY project_conversations_participant_select ON public.project_conversations
  FOR SELECT TO authenticated
  USING (
    (customer_id = auth.uid() AND public.is_account_active(auth.uid()))
    OR (worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS project_messages_participant_access ON public.project_messages;
CREATE POLICY project_messages_participant_access ON public.project_messages
  FOR SELECT TO authenticated
  USING (
    (
      visibility = 'CUSTOMER_VISIBLE'
      AND EXISTS (
        SELECT 1 FROM public.worker_projects wp
        WHERE wp.id = project_id AND wp.customer_id = auth.uid()
          AND public.is_account_active(auth.uid())
      )
    )
    OR (
      visibility IN ('CUSTOMER_VISIBLE', 'ADMIN_WORKER_INTERNAL')
      AND EXISTS (
        SELECT 1 FROM public.worker_projects wp
        WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
          AND public.is_worker_aal2()
      )
    )
    OR (
      visibility IN ('CUSTOMER_VISIBLE', 'ADMIN_WORKER_INTERNAL', 'ADMIN_INTERNAL')
      AND (public.has_permission('projects:assign') OR public.is_super_admin_aal2())
    )
  );

GRANT SELECT ON public.project_conversations TO authenticated;
GRANT ALL ON public.project_conversations TO service_role;
GRANT SELECT (id, project_id, sender_id, message_type, body, created_at, visibility)
  ON public.project_messages TO authenticated;
GRANT ALL ON public.project_messages TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'project_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.project_messages';
  END IF;
END;
$$;
