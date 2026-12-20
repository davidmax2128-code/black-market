ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS assigned_worker_id UUID
    REFERENCES public.employee_profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by UUID
    REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS support_tickets_worker_updated
  ON public.support_tickets(assigned_worker_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.support_ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 2 AND 4000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS support_ticket_messages_thread
  ON public.support_ticket_messages(ticket_id, created_at);

ALTER TABLE public.support_ticket_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_ticket_messages
  FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS support_tickets_assigned_worker_select
  ON public.support_tickets;
CREATE POLICY support_tickets_assigned_worker_select
  ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    assigned_worker_id = auth.uid()
    AND public.is_worker_aal2()
  );

GRANT SELECT ON public.support_tickets TO authenticated;

CREATE POLICY support_ticket_messages_participant_select
  ON public.support_ticket_messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets AS ticket
      WHERE ticket.id = ticket_id
        AND (
          ticket.customer_id = auth.uid()
          OR (
            ticket.assigned_worker_id = auth.uid()
            AND public.is_worker_aal2()
          )
          OR public.has_permission('enquiries:manage')
          OR public.is_super_admin_aal2()
        )
    )
  );

GRANT SELECT ON public.support_ticket_messages TO authenticated;
GRANT ALL ON public.support_ticket_messages TO service_role;

CREATE OR REPLACE FUNCTION public.audit_support_ticket_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_action TEXT;
BEGIN
  IF OLD.assigned_worker_id IS DISTINCT FROM NEW.assigned_worker_id
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    v_action := 'SUPPORT_TICKET_UPDATED';
  ELSIF OLD.assigned_worker_id IS DISTINCT FROM NEW.assigned_worker_id THEN
    v_action := CASE
      WHEN NEW.assigned_worker_id IS NULL THEN 'SUPPORT_TICKET_UNASSIGNED'
      ELSE 'SUPPORT_TICKET_ASSIGNED'
    END;
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    v_action := 'SUPPORT_TICKET_STATUS_CHANGED';
  END IF;

  IF v_action IS NOT NULL THEN
    INSERT INTO public.audit_logs(
      actor_id, action, target_resource, previous_value, new_value
    )
    VALUES (
      NEW.updated_by,
      v_action,
      'support_tickets:' || NEW.id::TEXT,
      jsonb_build_object(
        'status', OLD.status,
        'assigned_worker_id', OLD.assigned_worker_id
      ),
      jsonb_build_object(
        'status', NEW.status,
        'assigned_worker_id', NEW.assigned_worker_id
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS support_tickets_assignment_audit
  ON public.support_tickets;
CREATE TRIGGER support_tickets_assignment_audit
  AFTER UPDATE OF assigned_worker_id, status
  ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.audit_support_ticket_assignment();

CREATE OR REPLACE FUNCTION public.update_support_ticket_assignment(
  p_actor_id UUID,
  p_ticket_id UUID,
  p_assigned_worker_id UUID,
  p_status TEXT
)
RETURNS TABLE (
  id UUID,
  assigned_worker_id UUID,
  status TEXT,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ticket public.support_tickets%ROWTYPE;
BEGIN
  IF public.get_user_role(p_actor_id) IS DISTINCT FROM 'SUPER_ADMIN'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Active Super Admin access is required.';
  END IF;
  IF p_status IS NULL
     OR p_status NOT IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED') THEN
    RAISE EXCEPTION 'Invalid support ticket status.';
  END IF;
  IF p_assigned_worker_id IS NOT NULL AND (
    public.get_user_role(p_assigned_worker_id) IS DISTINCT FROM 'WORKER'
    OR NOT public.is_account_active(p_assigned_worker_id)
    OR NOT EXISTS (
      SELECT 1
      FROM public.employee_profiles
      WHERE user_id = p_assigned_worker_id
        AND employment_status = 'ACTIVE'
    )
  ) THEN
    RAISE EXCEPTION 'The assigned worker must have an active Worker account.';
  END IF;

  UPDATE public.support_tickets AS ticket
  SET assigned_worker_id = p_assigned_worker_id,
      status = p_status,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE ticket.id = p_ticket_id
  RETURNING ticket.* INTO v_ticket;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Support ticket not found.';
  END IF;

  RETURN QUERY
  SELECT v_ticket.id, v_ticket.assigned_worker_id, v_ticket.status, v_ticket.updated_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_support_ticket_reply(
  p_actor_id UUID,
  p_ticket_id UUID,
  p_body TEXT
)
RETURNS TABLE (
  id UUID,
  ticket_id UUID,
  sender_id UUID,
  body TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_ticket public.support_tickets%ROWTYPE;
  v_message public.support_ticket_messages%ROWTYPE;
BEGIN
  IF p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 2 AND 4000 THEN
    RAISE EXCEPTION 'Reply must be between 2 and 4000 characters.';
  END IF;
  IF NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'An active account is required.';
  END IF;

  v_role := public.get_user_role(p_actor_id);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Authorized customer support access is required.';
  END IF;
  SELECT * INTO v_ticket
  FROM public.support_tickets
  WHERE support_tickets.id = p_ticket_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Support ticket not found.';
  END IF;
  IF v_ticket.status = 'CLOSED' THEN
    RAISE EXCEPTION 'This support ticket is closed.';
  END IF;

  IF v_role = 'CUSTOMER' THEN
    IF v_ticket.customer_id <> p_actor_id THEN
      RAISE EXCEPTION 'This support ticket is not available to the customer.';
    END IF;
  ELSIF v_role = 'WORKER' THEN
    IF v_ticket.assigned_worker_id IS DISTINCT FROM p_actor_id
       OR NOT EXISTS (
         SELECT 1
         FROM public.employee_profiles
         WHERE user_id = p_actor_id
           AND employment_status = 'ACTIVE'
       ) THEN
      RAISE EXCEPTION 'This support ticket is not assigned to the active Worker.';
    END IF;
  ELSIF v_role NOT IN ('ADMIN', 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'Authorized customer support access is required.';
  END IF;

  INSERT INTO public.support_ticket_messages(ticket_id, sender_id, body)
  VALUES (p_ticket_id, p_actor_id, btrim(p_body))
  RETURNING * INTO v_message;

  UPDATE public.support_tickets
  SET status = CASE
        WHEN v_role = 'CUSTOMER' AND status = 'RESOLVED' THEN 'OPEN'
        WHEN v_role IN ('WORKER', 'ADMIN', 'SUPER_ADMIN') AND status = 'OPEN'
          THEN 'IN_PROGRESS'
        ELSE status
      END,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE support_tickets.id = p_ticket_id;

  IF v_role <> 'CUSTOMER' THEN
    INSERT INTO public.customer_notifications(user_id, title, message, kind)
    VALUES (
      v_ticket.customer_id,
      'Support team replied',
      'A new reply is available for: ' || v_ticket.subject,
      'INFO'
    );
  END IF;

  RETURN QUERY
  SELECT v_message.id, v_message.ticket_id, v_message.sender_id,
    v_message.body, v_message.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.update_support_ticket_assignment(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_support_ticket_reply(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_support_ticket_assignment(UUID, UUID, UUID, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.create_support_ticket_reply(UUID, UUID, TEXT)
  TO service_role;
