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
    AND o.status IN ('PAID', 'IN_PROGRESS', 'COMPLETED')
    AND p.slug IN ('website-creation', 'exe-application', 'ppt-making')
    AND EXISTS (
      SELECT 1 FROM public.invoices i
      WHERE i.order_id = o.id AND i.status = 'PAID'
    )
    AND (
      o.amount_cents = 0
      OR EXISTS (
        SELECT 1 FROM public.wallet_transactions wt
        WHERE wt.order_id = o.id
          AND wt.transaction_type = 'ORDER_PAYMENT'
          AND wt.status = 'COMPLETED'
      )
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
  v_actor_role TEXT;
BEGIN
  v_actor_role := public.get_user_role(p_actor_id);
  IF NOT public.is_account_active(p_actor_id)
     OR NOT (
       v_actor_role IN ('ADMIN', 'SUPER_ADMIN')
       OR (v_actor_role = 'WORKER' AND p_actor_id = p_worker_id)
     ) THEN
    RAISE EXCEPTION 'Only an active Admin or the claiming Worker may assign a project.';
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
      IF v_actor_role = 'WORKER' THEN
        RAISE EXCEPTION 'Project has already been claimed.';
      END IF;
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
     OR (
       v_order.amount_cents > 0
       AND NOT EXISTS (
         SELECT 1 FROM public.wallet_transactions wt
         WHERE wt.order_id = p_order_id
           AND wt.transaction_type = 'ORDER_PAYMENT'
           AND wt.status = 'COMPLETED'
       )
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
     'New project assigned', 'A verified development project is assigned to you.'),
    (v_order.customer_id, v_project_id, 'CONFIRMED:' || v_project_id::TEXT,
     'Project confirmed', 'Your development service has been approved for fulfilment.')
  ON CONFLICT (recipient_id, event_key) DO NOTHING;

  INSERT INTO public.customer_notifications(user_id, title, message, kind)
  VALUES (v_order.customer_id, 'Project confirmed',
          'Your development project has been assigned to a Worker.', 'PROJECT');

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (v_project_id, p_actor_id,
          CASE WHEN v_actor_role = 'WORKER' THEN 'PROJECT_CLAIMED' ELSE 'PROJECT_ASSIGNED' END,
          jsonb_build_object('worker_id', p_worker_id, 'order_id', p_order_id));

  RETURN v_project_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_verified_development_project(
  p_order_id UUID,
  p_worker_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_queue public.project_fulfillment_queue%ROWTYPE;
BEGIN
  IF public.get_user_role(p_worker_id) <> 'WORKER'
     OR NOT public.is_account_active(p_worker_id)
     OR NOT EXISTS (
       SELECT 1 FROM public.employee_profiles ep
       WHERE ep.user_id = p_worker_id
         AND ep.employment_status = 'ACTIVE'
     ) THEN
    RAISE EXCEPTION 'Only an active Worker may claim work.';
  END IF;

  SELECT * INTO v_queue
  FROM public.project_fulfillment_queue
  WHERE order_id = p_order_id
  FOR UPDATE;
  IF NOT FOUND OR v_queue.status <> 'AWAITING_REVIEW' THEN
    RAISE EXCEPTION 'Project has already been claimed or is no longer available.';
  END IF;

  RETURN public.assign_paid_development_project(
    p_order_id,
    p_worker_id,
    p_worker_id,
    'NORMAL',
    NULL,
    ''
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_verified_development_project(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_verified_development_project(UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.mark_free_order_paid()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.amount_cents = 0 AND NEW.status = 'PAID' THEN
    UPDATE public.orders
    SET status = 'PAID', updated_at = NOW()
    WHERE id = NEW.order_id AND status = 'PENDING';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mark_free_order_paid()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_mark_free_order_paid ON public.invoices;
CREATE TRIGGER trg_mark_free_order_paid
  AFTER INSERT OR UPDATE OF status ON public.invoices
  FOR EACH ROW
  WHEN (NEW.status = 'PAID' AND NEW.amount_cents = 0)
  EXECUTE FUNCTION public.mark_free_order_paid();

UPDATE public.orders o
SET status = 'PAID', updated_at = NOW()
WHERE o.status = 'PENDING'
  AND o.amount_cents = 0
  AND EXISTS (
    SELECT 1 FROM public.invoices i
    WHERE i.order_id = o.id
      AND i.status = 'PAID'
      AND i.amount_cents = 0
  );

SELECT public.queue_verified_development_order(o.id)
FROM public.orders o
JOIN public.products p ON p.id = o.product_id
WHERE o.status IN ('PAID', 'IN_PROGRESS', 'COMPLETED')
  AND p.slug IN ('website-creation', 'exe-application', 'ppt-making')
  AND EXISTS (
    SELECT 1 FROM public.invoices i
    WHERE i.order_id = o.id AND i.status = 'PAID'
  )
  AND (
    o.amount_cents = 0
    OR EXISTS (
      SELECT 1 FROM public.wallet_transactions wt
      WHERE wt.order_id = o.id
        AND wt.transaction_type = 'ORDER_PAYMENT'
        AND wt.status = 'COMPLETED'
    )
  );
