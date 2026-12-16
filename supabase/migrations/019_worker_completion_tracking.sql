-- Worker completion submissions extend the existing project and deliverable
-- workflow. This migration depends on 013_worker_project_workflow.sql and
-- 018_financial_management.sql.

CREATE TABLE IF NOT EXISTS public.project_completion_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  project_title_snapshot TEXT NOT NULL,
  service_name_snapshot TEXT NOT NULL,
  completion_date DATE NOT NULL,
  completion_description TEXT NOT NULL CHECK (length(completion_description) BETWEEN 10 AND 4000),
  tasks_completed TEXT NOT NULL CHECK (length(tasks_completed) BETWEEN 3 AND 4000),
  completed_task_ids UUID[] NOT NULL DEFAULT '{}',
  final_notes TEXT NOT NULL DEFAULT '' CHECK (length(final_notes) <= 4000),
  status TEXT NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN (
      'SUBMITTED', 'UNDER_REVIEW', 'REVISION_REQUIRED', 'APPROVED',
      'DELIVERED', 'CLOSED', 'REJECTED', 'SUPERSEDED'
    )),
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  previous_submission_id UUID REFERENCES public.project_completion_submissions(id) ON DELETE RESTRICT,
  idempotency_key UUID NOT NULL,
  payload_digest TEXT NOT NULL CHECK (length(payload_digest) = 64),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  review_reason TEXT NOT NULL DEFAULT '',
  delivered_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, attempt_number),
  UNIQUE (worker_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS project_completion_status_submitted
  ON public.project_completion_submissions(status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS project_completion_project_history
  ON public.project_completion_submissions(project_id, attempt_number DESC);
CREATE INDEX IF NOT EXISTS project_completion_customer_history
  ON public.project_completion_submissions(customer_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS project_completion_worker_history
  ON public.project_completion_submissions(worker_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.project_completion_submission_deliverables (
  submission_id UUID NOT NULL
    REFERENCES public.project_completion_submissions(id) ON DELETE RESTRICT,
  deliverable_id UUID NOT NULL
    REFERENCES public.worker_deliverables(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (submission_id, deliverable_id),
  UNIQUE (deliverable_id)
);

CREATE TABLE IF NOT EXISTS public.completion_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL
    REFERENCES public.project_completion_submissions(id) ON DELETE RESTRICT,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN (
    'UNDER_REVIEW', 'APPROVED', 'REVISION_REQUIRED', 'REJECTED',
    'DELIVERED', 'CLOSED'
  )),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS completion_reviews_history
  ON public.completion_reviews(submission_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.completion_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL
    REFERENCES public.project_completion_submissions(id) ON DELETE RESTRICT,
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS completion_history_submission_time
  ON public.completion_history(submission_id, created_at DESC);

ALTER TABLE public.worker_compensation_rules
  ADD COLUMN IF NOT EXISTS assignment_id UUID
    REFERENCES public.worker_assignments(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS worker_compensation_rules_active_project
  ON public.worker_compensation_rules(project_id)
  WHERE project_id IS NOT NULL AND active = TRUE;

ALTER TABLE public.worker_compensation_claims
  ADD COLUMN IF NOT EXISTS completion_submission_id UUID
    REFERENCES public.project_completion_submissions(id) ON DELETE RESTRICT;
ALTER TABLE public.worker_compensation_claims
  DROP CONSTRAINT IF EXISTS worker_compensation_claims_check;
ALTER TABLE public.worker_compensation_claims
  ADD CONSTRAINT worker_compensation_claims_source_check
  CHECK (
    task_id IS NOT NULL
    OR milestone_id IS NOT NULL
    OR completion_submission_id IS NOT NULL
  );
CREATE UNIQUE INDEX IF NOT EXISTS worker_comp_claim_completion_unique
  ON public.worker_compensation_claims(completion_submission_id)
  WHERE completion_submission_id IS NOT NULL;

ALTER TABLE public.worker_payouts
  ADD COLUMN IF NOT EXISTS compensation_claim_id UUID
    REFERENCES public.worker_compensation_claims(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS worker_payouts_claim_unique
  ON public.worker_payouts(compensation_claim_id)
  WHERE compensation_claim_id IS NOT NULL;

ALTER TABLE public.project_completion_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_completion_submission_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.completion_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.completion_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.project_completion_submissions,
  public.project_completion_submission_deliverables,
  public.completion_reviews,
  public.completion_history
FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE
  public.project_completion_submissions,
  public.project_completion_submission_deliverables,
  public.completion_reviews,
  public.completion_history
TO service_role;

CREATE OR REPLACE FUNCTION public.assign_paid_development_project_with_compensation(
  p_order_id UUID,
  p_worker_id UUID,
  p_actor_id UUID,
  p_priority TEXT,
  p_deadline TIMESTAMPTZ,
  p_admin_instructions TEXT,
  p_compensation_model TEXT,
  p_compensation_amount_cents INTEGER,
  p_compensation_terms JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_project_id UUID;
  v_rule public.worker_compensation_rules%ROWTYPE;
  v_assignment_id UUID;
BEGIN
  IF p_compensation_model NOT IN ('PROJECT', 'MILESTONE', 'HOURLY', 'CUSTOM') THEN
    RAISE EXCEPTION 'Invalid worker compensation model.';
  END IF;
  IF p_compensation_amount_cents IS NULL OR p_compensation_amount_cents <= 0 THEN
    RAISE EXCEPTION 'Agreed worker compensation must be greater than zero.';
  END IF;

  v_project_id := public.assign_paid_development_project(
    p_order_id, p_worker_id, p_actor_id, p_priority, p_deadline,
    p_admin_instructions
  );

  SELECT * INTO v_rule
  FROM public.worker_compensation_rules
  WHERE project_id = v_project_id
    AND active = TRUE
  FOR UPDATE;

  IF FOUND THEN
    IF v_rule.worker_id <> p_worker_id
       OR v_rule.compensation_model <> p_compensation_model
       OR v_rule.amount_cents <> p_compensation_amount_cents
       OR v_rule.terms <> COALESCE(p_compensation_terms, '{}'::JSONB) THEN
      RAISE EXCEPTION 'Agreed compensation already exists and cannot be overwritten.';
    END IF;
    RETURN v_project_id;
  END IF;

  SELECT id INTO v_assignment_id
  FROM public.worker_assignments
  WHERE project_id = v_project_id
    AND unassigned_at IS NULL
    AND worker_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Current worker assignment was not found.';
  END IF;

  INSERT INTO public.worker_compensation_rules(
    worker_id, project_id, assignment_id, compensation_model, amount_cents,
    currency, terms, configured_by
  )
  VALUES (
    p_worker_id, v_project_id, v_assignment_id, p_compensation_model,
    p_compensation_amount_cents, 'INR',
    COALESCE(p_compensation_terms, '{}'::JSONB), p_actor_id
  );

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (
    v_project_id, p_actor_id, 'COMPENSATION_TERMS_CONFIGURED',
    jsonb_build_object(
      'worker_id', p_worker_id,
      'compensation_model', p_compensation_model,
      'amount_cents', p_compensation_amount_cents
    )
  );

  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, new_value
  )
  VALUES (
    p_actor_id, p_worker_id, 'WORKER_COMPENSATION_CONFIGURED',
    'worker_compensation_rules:project:' || v_project_id::TEXT,
    jsonb_build_object(
      'compensation_model', p_compensation_model,
      'amount_cents', p_compensation_amount_cents,
      'terms', COALESCE(p_compensation_terms, '{}'::JSONB)
    )
  );

  RETURN v_project_id;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_paid_development_project_with_compensation(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assign_paid_development_project_with_compensation(
  UUID, UUID, UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT, INTEGER, JSONB
) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_project_completion(
  p_project_id UUID,
  p_worker_id UUID,
  p_idempotency_key UUID,
  p_payload_digest TEXT,
  p_completion_date DATE,
  p_completion_description TEXT,
  p_tasks_completed TEXT,
  p_completed_task_ids UUID[],
  p_final_notes TEXT,
  p_deliverable_ids UUID[]
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_project public.worker_projects%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_existing public.project_completion_submissions%ROWTYPE;
  v_previous public.project_completion_submissions%ROWTYPE;
  v_submission_id UUID;
  v_attempt_number INTEGER;
  v_file_count INTEGER;
  v_task_count INTEGER;
  v_recipient UUID;
BEGIN
  IF NOT public.is_account_active(p_worker_id)
     OR public.get_user_role(p_worker_id) <> 'WORKER' THEN
    RAISE EXCEPTION 'Active Worker access is required.';
  END IF;
  IF length(COALESCE(p_payload_digest, '')) <> 64
     OR p_completion_date IS NULL
     OR p_completion_date > CURRENT_DATE
     OR length(trim(COALESCE(p_completion_description, ''))) NOT BETWEEN 10 AND 4000
     OR length(trim(COALESCE(p_tasks_completed, ''))) NOT BETWEEN 3 AND 4000
     OR length(COALESCE(p_final_notes, '')) > 4000
     OR COALESCE(cardinality(p_completed_task_ids), 0) = 0
     OR COALESCE(cardinality(p_deliverable_ids), 0) = 0
     OR cardinality(p_deliverable_ids) > 10 THEN
    RAISE EXCEPTION 'Completion details, completed tasks, and 1 to 10 deliverables are required.';
  END IF;

  SELECT * INTO v_existing
  FROM public.project_completion_submissions
  WHERE worker_id = p_worker_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.payload_digest <> p_payload_digest THEN
      RAISE EXCEPTION 'This idempotency key was already used for a different submission.';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT * INTO v_project
  FROM public.worker_projects
  WHERE id = p_project_id AND assigned_worker_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_project.order_id IS NULL THEN
    RAISE EXCEPTION 'Assigned order-backed project not found.';
  END IF;
  IF v_project.status NOT IN ('ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW') THEN
    RAISE EXCEPTION 'This project is not accepting a completion submission.';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_project.order_id
    AND customer_id = v_project.customer_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The original customer order could not be verified.';
  END IF;

  SELECT * INTO v_previous
  FROM public.project_completion_submissions
  WHERE project_id = p_project_id
  ORDER BY attempt_number DESC
  LIMIT 1
  FOR UPDATE;
  IF FOUND AND v_previous.status <> 'REVISION_REQUIRED' THEN
    RAISE EXCEPTION 'A new submission is allowed only after revisions were requested.';
  END IF;

  SELECT COUNT(*) INTO v_file_count
  FROM public.worker_deliverables
  WHERE id = ANY(p_deliverable_ids)
    AND project_id = p_project_id
    AND worker_id = p_worker_id
    AND review_status = 'AWAITING_REVIEW'
    AND customer_visible = FALSE;
  IF v_file_count <> cardinality(p_deliverable_ids) THEN
    RAISE EXCEPTION 'One or more submitted files are invalid or already attached.';
  END IF;

  SELECT COUNT(*) INTO v_task_count
  FROM public.project_tasks
  WHERE id = ANY(p_completed_task_ids)
    AND project_id = p_project_id
    AND assigned_worker_id = p_worker_id
    AND status <> 'COMPLETED';
  IF v_task_count <> cardinality(p_completed_task_ids) THEN
    RAISE EXCEPTION 'One or more completed tasks are not assigned to this Worker.';
  END IF;

  v_attempt_number := COALESCE(v_previous.attempt_number, 0) + 1;
  IF v_previous.id IS NOT NULL THEN
    UPDATE public.project_completion_submissions
    SET status = 'SUPERSEDED', updated_at = NOW()
    WHERE id = v_previous.id;
  END IF;

  INSERT INTO public.project_completion_submissions(
    project_id, order_id, customer_id, worker_id, product_id,
    project_title_snapshot, service_name_snapshot, completion_date,
    completion_description, tasks_completed, completed_task_ids, final_notes,
    attempt_number, previous_submission_id, idempotency_key, payload_digest
  )
  VALUES (
    v_project.id, v_order.id, v_order.customer_id, p_worker_id, v_order.product_id,
    v_project.title, COALESCE(NULLIF(v_project.service_name, ''), 'Development service'),
    p_completion_date, trim(p_completion_description), trim(p_tasks_completed),
    p_completed_task_ids, trim(COALESCE(p_final_notes, '')),
    v_attempt_number, v_previous.id, p_idempotency_key, p_payload_digest
  )
  RETURNING id INTO v_submission_id;

  INSERT INTO public.project_completion_submission_deliverables(
    submission_id, deliverable_id
  )
  SELECT v_submission_id, unnest(p_deliverable_ids);

  UPDATE public.worker_deliverables
  SET summary = CASE
    WHEN summary = '' THEN trim(p_completion_description)
    ELSE summary
  END
  WHERE id = ANY(p_deliverable_ids);

  WITH changed_tasks AS (
    UPDATE public.project_tasks
    SET status = 'SUBMITTED_FOR_REVIEW', submitted_at = NOW(), updated_at = NOW()
    WHERE id = ANY(p_completed_task_ids)
    RETURNING id, project_id
  )
  INSERT INTO public.task_updates(
    task_id, project_id, actor_id, new_status, note, visibility
  )
  SELECT id, project_id, p_worker_id, 'SUBMITTED_FOR_REVIEW',
         'Worker submitted the task with completion evidence.', 'INTERNAL'
  FROM changed_tasks;

  UPDATE public.worker_projects
  SET status = 'IN_REVIEW',
      customer_visible_status = 'UNDER_REVIEW',
      updated_at = NOW()
  WHERE id = p_project_id;

  INSERT INTO public.completion_history(
    submission_id, project_id, actor_id, event_type, from_status, to_status, details
  )
  VALUES (
    v_submission_id, p_project_id, p_worker_id, 'SUBMITTED', v_project.status,
    'SUBMITTED',
    jsonb_build_object(
      'attempt_number', v_attempt_number,
      'deliverable_count', v_file_count,
      'completed_task_count', v_task_count
    )
  );

  FOR v_recipient IN
    SELECT DISTINCT user_id
    FROM public.user_roles
    WHERE role IN ('ADMIN', 'SUPER_ADMIN', 'FINANCE')
  LOOP
    IF public.get_user_role(v_recipient) = 'FINANCE' THEN
      INSERT INTO public.finance_notifications(
        recipient_id, event_key, title, message, related_type, related_id
      )
      VALUES (
        v_recipient,
        'COMPLETION_SUBMITTED:' || v_submission_id::TEXT || ':' || v_recipient::TEXT,
        'Worker completion submitted',
        v_project.title || ' is awaiting Admin review.',
        'PROJECT_COMPLETION',
        v_submission_id
      )
      ON CONFLICT (event_key) DO NOTHING;
    ELSE
      INSERT INTO public.project_notifications(
        recipient_id, project_id, event_key, title, body
      )
      VALUES (
        v_recipient, p_project_id,
        'COMPLETION_SUBMITTED:' || v_submission_id::TEXT || ':' || v_recipient::TEXT,
        'Worker completion submitted',
        v_project.title || ' is awaiting Admin review.'
      )
      ON CONFLICT (recipient_id, event_key) DO NOTHING;
    END IF;
  END LOOP;

  INSERT INTO public.project_notifications(
    recipient_id, project_id, event_key, title, body
  )
  VALUES (
    p_worker_id, p_project_id,
    'COMPLETION_SUBMITTED:WORKER:' || v_submission_id::TEXT,
    'Completion submitted',
    'Your completion submission is awaiting Admin review.'
  )
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  INSERT INTO public.customer_notifications(user_id, title, message, kind)
  VALUES (
    v_project.customer_id,
    'Project submitted for quality review',
    'Your project has been submitted for quality review. Approved files will appear here after review.',
    'PROJECT_COMPLETION'
  );

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (
    p_project_id, p_worker_id, 'PROJECT_COMPLETION_SUBMITTED',
    jsonb_build_object('submission_id', v_submission_id, 'attempt_number', v_attempt_number)
  );

  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, new_value
  )
  VALUES (
    p_worker_id, v_project.customer_id, 'PROJECT_COMPLETION_SUBMITTED',
    'project_completion_submissions:' || v_submission_id::TEXT,
    jsonb_build_object(
      'project_id', p_project_id,
      'order_id', v_order.id,
      'attempt_number', v_attempt_number,
      'deliverable_count', v_file_count
    )
  );

  RETURN v_submission_id;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_project_completion(
  UUID, UUID, UUID, TEXT, DATE, TEXT, TEXT, UUID[], TEXT, UUID[]
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_project_completion(
  UUID, UUID, UUID, TEXT, DATE, TEXT, TEXT, UUID[], TEXT, UUID[]
) TO service_role;

CREATE OR REPLACE FUNCTION public.approve_project_compensation_rule(
  p_project_id UUID,
  p_actor_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rule public.worker_compensation_rules%ROWTYPE;
  v_submission public.project_completion_submissions%ROWTYPE;
  v_claim_id UUID;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'SUPER_ADMIN'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Only an active Super Admin may approve compensation terms.';
  END IF;

  SELECT * INTO v_rule
  FROM public.worker_compensation_rules
  WHERE project_id = p_project_id AND active = TRUE
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active agreed compensation terms were not found.';
  END IF;
  IF v_rule.configured_by = p_actor_id OR v_rule.worker_id = p_actor_id THEN
    RAISE EXCEPTION 'The compensation preparer or recipient cannot approve these terms.';
  END IF;
  IF v_rule.approved_by IS NOT NULL THEN
    SELECT id INTO v_claim_id
    FROM public.worker_compensation_claims
    WHERE project_id = p_project_id
    ORDER BY created_at DESC
    LIMIT 1;
    RETURN v_claim_id;
  END IF;

  UPDATE public.worker_compensation_rules
  SET approved_by = p_actor_id
  WHERE id = v_rule.id;

  SELECT * INTO v_submission
  FROM public.project_completion_submissions
  WHERE project_id = p_project_id AND status = 'APPROVED'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF FOUND THEN
    INSERT INTO public.worker_compensation_claims(
      worker_id, project_id, rule_id, completion_submission_id,
      amount_cents, currency, status, finance_note
    )
    VALUES (
      v_rule.worker_id, p_project_id, v_rule.id, v_submission.id,
      v_rule.amount_cents, v_rule.currency, 'SUBMITTED',
      'Agreed compensation is ready for Finance verification; no payout has been executed.'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_claim_id;

    INSERT INTO public.finance_notifications(
      recipient_id, event_key, title, message, related_type, related_id
    )
    SELECT ur.user_id,
      'COMPENSATION_CLAIM_READY:' || v_submission.id::TEXT || ':' || ur.user_id::TEXT,
      'Compensation ready for verification',
      'Approved project work has eligible agreed compensation for review.',
      'WORKER_COMPENSATION_CLAIM',
      v_claim_id
    FROM public.user_roles ur
    WHERE ur.role = 'FINANCE'
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  INSERT INTO public.completion_history(
    submission_id, project_id, actor_id, event_type, details
  )
  SELECT id, p_project_id, p_actor_id, 'COMPENSATION_TERMS_APPROVED',
    jsonb_build_object('rule_id', v_rule.id, 'amount_cents', v_rule.amount_cents)
  FROM public.project_completion_submissions
  WHERE project_id = p_project_id
  ORDER BY attempt_number DESC
  LIMIT 1;

  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, new_value
  )
  VALUES (
    p_actor_id, v_rule.worker_id, 'WORKER_COMPENSATION_TERMS_APPROVED',
    'worker_compensation_rules:' || v_rule.id::TEXT,
    jsonb_build_object('project_id', p_project_id, 'amount_cents', v_rule.amount_cents)
  );

  RETURN v_claim_id;
END;
$$;
REVOKE ALL ON FUNCTION public.approve_project_compensation_rule(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_project_compensation_rule(UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.review_project_completion(
  p_submission_id UUID,
  p_actor_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_submission public.project_completion_submissions%ROWTYPE;
  v_previous_status TEXT;
  v_claim_id UUID;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'SUPER_ADMIN'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Only an active Super Admin may review completion submissions.';
  END IF;
  IF p_decision NOT IN (
    'UNDER_REVIEW', 'APPROVED', 'REVISION_REQUIRED', 'REJECTED', 'DELIVERED', 'CLOSED'
  ) THEN
    RAISE EXCEPTION 'Invalid completion review decision.';
  END IF;
  IF p_decision IN ('REVISION_REQUIRED', 'REJECTED')
     AND length(trim(COALESCE(p_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'A reason is required for revision requests and rejections.';
  END IF;

  SELECT * INTO v_submission
  FROM public.project_completion_submissions
  WHERE id = p_submission_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Completion submission not found.';
  END IF;
  v_previous_status := v_submission.status;

  IF p_decision = 'UNDER_REVIEW' THEN
    IF v_previous_status <> 'SUBMITTED' THEN
      RAISE EXCEPTION 'Only a submitted completion can enter Admin review.';
    END IF;
    UPDATE public.project_completion_submissions
    SET status = 'UNDER_REVIEW', reviewed_by = p_actor_id,
        reviewed_at = NOW(), updated_at = NOW()
    WHERE id = p_submission_id;
    UPDATE public.worker_projects
    SET customer_visible_status = 'UNDER_REVIEW', updated_at = NOW()
    WHERE id = v_submission.project_id;
  ELSIF p_decision IN ('REVISION_REQUIRED', 'REJECTED') THEN
    IF v_previous_status NOT IN ('SUBMITTED', 'UNDER_REVIEW') THEN
      RAISE EXCEPTION 'This completion is not awaiting review.';
    END IF;
    UPDATE public.project_completion_submissions
    SET status = p_decision, reviewed_by = p_actor_id, reviewed_at = NOW(),
        review_reason = trim(p_reason), updated_at = NOW()
    WHERE id = p_submission_id;
    UPDATE public.worker_deliverables d
    SET review_status = p_decision, reviewed_by = p_actor_id, customer_visible = FALSE
    FROM public.project_completion_submission_deliverables sd
    WHERE sd.submission_id = p_submission_id AND d.id = sd.deliverable_id;
    UPDATE public.project_tasks
    SET status = CASE WHEN p_decision = 'REVISION_REQUIRED'
      THEN 'REVISION_REQUIRED' ELSE 'BLOCKED' END,
      updated_at = NOW()
    WHERE id = ANY(v_submission.completed_task_ids)
      AND status = 'SUBMITTED_FOR_REVIEW';
    UPDATE public.worker_projects
    SET status = 'IN_PROGRESS',
        customer_visible_status = CASE WHEN p_decision = 'REVISION_REQUIRED'
          THEN 'REVISION_REQUIRED' ELSE 'IN_PROGRESS' END,
        updated_at = NOW()
    WHERE id = v_submission.project_id;
    IF p_decision = 'REVISION_REQUIRED' THEN
      INSERT INTO public.project_notifications(
        recipient_id, project_id, event_key, title, body
      )
      VALUES (
        v_submission.worker_id, v_submission.project_id,
        'COMPLETION_REVISION:' || p_submission_id::TEXT,
        'Revision requested',
        trim(p_reason)
      )
      ON CONFLICT (recipient_id, event_key) DO NOTHING;
      INSERT INTO public.customer_notifications(user_id, title, message, kind)
      VALUES (
        v_submission.customer_id, 'Project update',
        'We are making a requested improvement before your project is delivered.',
        'PROJECT_COMPLETION'
      );
    ELSE
      INSERT INTO public.project_notifications(
        recipient_id, project_id, event_key, title, body
      )
      VALUES (
        v_submission.worker_id, v_submission.project_id,
        'COMPLETION_REJECTED:' || p_submission_id::TEXT,
        'Completion submission rejected',
        trim(p_reason)
      )
      ON CONFLICT (recipient_id, event_key) DO NOTHING;
    END IF;
  ELSIF p_decision = 'APPROVED' THEN
    IF v_previous_status NOT IN ('SUBMITTED', 'UNDER_REVIEW') THEN
      RAISE EXCEPTION 'Only a submission under review can be approved.';
    END IF;
    UPDATE public.project_completion_submissions
    SET status = 'APPROVED', reviewed_by = p_actor_id, reviewed_at = NOW(),
        review_reason = trim(COALESCE(p_reason, '')), updated_at = NOW()
    WHERE id = p_submission_id;
    UPDATE public.worker_deliverables d
    SET review_status = 'APPROVED', reviewed_by = p_actor_id, customer_visible = TRUE
    FROM public.project_completion_submission_deliverables sd
    WHERE sd.submission_id = p_submission_id AND d.id = sd.deliverable_id;
    WITH changed_tasks AS (
      UPDATE public.project_tasks
      SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW()
      WHERE id = ANY(v_submission.completed_task_ids)
        AND status = 'SUBMITTED_FOR_REVIEW'
      RETURNING id, project_id
    )
    INSERT INTO public.task_updates(
      task_id, project_id, actor_id, old_status, new_status, note, visibility
    )
    SELECT id, project_id, p_actor_id, 'SUBMITTED_FOR_REVIEW', 'COMPLETED',
           'Super Admin approved the completed work.', 'INTERNAL'
    FROM changed_tasks;
    UPDATE public.worker_projects
    SET status = 'APPROVED',
        customer_visible_status = 'APPROVED',
        customer_visible_progress = GREATEST(customer_visible_progress, progress_percent),
        updated_at = NOW()
    WHERE id = v_submission.project_id;

    INSERT INTO public.worker_compensation_claims(
      worker_id, project_id, rule_id, completion_submission_id,
      amount_cents, currency, status, finance_note
    )
    SELECT r.worker_id, r.project_id, r.id, p_submission_id,
           r.amount_cents, r.currency, 'SUBMITTED',
           'Approved work is awaiting Finance verification. No payout has been executed.'
    FROM public.worker_compensation_rules r
    WHERE r.project_id = v_submission.project_id
      AND r.worker_id = v_submission.worker_id
      AND r.active = TRUE
      AND r.approved_by IS NOT NULL
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_claim_id;

    INSERT INTO public.project_notifications(
      recipient_id, project_id, event_key, title, body
    )
    VALUES (
      v_submission.worker_id, v_submission.project_id,
      'COMPLETION_APPROVED:WORKER:' || p_submission_id::TEXT,
      'Completion approved',
      'Your completed work was approved. Finance will review the agreed compensation.'
    )
    ON CONFLICT (recipient_id, event_key) DO NOTHING;
    INSERT INTO public.customer_notifications(user_id, title, message, kind)
    VALUES (
      v_submission.customer_id,
      'Project approved and ready for delivery',
      'Your project has been approved. The approved deliverables are available in your workspace.',
      'PROJECT_COMPLETION'
    );
    IF v_claim_id IS NOT NULL THEN
      INSERT INTO public.finance_notifications(
        recipient_id, event_key, title, message, related_type, related_id
      )
      SELECT ur.user_id,
        'COMPENSATION_CLAIM_READY:' || p_submission_id::TEXT || ':' || ur.user_id::TEXT,
        'Compensation ready for verification',
        'Approved project work has eligible agreed compensation for review.',
        'WORKER_COMPENSATION_CLAIM',
        v_claim_id
      FROM public.user_roles ur
      WHERE ur.role = 'FINANCE'
      ON CONFLICT (event_key) DO NOTHING;
    END IF;
  ELSIF p_decision = 'DELIVERED' THEN
    IF v_previous_status <> 'APPROVED' THEN
      RAISE EXCEPTION 'Only Admin-approved work can be marked delivered.';
    END IF;
    PERFORM public.complete_worker_project(v_submission.project_id, p_actor_id);
    UPDATE public.project_completion_submissions
    SET status = 'DELIVERED', delivered_at = NOW(), reviewed_by = p_actor_id,
        reviewed_at = NOW(), updated_at = NOW()
    WHERE id = p_submission_id;
  ELSIF p_decision = 'CLOSED' THEN
    IF v_previous_status <> 'DELIVERED' THEN
      RAISE EXCEPTION 'Only a delivered project can be closed.';
    END IF;
    UPDATE public.project_completion_submissions
    SET status = 'CLOSED', closed_at = NOW(), reviewed_by = p_actor_id,
        reviewed_at = NOW(), updated_at = NOW()
    WHERE id = p_submission_id;
  END IF;

  INSERT INTO public.completion_reviews(submission_id, reviewer_id, decision, reason)
  VALUES (p_submission_id, p_actor_id, p_decision, trim(COALESCE(p_reason, '')));
  INSERT INTO public.completion_history(
    submission_id, project_id, actor_id, event_type, from_status, to_status, details
  )
  VALUES (
    p_submission_id, v_submission.project_id, p_actor_id, 'REVIEW_DECISION',
    v_previous_status, p_decision,
    jsonb_build_object('reason', trim(COALESCE(p_reason, '')))
  );
  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, previous_value, new_value
  )
  VALUES (
    p_actor_id, v_submission.worker_id, 'PROJECT_COMPLETION_REVIEWED',
    'project_completion_submissions:' || p_submission_id::TEXT,
    jsonb_build_object('status', v_previous_status),
    jsonb_build_object('status', p_decision, 'reason', trim(COALESCE(p_reason, '')))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.review_project_completion(UUID, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_project_completion(UUID, UUID, TEXT, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.verify_worker_compensation_claim(
  p_claim_id UUID,
  p_actor_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_claim public.worker_compensation_claims%ROWTYPE;
  v_rule public.worker_compensation_rules%ROWTYPE;
  v_submission_id UUID;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'FINANCE'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Active Finance access is required to verify compensation.';
  END IF;

  SELECT * INTO v_claim
  FROM public.worker_compensation_claims
  WHERE id = p_claim_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compensation claim not found.';
  END IF;
  IF v_claim.status IN ('VERIFIED', 'AWAITING_APPROVAL', 'APPROVED', 'PAID') THEN
    RETURN v_claim.id;
  END IF;
  IF v_claim.status NOT IN ('SUBMITTED', 'UNDER_REVIEW')
     OR v_claim.completion_submission_id IS NULL
     OR v_claim.rule_id IS NULL THEN
    RAISE EXCEPTION 'This claim is not eligible for Finance verification.';
  END IF;

  SELECT * INTO v_rule
  FROM public.worker_compensation_rules
  WHERE id = v_claim.rule_id
    AND project_id = v_claim.project_id
    AND worker_id = v_claim.worker_id
    AND active = TRUE
    AND approved_by IS NOT NULL
  FOR SHARE;
  IF NOT FOUND
     OR v_claim.amount_cents <> v_rule.amount_cents
     OR v_claim.currency <> v_rule.currency THEN
    RAISE EXCEPTION 'Claim does not match Super Admin-approved compensation terms.';
  END IF;

  UPDATE public.worker_compensation_claims
  SET status = 'VERIFIED', verified_by = p_actor_id, updated_at = NOW()
  WHERE id = p_claim_id;

  SELECT id INTO v_submission_id
  FROM public.project_completion_submissions
  WHERE id = v_claim.completion_submission_id;
  INSERT INTO public.project_notifications(
    recipient_id, project_id, event_key, title, body
  )
  VALUES (
    v_claim.worker_id, v_claim.project_id,
    'COMPENSATION_VERIFIED:' || v_claim.id::TEXT,
    'Compensation verified',
    'Finance verified the agreed compensation. Payout approval is still required.'
  )
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  INSERT INTO public.finance_audit_logs(
    actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_actor_id, 'COMPENSATION_CLAIM_VERIFIED',
    'WORKER_COMPENSATION_CLAIM', v_claim.id,
    jsonb_build_object(
      'completion_submission_id', v_submission_id,
      'amount_cents', v_claim.amount_cents,
      'currency', v_claim.currency
    )
  );
  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, new_value
  )
  VALUES (
    p_actor_id, v_claim.worker_id, 'WORKER_COMPENSATION_CLAIM_VERIFIED',
    'worker_compensation_claims:' || v_claim.id::TEXT,
    jsonb_build_object('amount_cents', v_claim.amount_cents, 'currency', v_claim.currency)
  );

  RETURN v_claim.id;
END;
$$;
REVOKE ALL ON FUNCTION public.verify_worker_compensation_claim(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_worker_compensation_claim(UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_worker_payout(
  p_claim_id UUID,
  p_actor_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_claim public.worker_compensation_claims%ROWTYPE;
  v_payout_id UUID;
  v_recipient UUID;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'FINANCE'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Active Finance access is required to prepare payouts.';
  END IF;

  SELECT * INTO v_claim
  FROM public.worker_compensation_claims
  WHERE id = p_claim_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compensation claim not found.';
  END IF;

  SELECT id INTO v_payout_id
  FROM public.worker_payouts
  WHERE compensation_claim_id = p_claim_id
  FOR UPDATE;
  IF FOUND THEN
    RETURN v_payout_id;
  END IF;
  IF v_claim.status <> 'VERIFIED' THEN
    RAISE EXCEPTION 'Finance must verify the compensation claim before preparing a payout.';
  END IF;

  INSERT INTO public.worker_payouts(
    worker_id, amount_cents, currency, status, prepared_by, compensation_claim_id
  )
  VALUES (
    v_claim.worker_id, v_claim.amount_cents, v_claim.currency,
    'AWAITING_APPROVAL', p_actor_id, p_claim_id
  )
  RETURNING id INTO v_payout_id;

  UPDATE public.worker_compensation_claims
  SET status = 'AWAITING_APPROVAL', updated_at = NOW()
  WHERE id = p_claim_id;

  INSERT INTO public.project_notifications(
    recipient_id, project_id, event_key, title, body
  )
  VALUES (
    v_claim.worker_id, v_claim.project_id,
    'PAYOUT_PREPARED:' || v_payout_id::TEXT,
    'Payout prepared for approval',
    'Finance prepared a payout record. Payment has not been executed.'
  )
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  FOR v_recipient IN
    SELECT user_id FROM public.user_roles WHERE role = 'SUPER_ADMIN'
  LOOP
    INSERT INTO public.finance_notifications(
      recipient_id, event_key, title, message, related_type, related_id
    )
    VALUES (
      v_recipient,
      'PAYOUT_AWAITING_APPROVAL:' || v_payout_id::TEXT || ':' || v_recipient::TEXT,
      'Worker payout awaits approval',
      'A verified compensation payout record is awaiting Super Admin approval.',
      'WORKER_PAYOUT',
      v_payout_id
    )
    ON CONFLICT (event_key) DO NOTHING;
  END LOOP;

  INSERT INTO public.finance_audit_logs(
    actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_actor_id, 'WORKER_PAYOUT_PREPARED', 'WORKER_PAYOUT', v_payout_id,
    jsonb_build_object(
      'claim_id', p_claim_id,
      'amount_cents', v_claim.amount_cents,
      'currency', v_claim.currency,
      'status', 'AWAITING_APPROVAL'
    )
  );
  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, new_value
  )
  VALUES (
    p_actor_id, v_claim.worker_id, 'WORKER_PAYOUT_PREPARED',
    'worker_payouts:' || v_payout_id::TEXT,
    jsonb_build_object(
      'claim_id', p_claim_id,
      'amount_cents', v_claim.amount_cents,
      'currency', v_claim.currency,
      'status', 'AWAITING_APPROVAL'
    )
  );

  RETURN v_payout_id;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_worker_payout(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_worker_payout(UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.approve_worker_payout(
  p_payout_id UUID,
  p_actor_id UUID,
  p_reason TEXT DEFAULT ''
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payout public.worker_payouts%ROWTYPE;
  v_claim public.worker_compensation_claims%ROWTYPE;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'SUPER_ADMIN'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Active Super Admin access is required to approve payouts.';
  END IF;
  IF length(COALESCE(p_reason, '')) > 1000 THEN
    RAISE EXCEPTION 'Payout approval note is too long.';
  END IF;

  SELECT * INTO v_payout
  FROM public.worker_payouts
  WHERE id = p_payout_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout record not found.';
  END IF;
  IF v_payout.status = 'APPROVED' THEN
    RETURN;
  END IF;
  IF v_payout.status <> 'AWAITING_APPROVAL'
     OR v_payout.prepared_by = p_actor_id
     OR v_payout.worker_id = p_actor_id THEN
    RAISE EXCEPTION 'This payout is not eligible for independent approval.';
  END IF;

  INSERT INTO public.payout_approvals(
    payout_id, approver_id, decision, reason
  )
  VALUES (p_payout_id, p_actor_id, 'APPROVED', trim(COALESCE(p_reason, '')));

  UPDATE public.worker_payouts
  SET status = 'APPROVED', approved_at = NOW(), updated_at = NOW()
  WHERE id = p_payout_id;

  SELECT * INTO v_claim
  FROM public.worker_compensation_claims
  WHERE id = v_payout.compensation_claim_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The linked compensation claim was not found.';
  END IF;
  UPDATE public.worker_compensation_claims
  SET status = 'APPROVED', approved_by = p_actor_id,
      approved_at = NOW(), updated_at = NOW()
  WHERE id = v_claim.id;

  INSERT INTO public.project_notifications(
    recipient_id, project_id, event_key, title, body
  )
  VALUES (
    v_payout.worker_id, v_claim.project_id,
    'PAYOUT_APPROVED:' || v_payout.id::TEXT,
    'Payout approved',
    'Your payout record was approved. Payment has not been executed.'
  )
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  INSERT INTO public.finance_audit_logs(
    actor_id, action, entity_type, entity_id, details
  )
  VALUES (
    p_actor_id, 'WORKER_PAYOUT_APPROVED', 'WORKER_PAYOUT', v_payout.id,
    jsonb_build_object(
      'claim_id', v_claim.id,
      'amount_cents', v_payout.amount_cents,
      'currency', v_payout.currency,
      'note', trim(COALESCE(p_reason, ''))
    )
  );
  INSERT INTO public.audit_logs(
    actor_id, target_account_id, action, target_resource, previous_value, new_value
  )
  VALUES (
    p_actor_id, v_payout.worker_id, 'WORKER_PAYOUT_APPROVED',
    'worker_payouts:' || v_payout.id::TEXT,
    jsonb_build_object('status', v_payout.status),
    jsonb_build_object('status', 'APPROVED', 'note', trim(COALESCE(p_reason, '')))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.approve_worker_payout(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.approve_worker_payout(UUID, UUID, TEXT)
  TO service_role;
