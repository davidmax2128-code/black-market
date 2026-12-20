CREATE INDEX IF NOT EXISTS customer_profile_user
  ON public.customer_profiles (user_id);

CREATE INDEX IF NOT EXISTS customer_contact_details_customer_verified
  ON public.customer_contact_details (customer_id, phone_verified_at);

CREATE INDEX IF NOT EXISTS project_notifications_recipient_unread
  ON public.project_notifications (recipient_id, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS support_ticket_messages_ticket_created
  ON public.support_ticket_messages (ticket_id, created_at);

DROP POLICY IF EXISTS project_notifications_recipient_select ON public.project_notifications;
CREATE POLICY project_notifications_recipient_select ON public.project_notifications
  FOR SELECT TO authenticated
  USING (recipient_id = (select auth.uid()));

DROP POLICY IF EXISTS project_notifications_recipient_update ON public.project_notifications;
CREATE POLICY project_notifications_recipient_update ON public.project_notifications
  FOR UPDATE TO authenticated
  USING (recipient_id = (select auth.uid()))
  WITH CHECK (recipient_id = (select auth.uid()));
