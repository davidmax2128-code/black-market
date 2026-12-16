CREATE TABLE public.public_contact_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  email TEXT NOT NULL CHECK (char_length(btrim(email)) BETWEEN 3 AND 254),
  subject TEXT NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 120),
  message TEXT NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 5000),
  status TEXT NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED')),
  assigned_worker_id UUID REFERENCES public.employee_profiles(user_id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX public_contact_inquiries_status_created
  ON public.public_contact_inquiries(status, created_at DESC);
CREATE INDEX public_contact_inquiries_worker_updated
  ON public.public_contact_inquiries(assigned_worker_id, updated_at DESC);

CREATE TABLE public.public_contact_inquiry_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id UUID NOT NULL REFERENCES public.public_contact_inquiries(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 2 AND 4000),
  email_delivery_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (email_delivery_status IN ('PENDING', 'SENT', 'FAILED')),
  email_error_code TEXT
    CHECK (email_error_code IS NULL OR email_error_code = 'CONTACT_REPLY_EMAIL_FAILED'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX public_contact_inquiry_replies_thread
  ON public.public_contact_inquiry_replies(inquiry_id, created_at);

ALTER TABLE public.public_contact_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_contact_inquiry_replies ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.public_contact_inquiries,
  public.public_contact_inquiry_replies
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_contact_inquiries,
  public.public_contact_inquiry_replies
  TO authenticated;
GRANT ALL ON public.public_contact_inquiries,
  public.public_contact_inquiry_replies
  TO service_role;

CREATE POLICY public_contact_inquiries_staff_select
  ON public.public_contact_inquiries
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin_aal2()
    OR (
      assigned_worker_id = auth.uid()
      AND public.is_worker_aal2()
    )
  );

CREATE POLICY public_contact_inquiry_replies_staff_select
  ON public.public_contact_inquiry_replies
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.public_contact_inquiries AS inquiry
      WHERE inquiry.id = inquiry_id
        AND (
          public.is_super_admin_aal2()
          OR (
            inquiry.assigned_worker_id = auth.uid()
            AND public.is_worker_aal2()
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.audit_public_contact_inquiry()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_action TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs(
      actor_id, action, target_resource, new_value
    )
    VALUES (
      NULL,
      'PUBLIC_CONTACT_INQUIRY_CREATED',
      'public_contact_inquiries:' || NEW.id::TEXT,
      jsonb_build_object(
        'status', NEW.status,
        'assigned_worker_id', NEW.assigned_worker_id
      )
    );
    RETURN NEW;
  END IF;

  IF OLD.assigned_worker_id IS DISTINCT FROM NEW.assigned_worker_id
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    v_action := 'PUBLIC_CONTACT_INQUIRY_UPDATED';
  ELSIF OLD.assigned_worker_id IS DISTINCT FROM NEW.assigned_worker_id THEN
    v_action := CASE
      WHEN NEW.assigned_worker_id IS NULL THEN 'PUBLIC_CONTACT_INQUIRY_UNASSIGNED'
      ELSE 'PUBLIC_CONTACT_INQUIRY_ASSIGNED'
    END;
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    v_action := 'PUBLIC_CONTACT_INQUIRY_STATUS_CHANGED';
  END IF;

  IF v_action IS NOT NULL THEN
    INSERT INTO public.audit_logs(
      actor_id, action, target_resource, previous_value, new_value
    )
    VALUES (
      NEW.updated_by,
      v_action,
      'public_contact_inquiries:' || NEW.id::TEXT,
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

CREATE TRIGGER public_contact_inquiries_audit
  AFTER INSERT OR UPDATE OF assigned_worker_id, status
  ON public.public_contact_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.audit_public_contact_inquiry();

CREATE OR REPLACE FUNCTION public.audit_public_contact_inquiry_reply()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.audit_logs(
    actor_id, action, target_resource, previous_value, new_value
  )
  VALUES (
    NEW.sender_id,
    CASE
      WHEN TG_OP = 'INSERT' THEN 'PUBLIC_CONTACT_REPLY_CREATED'
      ELSE 'PUBLIC_CONTACT_REPLY_EMAIL_STATUS_CHANGED'
    END,
    'public_contact_inquiries:' || NEW.inquiry_id::TEXT,
    CASE WHEN TG_OP = 'UPDATE' THEN
      jsonb_build_object('email_delivery_status', OLD.email_delivery_status)
    ELSE NULL END,
    jsonb_build_object(
      'reply_id', NEW.id,
      'email_delivery_status', NEW.email_delivery_status,
      'body_length', char_length(NEW.body)
    )
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER public_contact_inquiry_replies_audit
  AFTER INSERT OR UPDATE OF email_delivery_status
  ON public.public_contact_inquiry_replies
  FOR EACH ROW EXECUTE FUNCTION public.audit_public_contact_inquiry_reply();

CREATE OR REPLACE FUNCTION public.touch_public_contact_inquiry()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.public_contact_inquiries
  SET updated_at = NEW.created_at
  WHERE id = NEW.inquiry_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER public_contact_inquiry_replies_touch_parent
  AFTER INSERT ON public.public_contact_inquiry_replies
  FOR EACH ROW EXECUTE FUNCTION public.touch_public_contact_inquiry();

CREATE OR REPLACE FUNCTION public.create_public_contact_inquiry(
  p_name TEXT,
  p_email TEXT,
  p_subject TEXT,
  p_message TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inquiry_id UUID;
BEGIN
  IF char_length(btrim(p_name)) NOT BETWEEN 2 AND 100
     OR char_length(btrim(p_email)) NOT BETWEEN 3 AND 254
     OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR char_length(btrim(p_subject)) NOT BETWEEN 3 AND 120
     OR p_subject ~ E'[\\r\\n]'
     OR char_length(btrim(p_message)) NOT BETWEEN 10 AND 5000 THEN
    RAISE EXCEPTION 'Invalid public contact inquiry.';
  END IF;

  INSERT INTO public.public_contact_inquiries(name, email, subject, message)
  VALUES (btrim(p_name), lower(btrim(p_email)), btrim(p_subject), btrim(p_message))
  RETURNING id INTO v_inquiry_id;

  RETURN v_inquiry_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_public_contact_inquiry(
  p_actor_id UUID,
  p_inquiry_id UUID,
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
  v_inquiry public.public_contact_inquiries%ROWTYPE;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'SUPER_ADMIN'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Active Super Admin access is required.';
  END IF;
  IF p_status NOT IN ('NEW', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED') THEN
    RAISE EXCEPTION 'Invalid inquiry status.';
  END IF;
  IF p_assigned_worker_id IS NOT NULL AND (
    public.get_user_role(p_assigned_worker_id) <> 'WORKER'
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
  IF p_status = 'ASSIGNED' AND p_assigned_worker_id IS NULL THEN
    RAISE EXCEPTION 'An inquiry must be assigned before it can have ASSIGNED status.';
  END IF;

  UPDATE public.public_contact_inquiries AS inquiry
  SET assigned_worker_id = p_assigned_worker_id,
      status = p_status,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE inquiry.id = p_inquiry_id
  RETURNING inquiry.* INTO v_inquiry;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contact inquiry not found.';
  END IF;

  RETURN QUERY
  SELECT v_inquiry.id, v_inquiry.assigned_worker_id, v_inquiry.status, v_inquiry.updated_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_public_contact_inquiry_reply(
  p_actor_id UUID,
  p_inquiry_id UUID,
  p_body TEXT
)
RETURNS TABLE (
  reply_id UUID,
  inquiry_id UUID,
  sender_id UUID,
  body TEXT,
  created_at TIMESTAMPTZ,
  recipient_name TEXT,
  recipient_email TEXT,
  inquiry_subject TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_employment_status TEXT;
  v_inquiry public.public_contact_inquiries%ROWTYPE;
  v_reply public.public_contact_inquiry_replies%ROWTYPE;
BEGIN
  IF char_length(btrim(p_body)) NOT BETWEEN 2 AND 4000 THEN
    RAISE EXCEPTION 'Reply must be between 2 and 4000 characters.';
  END IF;
  IF NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'An active staff account is required.';
  END IF;
  v_role := public.get_user_role(p_actor_id);
  IF v_role NOT IN ('SUPER_ADMIN', 'WORKER') THEN
    RAISE EXCEPTION 'Authorized staff access is required.';
  END IF;

  SELECT * INTO v_inquiry
  FROM public.public_contact_inquiries
  WHERE id = p_inquiry_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contact inquiry not found.';
  END IF;
  IF v_role = 'WORKER' THEN
    SELECT employment_status INTO v_employment_status
    FROM public.employee_profiles
    WHERE user_id = p_actor_id;
    IF v_employment_status IS DISTINCT FROM 'ACTIVE'
       OR v_inquiry.assigned_worker_id IS DISTINCT FROM p_actor_id THEN
      RAISE EXCEPTION 'This inquiry is not assigned to the active Worker.';
    END IF;
  END IF;

  INSERT INTO public.public_contact_inquiry_replies(inquiry_id, sender_id, body)
  VALUES (p_inquiry_id, p_actor_id, btrim(p_body))
  RETURNING * INTO v_reply;

  RETURN QUERY
  SELECT
    v_reply.id,
    v_reply.inquiry_id,
    v_reply.sender_id,
    v_reply.body,
    v_reply.created_at,
    v_inquiry.name,
    v_inquiry.email,
    v_inquiry.subject;
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_contact_inquiry(TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_public_contact_inquiry(UUID, UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_public_contact_inquiry_reply(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_public_contact_inquiry(TEXT, TEXT, TEXT, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.update_public_contact_inquiry(UUID, UUID, UUID, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.create_public_contact_inquiry_reply(UUID, UUID, TEXT)
  TO service_role;
