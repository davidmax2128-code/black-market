-- Customer portal performance and RLS expression hardening.
-- This migration only adds indexes and replaces equivalent policies with
-- initplan-friendly (select auth.uid()) expressions.

CREATE INDEX IF NOT EXISTS customer_orders_customer_status_created
  ON public.orders (customer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_invoices_customer_status_issued
  ON public.invoices (customer_id, status, issued_at DESC);

CREATE INDEX IF NOT EXISTS customer_wallet_transactions_user_created
  ON public.wallet_transactions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_notifications_user_unread_created
  ON public.customer_notifications (user_id, is_read, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_support_tickets_customer_updated
  ON public.support_tickets (customer_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS customer_order_history_order_created
  ON public.order_status_history (order_id, created_at);

CREATE INDEX IF NOT EXISTS customer_order_messages_order_created
  ON public.order_messages (order_id, created_at);

CREATE INDEX IF NOT EXISTS customer_order_files_order_created
  ON public.order_files (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_projects_customer_status
  ON public.worker_projects (customer_id, status, created_at DESC);

DROP POLICY IF EXISTS wallet_accounts_own ON public.wallet_accounts;
CREATE POLICY wallet_accounts_own ON public.wallet_accounts
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS wallet_transactions_own ON public.wallet_transactions;
CREATE POLICY wallet_transactions_own ON public.wallet_transactions
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS wallet_deposit_own ON public.wallet_transactions;
CREATE POLICY wallet_deposit_own ON public.wallet_transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (select auth.uid())
    AND transaction_type = 'DEPOSIT'
    AND status = 'PENDING'
  );

DROP POLICY IF EXISTS refund_requests_own ON public.refund_requests;
CREATE POLICY refund_requests_own ON public.refund_requests
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (
    user_id = (select auth.uid())
    AND status = 'PENDING'
  );

DROP POLICY IF EXISTS notifications_own ON public.customer_notifications;
CREATE POLICY notifications_own ON public.customer_notifications
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS order_history_own ON public.order_status_history;
CREATE POLICY order_history_own ON public.order_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_status_history.order_id
        AND o.customer_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS order_messages_own ON public.order_messages;
CREATE POLICY order_messages_own ON public.order_messages
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_messages.order_id
        AND o.customer_id = (select auth.uid())
    )
  )
  WITH CHECK (
    sender_id = (select auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_messages.order_id
        AND o.customer_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS order_files_own ON public.order_files;
CREATE POLICY order_files_own ON public.order_files
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_files.order_id
        AND o.customer_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS order_ratings_own ON public.order_ratings;
CREATE POLICY order_ratings_own ON public.order_ratings
  FOR ALL TO authenticated
  USING (customer_id = (select auth.uid()))
  WITH CHECK (customer_id = (select auth.uid()));

DROP POLICY IF EXISTS feedback_own ON public.customer_feedback;
CREATE POLICY feedback_own ON public.customer_feedback
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS deletion_request_own ON public.account_deletion_requests;
CREATE POLICY deletion_request_own ON public.account_deletion_requests
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));
