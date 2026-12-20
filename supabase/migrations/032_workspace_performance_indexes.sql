CREATE INDEX IF NOT EXISTS customer_orders_created_at
  ON public.orders (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_invoices_issued_at
  ON public.invoices (customer_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS customer_projects_created_at
  ON public.worker_projects (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS active_sessions_user_last_active
  ON public.active_sessions (user_id, last_active_at DESC)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS order_status_history_order_created_at
  ON public.order_status_history (order_id, created_at);

CREATE INDEX IF NOT EXISTS order_messages_order_created_at
  ON public.order_messages (order_id, created_at);

CREATE INDEX IF NOT EXISTS order_files_order_created_at
  ON public.order_files (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS customer_support_tickets_updated_at
  ON public.support_tickets (customer_id, updated_at DESC, id DESC);
