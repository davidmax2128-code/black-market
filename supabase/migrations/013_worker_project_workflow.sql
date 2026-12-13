-- Paid development fulfilment, worker project security, progress, files, and communication.

ALTER TABLE public.worker_projects
  ADD COLUMN IF NOT EXISTS service_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS project_category TEXT NOT NULL DEFAULT 'CUSTOM',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN IF NOT EXISTS assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS admin_instructions TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS customer_visible_progress INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS customer_visible_status TEXT NOT NULL DEFAULT 'CONFIRMED',
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD CONSTRAINT worker_projects_priority_check
    CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  ADD CONSTRAINT worker_projects_customer_progress_check
    CHECK (customer_visible_progress BETWEEN 0 AND 100);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.worker_projects
    WHERE order_id IS NOT NULL
    GROUP BY order_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate worker_projects.order_id values must be resolved before enabling paid-order idempotency.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS worker_projects_order_id_unique
  ON public.worker_projects(order_id)
  WHERE order_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.project_fulfillment_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'AWAITING_REVIEW'
    CHECK (status IN ('AWAITING_REVIEW', 'ASSIGNED', 'REJECTED')),
  payment_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  worker_project_id UUID REFERENCES public.worker_projects(id) ON DELETE SET NULL,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.worker_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unassigned_at TIMESTAMPTZ,
  reassignment_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS worker_assignments_current_project
  ON public.worker_assignments(project_id)
  WHERE unassigned_at IS NULL;
CREATE INDEX IF NOT EXISTS worker_assignments_worker_history
  ON public.worker_assignments(worker_id, assigned_at DESC);

CREATE TABLE IF NOT EXISTS public.project_requirements (
  project_id UUID PRIMARY KEY REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  service_details JSONB NOT NULL DEFAULT '{}'::JSONB,
  customer_attachments JSONB NOT NULL DEFAULT '[]'::JSONB,
  technical_requirements TEXT NOT NULL DEFAULT '',
  approved_changes JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  milestone_key TEXT NOT NULL,
  title TEXT NOT NULL,
  position SMALLINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED')),
  customer_visible BOOLEAN NOT NULL DEFAULT FALSE,
  completed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, milestone_key),
  UNIQUE (project_id, position)
);

CREATE TABLE IF NOT EXISTS public.project_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  required_deliverable TEXT NOT NULL DEFAULT '',
  admin_instructions TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (status IN (
      'NOT_STARTED', 'IN_PROGRESS', 'WAITING_FOR_INFORMATION', 'BLOCKED',
      'SUBMITTED_FOR_REVIEW', 'REVISION_REQUIRED', 'COMPLETED'
    )),
  priority TEXT NOT NULL DEFAULT 'NORMAL'
    CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  weight_percent NUMERIC(5,2) NOT NULL DEFAULT 1
    CHECK (weight_percent > 0 AND weight_percent <= 100),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  assigned_worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  deadline TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_tasks_project_status
  ON public.project_tasks(project_id, status, deadline);
CREATE INDEX IF NOT EXISTS project_tasks_worker_status
  ON public.project_tasks(assigned_worker_id, status, deadline);

CREATE TABLE IF NOT EXISTS public.task_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.project_tasks(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  old_status TEXT,
  new_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'INTERNAL'
    CHECK (visibility IN ('INTERNAL', 'CUSTOMER')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS task_updates_project_time
  ON public.task_updates(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.project_internal_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  note TEXT NOT NULL CHECK (length(note) BETWEEN 1 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.project_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message_type TEXT NOT NULL CHECK (message_type IN ('INTERNAL', 'ADMIN_WORKER', 'CUSTOMER')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS project_messages_project_time
  ON public.project_messages(project_id, created_at);

CREATE TABLE IF NOT EXISTS public.customer_project_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 2 AND 160),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 2 AND 4000),
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_project_updates_visible
  ON public.customer_project_updates(project_id, status, created_at DESC);

ALTER TABLE public.worker_deliverables
  ADD COLUMN IF NOT EXISTS file_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  ADD COLUMN IF NOT EXISTS file_size_bytes BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sha256 TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS deliverable_key TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS previous_version_id UUID
    REFERENCES public.worker_deliverables(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_visible BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD CONSTRAINT worker_deliverables_file_size_check
    CHECK (file_size_bytes BETWEEN 0 AND 104857600),
  ADD CONSTRAINT worker_deliverables_version_check
    CHECK (version_number > 0);

ALTER TABLE public.worker_deliverables
  DROP CONSTRAINT IF EXISTS worker_deliverables_review_status_check;
ALTER TABLE public.worker_deliverables
  ADD CONSTRAINT worker_deliverables_review_status_check
    CHECK (review_status IN (
      'SUBMITTED', 'AWAITING_REVIEW', 'CLARIFICATION_REQUESTED',
      'APPROVED', 'REVISION_REQUIRED', 'REJECTED'
    ));

UPDATE public.worker_deliverables
SET deliverable_key = 'legacy:' || id::TEXT
WHERE deliverable_key = '';

CREATE INDEX IF NOT EXISTS worker_deliverables_project_submitted
  ON public.worker_deliverables(project_id, submitted_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS worker_deliverables_version_key
  ON public.worker_deliverables(project_id, worker_id, deliverable_key, version_number);

CREATE TABLE IF NOT EXISTS public.deliverable_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id UUID NOT NULL REFERENCES public.worker_deliverables(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('APPROVED', 'REVISION_REQUIRED', 'REJECTED')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS deliverable_reviews_history
  ON public.deliverable_reviews(deliverable_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.task_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES public.project_tasks(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  deliverable_id UUID REFERENCES public.worker_deliverables(id) ON DELETE SET NULL,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  attachment_kind TEXT NOT NULL
    CHECK (attachment_kind IN ('REFERENCE', 'WORK_IN_PROGRESS', 'DELIVERABLE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.project_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (recipient_id, event_key)
);
CREATE INDEX IF NOT EXISTS project_notifications_recipient_time
  ON public.project_notifications(recipient_id, read_at, created_at DESC);

CREATE TABLE IF NOT EXISTS public.worker_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.project_tasks(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS worker_activity_project_time
  ON public.worker_activity_logs(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.project_file_scan_status (
  deliverable_id UUID PRIMARY KEY REFERENCES public.worker_deliverables(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'NOT_CONFIGURED'
    CHECK (status IN ('PENDING', 'CLEAN', 'REJECTED', 'NOT_CONFIGURED')),
  scanner_name TEXT,
  scan_message TEXT NOT NULL DEFAULT '',
  scanned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.is_active_worker()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.is_account_active(auth.uid())
    AND public.get_user_role(auth.uid()) = 'WORKER'
    AND EXISTS (
      SELECT 1 FROM public.employee_profiles ep
      WHERE ep.user_id = auth.uid()
        AND ep.employment_status = 'ACTIVE'
    );
$$;
GRANT EXECUTE ON FUNCTION public.is_active_worker() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_worker_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.is_account_active(auth.uid())
    AND public.is_active_worker()
    AND public.current_aal() = 'aal2';
$$;
GRANT EXECUTE ON FUNCTION public.is_worker_aal2() TO authenticated;

CREATE OR REPLACE FUNCTION public.queue_verified_development_order(p_order_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer_id UUID;
  v_product_id UUID;
BEGIN
  SELECT o.customer_id, o.product_id
    INTO v_customer_id, v_product_id
  FROM public.orders o
  JOIN public.products p ON p.id = o.product_id
  WHERE o.id = p_order_id
    AND o.status = 'PAID'
    AND p.slug IN ('website-creation', 'exe-application', 'ppt-making')
    AND EXISTS (
      SELECT 1 FROM public.invoices i
      WHERE i.order_id = o.id AND i.status = 'PAID'
    )
    AND EXISTS (
      SELECT 1 FROM public.wallet_transactions wt
      WHERE wt.order_id = o.id
        AND wt.transaction_type = 'ORDER_PAYMENT'
        AND wt.status = 'COMPLETED'
    );

  IF v_customer_id IS NULL THEN
    UPDATE public.project_fulfillment_queue
    SET status = 'REJECTED',
        rejection_reason = 'Payment evidence is no longer verified.',
        updated_at = NOW()
    WHERE order_id = p_order_id AND status = 'AWAITING_REVIEW';
    RETURN;
  END IF;

  INSERT INTO public.project_fulfillment_queue(order_id, customer_id, product_id)
  VALUES (p_order_id, v_customer_id, v_product_id)
  ON CONFLICT (order_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_verified_development_order(UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.queue_verified_development_order(UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.sync_verified_development_order_to_queue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN
    v_order_id := NEW.id;
  ELSE
    v_order_id := NEW.order_id;
  END IF;
  PERFORM public.queue_verified_development_order(v_order_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_queue_development_order ON public.orders;
CREATE TRIGGER trg_queue_development_order
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_verified_development_order_to_queue();
DROP TRIGGER IF EXISTS trg_queue_paid_invoice ON public.invoices;
CREATE TRIGGER trg_queue_paid_invoice
  AFTER INSERT OR UPDATE OF status ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.sync_verified_development_order_to_queue();
DROP TRIGGER IF EXISTS trg_queue_completed_wallet_payment ON public.wallet_transactions;
CREATE TRIGGER trg_queue_completed_wallet_payment
  AFTER INSERT OR UPDATE OF status ON public.wallet_transactions
  FOR EACH ROW
  WHEN (NEW.transaction_type = 'ORDER_PAYMENT' AND NEW.status = 'COMPLETED')
  EXECUTE FUNCTION public.sync_verified_development_order_to_queue();

SELECT public.queue_verified_development_order(o.id)
FROM public.orders o
JOIN public.products p ON p.id = o.product_id
WHERE o.status = 'PAID'
  AND p.slug IN ('website-creation', 'exe-application', 'ppt-making')
  AND EXISTS (
    SELECT 1 FROM public.invoices i
    WHERE i.order_id = o.id AND i.status = 'PAID'
  )
  AND EXISTS (
    SELECT 1 FROM public.wallet_transactions wt
    WHERE wt.order_id = o.id
      AND wt.transaction_type = 'ORDER_PAYMENT'
      AND wt.status = 'COMPLETED'
  );

CREATE OR REPLACE FUNCTION public.recalculate_worker_project_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_project_id UUID;
  v_total NUMERIC;
  v_completed NUMERIC;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_project_id := OLD.project_id;
  ELSE
    v_project_id := NEW.project_id;
  END IF;

  SELECT COALESCE(SUM(weight_percent), 0),
         COALESCE(SUM(weight_percent) FILTER (WHERE status = 'COMPLETED'), 0)
    INTO v_total, v_completed
  FROM public.project_tasks
  WHERE project_id = v_project_id;

  UPDATE public.worker_projects
  SET progress_percent = CASE
    WHEN status = 'COMPLETED' THEN 100
    WHEN v_total = 0 THEN 0
    ELSE LEAST(95, FLOOR((v_completed / v_total) * 95)::INTEGER)
  END,
  status = CASE
    WHEN status <> 'COMPLETED'
      AND EXISTS (
        SELECT 1 FROM public.project_tasks
        WHERE project_id = v_project_id
          AND status IN (
            'IN_PROGRESS', 'WAITING_FOR_INFORMATION', 'BLOCKED',
            'SUBMITTED_FOR_REVIEW', 'REVISION_REQUIRED', 'COMPLETED'
          )
      )
    THEN 'IN_PROGRESS'
    ELSE status
  END,
  updated_at = NOW()
  WHERE id = v_project_id;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_recalculate_project_progress ON public.project_tasks;
CREATE TRIGGER trg_recalculate_project_progress
  AFTER INSERT OR UPDATE OF status, weight_percent OR DELETE ON public.project_tasks
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_worker_project_progress();

CREATE OR REPLACE FUNCTION public.assign_paid_development_project(
  p_order_id UUID,
  p_worker_id UUID,
  p_actor_id UUID,
  p_priority TEXT DEFAULT 'NORMAL',
  p_deadline TIMESTAMPTZ DEFAULT NULL,
  p_admin_instructions TEXT DEFAULT ''
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_queue public.project_fulfillment_queue%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_project_id UUID;
  v_title TEXT;
  v_requirements TEXT;
  v_category TEXT;
BEGIN
  IF public.get_user_role(p_actor_id) NOT IN ('ADMIN', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Only an active Admin may assign a project.';
  END IF;
  IF p_priority NOT IN ('LOW', 'NORMAL', 'HIGH', 'URGENT') THEN
    RAISE EXCEPTION 'Invalid project priority.';
  END IF;
  IF length(COALESCE(p_admin_instructions, '')) > 4000 THEN
    RAISE EXCEPTION 'Admin instructions are too long.';
  END IF;

  SELECT * INTO v_queue
  FROM public.project_fulfillment_queue
  WHERE order_id = p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order is not in the verified development queue.';
  END IF;
  IF v_queue.status = 'ASSIGNED' THEN
    SELECT id INTO v_project_id FROM public.worker_projects WHERE order_id = p_order_id;
    IF v_project_id IS NOT NULL THEN
      RETURN v_project_id;
    END IF;
    RAISE EXCEPTION 'The queue record is inconsistent; investigate before retrying.';
  END IF;
  IF v_queue.status <> 'AWAITING_REVIEW' THEN
    RAISE EXCEPTION 'Order is not awaiting assignment.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND status IN ('PAID', 'IN_PROGRESS', 'COMPLETED')
    AND customer_id = v_queue.customer_id
  FOR UPDATE;
  IF NOT FOUND
     OR NOT EXISTS (
       SELECT 1 FROM public.invoices i
       WHERE i.order_id = p_order_id AND i.status = 'PAID'
     )
     OR NOT EXISTS (
       SELECT 1 FROM public.wallet_transactions wt
       WHERE wt.order_id = p_order_id
         AND wt.transaction_type = 'ORDER_PAYMENT'
         AND wt.status = 'COMPLETED'
     ) THEN
    RAISE EXCEPTION 'Payment is not verified for this order.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = v_order.product_id
    AND slug IN ('website-creation', 'exe-application', 'ppt-making');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This order is not a development service.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    JOIN public.employee_profiles ep ON ep.user_id = ur.user_id
    WHERE ur.user_id = p_worker_id
      AND ur.role = 'WORKER'
      AND p.account_status = 'ACTIVE'
      AND ep.employment_status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Selected worker is not active or is not assigned the Worker role.';
  END IF;

  v_requirements := COALESCE(
    v_order.service_details->>'requirements',
    v_order.service_details->>'websitePurpose',
    v_order.service_details->>'applicationPurpose',
    v_order.service_details->>'topic',
    ''
  );
  v_title := COALESCE(
    NULLIF(v_order.service_details->>'websiteName', ''),
    NULLIF(v_order.service_details->>'applicationName', ''),
    NULLIF(v_order.service_details->>'topic', ''),
    v_product.name
  );
  v_category := CASE v_product.slug
    WHEN 'website-creation' THEN 'WEBSITE'
    WHEN 'exe-application' THEN 'SOFTWARE'
    ELSE 'PRESENTATION'
  END;

  INSERT INTO public.worker_projects (
    order_id, customer_id, assigned_worker_id, title, customer_requirements,
    status, deadline, service_name, project_category, priority, assigned_by,
    assigned_at, admin_instructions, customer_visible_status
  )
  VALUES (
    p_order_id, v_order.customer_id, p_worker_id, v_title, v_requirements,
    'ASSIGNED', p_deadline, v_product.name, v_category, p_priority, p_actor_id,
    NOW(), COALESCE(p_admin_instructions, ''), 'CONFIRMED'
  )
  RETURNING id INTO v_project_id;

  INSERT INTO public.worker_assignments(project_id, worker_id, assigned_by)
  VALUES (v_project_id, p_worker_id, p_actor_id);

  INSERT INTO public.project_requirements (
    project_id, service_type, service_details, customer_attachments,
    technical_requirements
  )
  VALUES (
    v_project_id, v_order.service_type, COALESCE(v_order.service_details, '{}'::JSONB),
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'fileId', f.id,
        'fileName', f.file_name,
        'filePath', f.file_path,
        'kind', f.kind,
        'uploadedAt', f.created_at
      ) ORDER BY f.created_at)
      FROM public.order_files f
      WHERE f.order_id = p_order_id
    ), '[]'::JSONB),
    v_requirements
  );

  INSERT INTO public.project_milestones(project_id, milestone_key, title, position)
  VALUES
    (v_project_id, 'REQUIREMENTS_RECEIVED', 'Requirements received', 1),
    (v_project_id, 'REQUIREMENTS_REVIEWING', 'Requirements reviewing', 2),
    (v_project_id, 'DEVELOPMENT_PLANNING', 'Development planning', 3),
    (v_project_id, 'DEVELOPMENT_STARTED', 'Development started', 4),
    (v_project_id, 'DEVELOPMENT_IN_PROGRESS', 'Development in progress', 5),
    (v_project_id, 'INTERNAL_TESTING', 'Internal testing', 6),
    (v_project_id, 'ADMIN_REVIEW', 'Submitted for admin review', 7),
    (v_project_id, 'REVISION', 'Revision required', 8),
    (v_project_id, 'CUSTOMER_REVIEW', 'Customer review', 9),
    (v_project_id, 'COMPLETED', 'Completed and delivered', 10);
  UPDATE public.project_milestones
  SET status = 'COMPLETED', customer_visible = TRUE, completed_at = NOW()
  WHERE project_id = v_project_id AND milestone_key = 'REQUIREMENTS_RECEIVED';
  UPDATE public.project_milestones
  SET status = 'IN_PROGRESS', customer_visible = TRUE
  WHERE project_id = v_project_id AND milestone_key = 'REQUIREMENTS_REVIEWING';

  UPDATE public.project_fulfillment_queue
  SET status = 'ASSIGNED',
      reviewed_by = p_actor_id,
      reviewed_at = NOW(),
      worker_project_id = v_project_id,
      updated_at = NOW()
  WHERE order_id = p_order_id;

  UPDATE public.orders SET status = 'IN_PROGRESS', updated_at = NOW()
  WHERE id = p_order_id;

  INSERT INTO public.project_notifications(recipient_id, project_id, event_key, title, body)
  VALUES
    (p_worker_id, v_project_id, 'ASSIGNED:' || v_project_id::TEXT,
     'New project assigned', 'A paid development project has been assigned to you.'),
    (v_order.customer_id, v_project_id, 'CONFIRMED:' || v_project_id::TEXT,
     'Project confirmed', 'Your paid development service has been approved for fulfilment.')
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  INSERT INTO public.customer_notifications(user_id, title, message, kind)
  VALUES (v_order.customer_id, 'Project confirmed',
          'Your development project has been approved and assigned.', 'PROJECT');

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (v_project_id, p_actor_id, 'PROJECT_ASSIGNED',
          jsonb_build_object('worker_id', p_worker_id, 'order_id', p_order_id));

  RETURN v_project_id;
END;
$$;

REVOKE ALL ON FUNCTION public.assign_paid_development_project(UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_paid_development_project(UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.reassign_worker_project(
  p_project_id UUID,
  p_worker_id UUID,
  p_actor_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_worker UUID;
BEGIN
  IF public.get_user_role(p_actor_id) NOT IN ('ADMIN', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Only an active Admin may reassign projects.';
  END IF;
  IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'A reassignment reason is required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    JOIN public.employee_profiles ep ON ep.user_id = ur.user_id
    WHERE ur.user_id = p_worker_id AND ur.role = 'WORKER'
      AND p.account_status = 'ACTIVE' AND ep.employment_status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Selected worker is not active.';
  END IF;

  SELECT assigned_worker_id INTO v_old_worker
  FROM public.worker_projects WHERE id = p_project_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found.';
  END IF;
  IF v_old_worker = p_worker_id THEN
    RETURN;
  END IF;

  UPDATE public.worker_assignments
  SET unassigned_at = NOW(), reassignment_reason = p_reason
  WHERE project_id = p_project_id AND unassigned_at IS NULL;
  UPDATE public.worker_projects
  SET assigned_worker_id = p_worker_id, assigned_by = p_actor_id, assigned_at = NOW()
  WHERE id = p_project_id;
  UPDATE public.project_tasks
  SET assigned_worker_id = p_worker_id, updated_at = NOW()
  WHERE project_id = p_project_id;
  INSERT INTO public.worker_assignments(project_id, worker_id, assigned_by, reassignment_reason)
  VALUES (p_project_id, p_worker_id, p_actor_id, p_reason);
  INSERT INTO public.project_notifications(recipient_id, project_id, event_key, title, body)
  VALUES (p_worker_id, p_project_id,
          'REASSIGNED_TO:' || p_project_id::TEXT || ':' || NOW()::TEXT,
          'Project assigned to you', 'A project has been assigned to you.')
  ON CONFLICT (recipient_id, event_key) DO NOTHING;
  IF v_old_worker IS NOT NULL THEN
    INSERT INTO public.project_notifications(recipient_id, project_id, event_key, title, body)
    VALUES (v_old_worker, p_project_id,
            'REASSIGNED_FROM:' || p_project_id::TEXT || ':' || NOW()::TEXT,
            'Project reassigned', 'This project has been reassigned to another worker.')
    ON CONFLICT (recipient_id, event_key) DO NOTHING;
  END IF;
  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (p_project_id, p_actor_id, 'PROJECT_REASSIGNED',
          jsonb_build_object('from_worker_id', v_old_worker, 'to_worker_id', p_worker_id, 'reason', p_reason));
END;
$$;

REVOKE ALL ON FUNCTION public.reassign_worker_project(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reassign_worker_project(UUID, UUID, UUID, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.review_worker_deliverable(
  p_deliverable_id UUID,
  p_reviewer_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_project_id UUID;
  v_worker_id UUID;
  v_customer_id UUID;
  v_review_id UUID;
  v_current_status TEXT;
BEGIN
  IF public.get_user_role(p_reviewer_id) NOT IN ('ADMIN', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_reviewer_id) THEN
    RAISE EXCEPTION 'Only an active Admin may review deliverables.';
  END IF;
  IF p_decision NOT IN ('APPROVED', 'REVISION_REQUIRED', 'REJECTED') THEN
    RAISE EXCEPTION 'Invalid deliverable review decision.';
  END IF;
  IF p_decision <> 'APPROVED' AND length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'A reason is required when requesting revisions or rejecting work.';
  END IF;

  SELECT d.project_id, d.worker_id, p.customer_id, d.review_status
    INTO v_project_id, v_worker_id, v_customer_id, v_current_status
  FROM public.worker_deliverables d
  JOIN public.worker_projects p ON p.id = d.project_id
  WHERE d.id = p_deliverable_id
  FOR UPDATE OF d;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deliverable not found.';
  END IF;
  IF v_current_status NOT IN ('AWAITING_REVIEW', 'SUBMITTED', 'REVISION_REQUIRED', 'CLARIFICATION_REQUESTED') THEN
    RAISE EXCEPTION 'Deliverable is not awaiting review.';
  END IF;

  UPDATE public.worker_deliverables
  SET review_status = p_decision,
      reviewed_by = p_reviewer_id,
      customer_visible = (p_decision = 'APPROVED')
  WHERE id = p_deliverable_id;

  INSERT INTO public.deliverable_reviews(deliverable_id, reviewer_id, decision, reason)
  VALUES (p_deliverable_id, p_reviewer_id, p_decision, COALESCE(p_reason, ''))
  RETURNING id INTO v_review_id;

  IF p_decision = 'REVISION_REQUIRED' THEN
    WITH changed_tasks AS (
      UPDATE public.project_tasks
      SET status = 'REVISION_REQUIRED', updated_at = NOW()
      WHERE id IN (
        SELECT task_id FROM public.task_attachments
        WHERE deliverable_id = p_deliverable_id
      )
        AND status = 'SUBMITTED_FOR_REVIEW'
      RETURNING id, project_id
    )
    INSERT INTO public.task_updates(
      task_id, project_id, actor_id, old_status, new_status, note
    )
    SELECT id, project_id, p_reviewer_id, 'SUBMITTED_FOR_REVIEW',
           'REVISION_REQUIRED', COALESCE(p_reason, '')
    FROM changed_tasks;
    UPDATE public.project_milestones
    SET status = 'IN_PROGRESS', customer_visible = TRUE, updated_at = NOW()
    WHERE project_id = v_project_id AND milestone_key = 'REVISION';
    UPDATE public.project_milestones
    SET status = 'PENDING', updated_at = NOW()
    WHERE project_id = v_project_id AND milestone_key = 'ADMIN_REVIEW';
    IF NOT EXISTS (
      SELECT 1 FROM public.task_attachments
      WHERE deliverable_id = p_deliverable_id
    ) THEN
      INSERT INTO public.project_tasks (
        project_id, title, description, required_deliverable, admin_instructions,
        status, priority, created_by, assigned_worker_id
      )
      SELECT
        v_project_id,
        'Revision: ' || COALESCE(NULLIF(d.file_name, ''), 'submitted deliverable'),
        'Address the Admin review feedback and submit a new version.',
        COALESCE(NULLIF(d.file_name, ''), 'Updated deliverable'),
        COALESCE(p_reason, ''),
        'REVISION_REQUIRED',
        'HIGH',
        p_reviewer_id,
        v_worker_id
      FROM public.worker_deliverables d
      WHERE d.id = p_deliverable_id;
    END IF;
  ELSIF p_decision = 'REJECTED' THEN
    WITH changed_tasks AS (
      UPDATE public.project_tasks
      SET status = 'BLOCKED', updated_at = NOW()
      WHERE id IN (
        SELECT task_id FROM public.task_attachments
        WHERE deliverable_id = p_deliverable_id
      )
        AND status = 'SUBMITTED_FOR_REVIEW'
      RETURNING id, project_id
    )
    INSERT INTO public.task_updates(
      task_id, project_id, actor_id, old_status, new_status, note
    )
    SELECT id, project_id, p_reviewer_id, 'SUBMITTED_FOR_REVIEW',
           'BLOCKED', COALESCE(p_reason, '')
    FROM changed_tasks;
  ELSE
    WITH changed_tasks AS (
      UPDATE public.project_tasks
      SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW()
      WHERE id IN (
        SELECT task_id FROM public.task_attachments
        WHERE deliverable_id = p_deliverable_id
      )
        AND status = 'SUBMITTED_FOR_REVIEW'
      RETURNING id, project_id
    )
    INSERT INTO public.task_updates(
      task_id, project_id, actor_id, old_status, new_status, note
    )
    SELECT id, project_id, p_reviewer_id, 'SUBMITTED_FOR_REVIEW',
           'COMPLETED', COALESCE(p_reason, '')
    FROM changed_tasks;
  END IF;

  INSERT INTO public.project_notifications(recipient_id, project_id, event_key, title, body)
  VALUES (
    v_worker_id, v_project_id,
    'DELIVERABLE_REVIEW:' || p_deliverable_id::TEXT || ':' || v_review_id::TEXT,
    CASE p_decision WHEN 'APPROVED' THEN 'Deliverable approved'
      WHEN 'REJECTED' THEN 'Deliverable rejected' ELSE 'Revision requested' END,
    CASE p_decision WHEN 'APPROVED' THEN 'Your deliverable was approved.'
      ELSE COALESCE(p_reason, 'Please review the requested changes.') END
  )
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  IF p_decision = 'APPROVED' THEN
    UPDATE public.project_milestones
    SET status = 'COMPLETED', customer_visible = TRUE, completed_by = p_reviewer_id,
        completed_at = NOW(), updated_at = NOW()
    WHERE project_id = v_project_id AND milestone_key = 'ADMIN_REVIEW';
    UPDATE public.worker_projects
    SET customer_visible_progress = progress_percent,
        customer_visible_status = 'IN_PROGRESS',
        updated_at = NOW()
    WHERE id = v_project_id AND status <> 'COMPLETED';
    UPDATE public.project_milestones
    SET status = 'COMPLETED', customer_visible = TRUE,
        completed_by = p_reviewer_id, completed_at = NOW(), updated_at = NOW()
    WHERE project_id = v_project_id AND milestone_key = 'REVISION';
    INSERT INTO public.project_notifications(
      recipient_id, project_id, event_key, title, body
    )
    VALUES (
      v_customer_id, v_project_id,
      'DELIVERABLE_APPROVED:' || p_deliverable_id::TEXT,
      'Deliverable approved',
      'An Admin-approved project deliverable is now available.'
    )
    ON CONFLICT (recipient_id, event_key) DO NOTHING;
    INSERT INTO public.customer_notifications(user_id, title, message, kind)
    VALUES (
      v_customer_id, 'Deliverable available',
      'An Admin-approved project deliverable is now available in your workspace.',
      'PROJECT_DELIVERABLE'
    );
  END IF;

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (v_project_id, p_reviewer_id, 'DELIVERABLE_REVIEWED',
          jsonb_build_object('deliverable_id', p_deliverable_id, 'decision', p_decision));
END;
$$;

REVOKE ALL ON FUNCTION public.review_worker_deliverable(UUID, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_worker_deliverable(UUID, UUID, TEXT, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.approve_customer_project_update(
  p_update_id UUID,
  p_reviewer_id UUID,
  p_approved BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_update public.customer_project_updates%ROWTYPE;
  v_customer_id UUID;
BEGIN
  IF public.get_user_role(p_reviewer_id) NOT IN ('ADMIN', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_reviewer_id) THEN
    RAISE EXCEPTION 'Only an active Admin may review customer progress.';
  END IF;
  SELECT * INTO v_update
  FROM public.customer_project_updates WHERE id = p_update_id FOR UPDATE;
  IF NOT FOUND OR v_update.status <> 'PENDING_REVIEW' THEN
    RAISE EXCEPTION 'Progress update is not awaiting review.';
  END IF;

  UPDATE public.customer_project_updates
  SET status = CASE WHEN p_approved THEN 'APPROVED' ELSE 'REJECTED' END,
      reviewed_by = p_reviewer_id, reviewed_at = NOW()
  WHERE id = p_update_id;

  SELECT customer_id INTO v_customer_id
  FROM public.worker_projects WHERE id = v_update.project_id;

  IF p_approved THEN
    INSERT INTO public.project_notifications(recipient_id, project_id, event_key, title, body)
    VALUES (v_customer_id, v_update.project_id, 'CUSTOMER_UPDATE:' || p_update_id::TEXT,
            v_update.title, v_update.body)
    ON CONFLICT (recipient_id, event_key) DO NOTHING;
    INSERT INTO public.customer_notifications(user_id, title, message, kind)
    VALUES (v_customer_id, v_update.title, v_update.body, 'PROJECT_UPDATE');
    UPDATE public.worker_projects
    SET customer_visible_progress = progress_percent,
        customer_visible_status = CASE
          WHEN progress_percent > 0 THEN 'IN_PROGRESS'
          ELSE 'CONFIRMED'
        END,
        updated_at = NOW()
    WHERE id = v_update.project_id AND status <> 'COMPLETED';
    UPDATE public.project_milestones
    SET status = 'IN_PROGRESS', customer_visible = TRUE, updated_at = NOW()
    WHERE project_id = v_update.project_id
      AND milestone_key = 'DEVELOPMENT_IN_PROGRESS'
      AND EXISTS (
        SELECT 1 FROM public.worker_projects wp
        WHERE wp.id = v_update.project_id AND wp.progress_percent > 0
      );
  END IF;

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (v_update.project_id, p_reviewer_id, 'CUSTOMER_UPDATE_REVIEWED',
          jsonb_build_object('update_id', p_update_id, 'approved', p_approved));
END;
$$;

REVOKE ALL ON FUNCTION public.approve_customer_project_update(UUID, UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_customer_project_update(UUID, UUID, BOOLEAN)
  TO service_role;

CREATE OR REPLACE FUNCTION public.complete_worker_project(
  p_project_id UUID,
  p_actor_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_project public.worker_projects%ROWTYPE;
BEGIN
  IF public.get_user_role(p_actor_id) NOT IN ('ADMIN', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Only an active Admin may complete projects.';
  END IF;

  SELECT * INTO v_project
  FROM public.worker_projects
  WHERE id = p_project_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found.';
  END IF;
  IF v_project.status = 'COMPLETED' THEN
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.project_tasks
    WHERE project_id = p_project_id
  ) OR EXISTS (
    SELECT 1 FROM public.project_tasks
    WHERE project_id = p_project_id AND status <> 'COMPLETED'
  ) THEN
    RAISE EXCEPTION 'All project tasks must be approved before completion.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.worker_deliverables
    WHERE project_id = p_project_id
      AND review_status = 'APPROVED'
      AND customer_visible = TRUE
  ) THEN
    RAISE EXCEPTION 'At least one Admin-approved deliverable is required.';
  END IF;

  UPDATE public.worker_projects
  SET status = 'COMPLETED',
      progress_percent = 100,
      customer_visible_progress = 100,
      customer_visible_status = 'COMPLETED',
      completed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_project_id;

  UPDATE public.project_milestones
  SET status = 'COMPLETED', customer_visible = TRUE,
      completed_by = p_actor_id, completed_at = NOW(), updated_at = NOW()
  WHERE project_id = p_project_id AND milestone_key IN ('CUSTOMER_REVIEW', 'COMPLETED');

  IF v_project.order_id IS NOT NULL THEN
    UPDATE public.orders SET status = 'COMPLETED', updated_at = NOW()
    WHERE id = v_project.order_id;
  END IF;

  INSERT INTO public.project_notifications(recipient_id, project_id, event_key, title, body)
  VALUES
    (v_project.customer_id, p_project_id, 'PROJECT_COMPLETED:CUSTOMER:' || p_project_id::TEXT,
     'Project completed', 'Your project has been completed and delivered.'),
    (v_project.assigned_worker_id, p_project_id, 'PROJECT_COMPLETED:WORKER:' || p_project_id::TEXT,
     'Project completed', 'The project has been approved as complete.')
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  INSERT INTO public.customer_notifications(user_id, title, message, kind)
  VALUES (v_project.customer_id, 'Project completed',
          'Your development project has been completed and delivered.', 'PROJECT');

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action)
  VALUES (p_project_id, p_actor_id, 'PROJECT_COMPLETED');
END;
$$;

REVOKE ALL ON FUNCTION public.complete_worker_project(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_worker_project(UUID, UUID)
  TO service_role;

INSERT INTO storage.buckets(id, name, public, file_size_limit)
VALUES ('nexora-project-files', 'nexora-project-files', FALSE, 104857600)
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 104857600;

ALTER TABLE public.project_fulfillment_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_internal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_project_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliverable_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_file_scan_status ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS worker_projects_select ON public.worker_projects;
CREATE POLICY worker_projects_select ON public.worker_projects
  FOR SELECT TO authenticated
  USING (
    (assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR customer_id = auth.uid()
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
DROP POLICY IF EXISTS worker_projects_update ON public.worker_projects;
CREATE POLICY worker_projects_admin_update ON public.worker_projects
  FOR UPDATE TO authenticated
  USING (public.has_permission('projects:assign') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('projects:assign') OR public.is_super_admin_aal2());

DROP POLICY IF EXISTS deliverables_select ON public.worker_deliverables;
CREATE POLICY deliverables_scoped_select ON public.worker_deliverables
  FOR SELECT TO authenticated
  USING (
    (public.is_worker_aal2() AND EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
    ))
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.customer_id = auth.uid()
        AND review_status = 'APPROVED' AND customer_visible = TRUE
    )
    OR public.has_permission('deliverables:approve')
    OR public.is_super_admin_aal2()
  );
DROP POLICY IF EXISTS deliverables_insert_worker ON public.worker_deliverables;

CREATE POLICY project_queue_admin_select ON public.project_fulfillment_queue
  FOR SELECT TO authenticated
  USING (public.has_permission('projects:assign') OR public.is_super_admin_aal2());
CREATE POLICY assignment_participant_select ON public.worker_assignments
  FOR SELECT TO authenticated
  USING (
    (worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY project_requirements_participant_select ON public.project_requirements
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY milestones_participant_access ON public.project_milestones
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.customer_id = auth.uid() AND customer_visible = TRUE)
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY tasks_participant_select ON public.project_tasks
  FOR SELECT TO authenticated
  USING (
    (assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
DROP POLICY IF EXISTS tasks_worker_update ON public.project_tasks;
CREATE POLICY tasks_admin_manage ON public.project_tasks
  FOR ALL TO authenticated
  USING (public.has_permission('projects:assign') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('projects:assign') OR public.is_super_admin_aal2());
CREATE POLICY task_updates_participant_select ON public.task_updates
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY internal_notes_staff_select ON public.project_internal_notes
  FOR SELECT TO authenticated
  USING (
    public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY project_messages_participant_access ON public.project_messages
  FOR SELECT TO authenticated
  USING (
    message_type <> 'CUSTOMER'
    AND (
      EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
      OR public.has_permission('projects:assign')
      OR public.is_super_admin_aal2()
    )
    OR (
      message_type = 'CUSTOMER'
      AND (
        EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.customer_id = auth.uid())
        OR public.has_permission('projects:assign')
        OR public.is_super_admin_aal2()
      )
    )
  );
CREATE POLICY customer_updates_participant_select ON public.customer_project_updates
  FOR SELECT TO authenticated
  USING (
    (status = 'APPROVED' AND EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.customer_id = auth.uid()))
    OR EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY reviews_staff_select ON public.deliverable_reviews
  FOR SELECT TO authenticated
  USING (
    public.has_permission('deliverables:approve')
    OR public.is_super_admin_aal2()
    OR EXISTS (
      SELECT 1 FROM public.worker_deliverables d
      JOIN public.worker_projects wp ON wp.id = d.project_id
      WHERE d.id = deliverable_id AND wp.assigned_worker_id = auth.uid()
        AND public.is_worker_aal2()
    )
  );
CREATE POLICY task_attachments_worker_select ON public.task_attachments
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY project_notifications_recipient_select ON public.project_notifications
  FOR SELECT TO authenticated
  USING (recipient_id = auth.uid() AND public.is_account_active(auth.uid()));
CREATE POLICY project_notifications_recipient_update ON public.project_notifications
  FOR UPDATE TO authenticated
  USING (recipient_id = auth.uid() AND public.is_account_active(auth.uid()))
  WITH CHECK (recipient_id = auth.uid() AND public.is_account_active(auth.uid()));
CREATE POLICY activity_participant_select ON public.worker_activity_logs
  FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.worker_projects wp WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid() AND public.is_worker_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );
CREATE POLICY file_scan_staff_select ON public.project_file_scan_status
  FOR SELECT TO authenticated
  USING (public.has_permission('deliverables:approve') OR public.is_super_admin_aal2());

DROP POLICY IF EXISTS nexora_storage_project_files ON storage.objects;
CREATE POLICY nexora_storage_project_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'nexora-project-files'
    AND (
      public.has_permission('deliverables:approve')
      OR public.is_super_admin_aal2()
      OR (
        public.is_worker_aal2()
        AND EXISTS (
          SELECT 1 FROM public.worker_projects wp
          WHERE wp.assigned_worker_id = auth.uid()
            AND storage.objects.name LIKE ('projects/' || wp.id::TEXT || '/%')
        )
      )
      OR EXISTS (
        SELECT 1
        FROM public.worker_deliverables d
        JOIN public.worker_projects wp ON wp.id = d.project_id
        WHERE wp.customer_id = auth.uid()
          AND d.file_path = storage.objects.name
          AND d.review_status = 'APPROVED'
          AND d.customer_visible = TRUE
      )
    )
  );
DROP POLICY IF EXISTS nexora_storage_project_files_insert ON storage.objects;

DROP POLICY IF EXISTS nexora_storage_worker_deliverables ON storage.objects;
CREATE POLICY nexora_storage_worker_deliverables_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'nexora-private-files'
    AND (
      (public.is_worker_aal2()
       AND EXISTS (
         SELECT 1 FROM public.worker_projects wp
         WHERE wp.assigned_worker_id = auth.uid()
           AND storage.objects.name LIKE ('deliverables/' || wp.id::TEXT || '/%')
       ))
      OR public.has_permission('deliverables:approve')
      OR public.is_super_admin_aal2()
    )
  );
DROP POLICY IF EXISTS nexora_storage_worker_deliverables_insert ON storage.objects;

GRANT ALL ON public.project_fulfillment_queue TO service_role;
GRANT ALL ON public.worker_assignments TO service_role;
GRANT ALL ON public.project_requirements TO service_role;
GRANT ALL ON public.project_milestones TO service_role;
GRANT ALL ON public.project_tasks TO service_role;
GRANT ALL ON public.task_updates TO service_role;
GRANT ALL ON public.project_internal_notes TO service_role;
GRANT ALL ON public.project_messages TO service_role;
GRANT ALL ON public.customer_project_updates TO service_role;
GRANT ALL ON public.deliverable_reviews TO service_role;
GRANT ALL ON public.task_attachments TO service_role;
GRANT ALL ON public.project_notifications TO service_role;
GRANT ALL ON public.worker_activity_logs TO service_role;
GRANT ALL ON public.project_file_scan_status TO service_role;
GRANT ALL ON public.worker_deliverables TO service_role;
REVOKE INSERT, UPDATE, DELETE ON public.project_fulfillment_queue,
  public.worker_assignments, public.project_requirements, public.project_milestones,
  public.project_tasks, public.task_updates, public.project_internal_notes,
  public.project_messages, public.customer_project_updates, public.deliverable_reviews,
  public.task_attachments, public.project_notifications, public.worker_activity_logs,
  public.project_file_scan_status, public.worker_deliverables
  FROM anon, authenticated;
GRANT SELECT ON public.worker_projects TO authenticated;
REVOKE SELECT ON public.worker_projects FROM authenticated;
GRANT SELECT (
  id, order_id, customer_id, title, progress_percent, status, deadline,
  created_at, updated_at, service_name, project_category,
  customer_visible_progress, customer_visible_status, completed_at
) ON public.worker_projects TO authenticated;
GRANT SELECT ON public.worker_assignments TO authenticated;
GRANT SELECT ON public.project_requirements TO authenticated;
GRANT SELECT ON public.project_milestones TO authenticated;
GRANT SELECT ON public.project_tasks TO authenticated;
GRANT SELECT ON public.task_updates TO authenticated;
GRANT SELECT ON public.project_internal_notes TO authenticated;
GRANT SELECT ON public.project_messages TO authenticated;
GRANT SELECT ON public.customer_project_updates TO authenticated;
GRANT SELECT ON public.deliverable_reviews TO authenticated;
GRANT SELECT ON public.task_attachments TO authenticated;
GRANT SELECT ON public.project_notifications TO authenticated;
GRANT UPDATE (read_at) ON public.project_notifications TO authenticated;
GRANT SELECT ON public.worker_activity_logs TO authenticated;
REVOKE SELECT ON public.worker_deliverables FROM authenticated;
GRANT SELECT (
  id, project_id, worker_id, file_name, content_type, file_size_bytes,
  summary, review_status, version_number, previous_version_id,
  customer_visible, submitted_at, created_at
) ON public.worker_deliverables TO authenticated;
GRANT SELECT ON public.project_file_scan_status TO authenticated;
